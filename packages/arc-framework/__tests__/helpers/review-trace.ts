/** Observe Git starts and the real command's lock and write boundaries */
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, onTestFinished } from "vitest";

interface TraceEvent {
  event?: string;
  sid?: string;
  argv?: string[];
  boundary?: "lock-enter" | "lock-exit" | "write-enter" | "write-exit" | "loaded";
  operation?: number;
}

const observer = `
const { registerHooks } = require("node:module");
const { appendFileSync: traceAppend } = require("node:fs");
let traceSequence = 0;
function traceMark(boundary, operation) {
  traceAppend(process.env.GIT_TRACE2_EVENT, JSON.stringify({ boundary, operation }) + "\\n");
}
async function traceBoundary(kind, action) {
  const operation = ++traceSequence;
  traceMark(kind + "-enter", operation);
  try { return await action(); }
  finally { traceMark(kind + "-exit", operation); }
}
function observeStore(store) {
  return { ...store, write: input => traceBoundary("write", () => store.write(input)),
    batch: input => traceBoundary("write", () => store.batch(input)) };
}
function observeLock(action, position) {
  return (...args) => {
    const work = args[position];
    args[position] = () => traceBoundary("lock", work);
    return action(...args);
  };
}
registerHooks({
  load(url, context, next) {
    const loaded = next(url, context);
    if (!url.endsWith("/dist/cli.js")) return loaded;
    let source = Buffer.from(loaded.source).toString("utf8");
    for (const [name, position] of [["withRepositoryLocalReviewLock", 2], ["withRepositoryReviewOperationLock", 4]]) {
      const declaration = "async function " + name + "(";
      if (source.split(declaration).length !== 2) throw new Error("Cannot observe review lock " + name);
      source = source.replace(declaration, "const " + name + " = (" + observeLock.toString() + ")(traced_" + name
        + ", " + position + ");\\nasync function traced_" + name + "(");
    }
    const store = "function createRefBackend(ports) {";
    if (source.split(store).length !== 2) throw new Error("Cannot observe the review store");
    source = source.replace(store, store + " return (" + observeStore.toString() + ")(observedRefBackend(ports)); }\\n"
      + "function observedRefBackend(ports) {");
    traceMark("loaded", 0);
    const header = traceBoundary.toString() + "\\nlet traceSequence = 0;\\n"
      + "const traceAppend = process.getBuiltinModule('node:fs').appendFileSync;\\n" + traceMark.toString() + "\\n";
    const firstLine = source.indexOf("\\n") + 1;
    return { ...loaded, source: source.slice(0, firstLine) + header + source.slice(firstLine) };
  },
});
`;

const oid = /^[0-9a-f]{40}(?:[0-9a-f]{24})?(?:\^\{(?:tree|commit|object)\}|:.+)?$/u;

function exactQuestion(argv: string[]): boolean {
  const args = argv.filter(value => !["--no-lazy-fetch", "--no-replace-objects"].includes(value));
  const [command, ...operands] = args;
  if (command === "merge-base") {
    return operands.filter(value => oid.test(value)).length === 2;
  }
  if (command === "ls-tree") return oid.test(operands.find(value => !value.startsWith("-")) ?? "");
  if (command === "cat-file") return ["-t", "-e"].includes(operands[0] ?? "") && oid.test(operands[1] ?? "");
  return command === "rev-parse" && operands.some(value => oid.test(value));
}

function checkTrace(events: TraceEvent[], label: string, needsCommon: boolean, pulledListings: number): void {
  expect(events.some(value => value.boundary === "loaded"), label).toBe(true);
  const locks = new Set<number>();
  const writes = new Set<number>();
  const seen = new Set<string>();
  let fetches = 0, completedLocks = 0, completedWrites = 0, listings = 0, common = 0, identity = 0;
  for (const { event, sid, argv, boundary, operation } of events) {
    if (boundary === "lock-enter") locks.add(operation!);
    if (boundary === "lock-exit" && locks.delete(operation!)) completedLocks++;
    if (boundary === "write-enter") writes.add(operation!);
    if (boundary === "write-exit" && writes.delete(operation!)) completedWrites++;
    if (event !== "start" || sid?.includes("/") || argv === undefined) continue;
    const args = argv.slice(1);
    if (args.includes("--git-common-dir")) common++;
    if (args.includes("config") && args.includes("--get") && args.includes("arc.identity")) identity++;
    if (args.includes("fetch")) fetches++;
    if (locks.size === 0 && writes.size === 0 && args.includes("for-each-ref") && args.includes("refs/arc/")) listings++;
    if (!exactQuestion(args)) continue;
    const key = JSON.stringify([[...locks], locks.size === 0 ? completedLocks : 0, fetches, args]);
    expect.soft(seen.has(key), `${label} repeated ${args.join(" ")}`).toBe(false);
    seen.add(key);
  }
  expect.soft(common, `${label} Git common directory reads`).toBe(needsCommon ? 1 : 0);
  expect.soft(identity, `${label} identity config reads`).toBeLessThanOrEqual(1);
  expect.soft(listings, `${label} unlocked store listings`)
    .toBeLessThanOrEqual(1 + completedLocks + fetches + completedWrites + pulledListings);
}

/** Instrument the built CLI and check each command in its own Trace2 stream */
export async function reviewTrace() {
  const directory = await mkdtemp(join(tmpdir(), "arc-review-trace-"));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  const preload = join(directory, "trace.cjs");
  await writeFile(preload, observer);
  let serial = 0;
  /** `pulledListings` are the listings a store pull the command makes needs, which no snapshot can serve */
  return async <T extends { stderr: string }>(label: string, needsCommon: boolean, run: (env: NodeJS.ProcessEnv) => Promise<T>,
    pulledListings = 0): Promise<T> => {
    const trace = join(directory, `${++serial}.jsonl`);
    const result = await run({ GIT_TRACE2_EVENT: trace,
      NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ""} --require=${JSON.stringify(preload)}` });
    const content = await readFile(trace, "utf8").catch((error: unknown) => { throw new Error(result.stderr, { cause: error }); });
    const events = content.split("\n").filter(Boolean).map(line => JSON.parse(line) as TraceEvent);
    checkTrace(events, label, needsCommon, pulledListings);
    return result;
  };
}

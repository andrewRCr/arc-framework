/** follow the continuations review and landing results name, each in a fresh CLI process */
import { mkdir, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { expect } from "vitest";
import type { z } from "zod";
import { armNextActions, armStates, commandResultArms } from "../../src/scripts/review-gate/core/review-continuation.js";
import { heldMerge } from "./github-branch-rules.js";
import { readResult } from "./review-closure-e2e.js";
import { expectReading, withResultJson } from "./review-result-reading.js";
import { readCommandResult } from "../../src/handlers/command-result-reading.js";

type Result = { exitCode: number; stdout: string; stderr: string };
type Cli = (args: string[], input?: unknown) => Promise<Result>;
type Supply = { path: string[]; detail: string };
export type Continuation = { argv: string[]; stdin?: unknown; supply?: Supply[]; reference?: { value: string; lifetime: string };
  awaits?: "owner-decision"; text?: string };
type Printed = Record<string, unknown> & { state?: string; status?: string; nextAction?: unknown; continuation?: Continuation };

/**
 * install a GitHub double in front of the scenario host that opens its pull request. a request opened as a draft is held
 * as one until it is marked ready, and any other reads as ready for review.
 */
export async function installOpeningHost(directory: string, scenario: { directory: string; pullUrl: string; env: { PATH: string } }) {
  await mkdir(directory, { recursive: true });
  const script = `#!/usr/bin/env node
const fs = require("node:fs");
const { execFileSync } = require("node:child_process");
const args = process.argv.slice(2);
const run = () => execFileSync(process.execPath, [${JSON.stringify(join(scenario.directory, "gh"))}, ...args], { encoding: "utf8" });
const forward = () => {
  try { return run(); } catch (error) {
    process.stdout.write(String(error.stdout ?? "")); process.stderr.write(String(error.stderr ?? ""));
    process.exit(error.status ?? 1);
  }
};
const hold = ${JSON.stringify(join(scenario.directory, "hold.json"))};
if (args[0] === "pr" && args[1] === "create") {
  if (args.includes("--draft")) fs.writeFileSync(hold, ${JSON.stringify(JSON.stringify(heldMerge({ pull: { draft: true } })))});
  fs.writeFileSync(${JSON.stringify(join(scenario.directory, "open"))}, "");
  console.log(${JSON.stringify(scenario.pullUrl)});
} else if (args[0] === "pr" && args[1] === "view") {
  // a pull request view answers only the fields its query names, as the host does, the draft state among them
  const value = JSON.parse(forward());
  const at = args.indexOf("--json");
  const fields = at < 0 ? null : String(args[at + 1] ?? "").split(",");
  const answer = Object.keys(value).length === 0 ? value : { ...value,
    isDraft: fs.existsSync(hold) && JSON.parse(fs.readFileSync(hold, "utf8")).pull.draft === true };
  console.log(JSON.stringify(fields === null ? answer : Object.fromEntries(Object.entries(answer).filter(([key]) => fields.includes(key)))));
} else require(${JSON.stringify(join(scenario.directory, "gh"))});
`;
  await writeFile(join(directory, "gh"), script, { mode: 0o755 });
  if (process.platform === "win32") {
    await writeFile(join(directory, "gh.cjs"), script);
    await writeFile(join(directory, "gh.cmd"), `@"${process.execPath}" "%~dp0gh.cjs" %*\r\n`);
  }
  return { PATH: `${directory}${delimiter}${scenario.env.PATH}` };
}

/** the verbs a continuation can name, longest first, so a ledger names the command and not its operands */
const VERBS = [
  "review local prepare", "review local attest", "review local resume", "review local cancel", "review hosted request",
  "review hosted await", "review hosted settle", "review change-request open", "review change-request resolve",
  "review checks await", "review changeset resolve", "review pre-publication", "review resolve", "review respond",
  "review reduce", "review status", "review stop", "review launch", "integrate checkpoint", "integrate merge", "errand merge",
  "base merge", "check new-head", "handoff write", "publish", "status", "errand open", "errand close", "review adversarial record",
  "task close",
].map(verb => verb.split(" "));

/** the verb a command's arguments begin with */
export function verbOf(args: readonly string[]): string {
  const verb = VERBS.find(words => words.every((word, index) => args[index] === word));
  if (verb === undefined) throw new Error(`No known verb begins ${args.join(" ")}`);
  return verb.join(" ");
}

function armOf(verb: string, result: Printed): string {
  if (typeof result.error === "object" && result.error !== null) return `${verb} refused ${String((result.error as { code?: unknown }).code)}`;
  // a lifecycle verb reports its status where a review verb reports its state
  return `${verb} ${String(result.state ?? result.status)} / ${typeof result.nextAction === "string" ? result.nextAction : "-"}`;
}

/** every state and next action of a printed result whose arm requires its continuation, named as the walk names them */
export function continuedArmKeys(printed: Record<string, z.ZodType>): string[] {
  return Object.entries(printed).flatMap(([verb, schema]) => commandResultArms(schema).flatMap((arm) => {
    const continuation: unknown = arm.shape.continuation;
    if (!(continuation instanceof Object) || (continuation as z.ZodType).safeParse(undefined).success) return [];
    return armStates(arm).flatMap(state => (armNextActions(arm) ?? ["-"]).map(action => `${verb} ${state} / ${action}`));
  }));
}

/** a command's own argv, asking for its one JSON result */
function asJson(args: readonly string[]): string[] {
  return args.includes("--json") ? [...args] : [...args, "--json"];
}

/** place each value the author or Owner supplies at its named path in a copy of the carried input */
export function suppliedInput(command: Continuation, values: Record<string, unknown>, omit: readonly string[] = []): unknown {
  const { stdin, supply = [] } = command;
  if (supply.length === 0) return stdin;
  const copy = structuredClone(stdin ?? {}) as Record<string, unknown>;
  for (const { path } of supply) {
    const key = path.join(".");
    if (omit.includes(key)) continue;
    expect(values, `the walk supplies ${key}`).toHaveProperty([key]);
    let parent = copy;
    for (const segment of path.slice(0, -1)) {
      parent[segment] ??= {};
      parent = parent[segment] as Record<string, unknown>;
    }
    parent[path.at(-1) ?? ""] = values[key];
  }
  return copy;
}

/**
 * run the hand-composed entries and every continuation a result names, recording each result's arm.
 *
 * each runs with `--json` added, the way a session that reads the next result's JSON runs it. every continuation a
 * result carries must be followed before the walk ends, and only the title and body files stand in for an operand.
 */
export function continuationWalk(input: { cli: Cli; git(args: string[]): Promise<unknown>; files: { title: string; body: string } }) {
  const arms: string[] = [];
  const continued: string[] = [];
  const owed = new Map<Continuation, string>();
  const argvAtCheckout = (argv: readonly string[]) => argv.map(value => value === "<title-file>" ? input.files.title
    : value === "<body-file>" ? input.files.body : value);
  const record = (verb: string, ran: { exitCode: number; stdout: string; stderr: string }, exit?: number): Printed => {
    const result = readResult(ran, exit) as Printed;
    // an Errand's close prints a terminal result, which names an outcome and has no reading of this kind
    if (verb === "errand close") {
      arms.push(`${verb} ${String(result.outcome)}`);
      return result;
    }
    // the reading the command prints without the flag is rendered from this same result
    const { stream, text } = readCommandResult(result);
    const rendered = { exitCode: ran.exitCode, stdout: stream === "stdout" ? `${text}\n` : "",
      stderr: stream === "stderr" ? `${text}\n` : "" };
    expectReading(rendered, result, ran.exitCode, `${verb} rendered reading`);
    arms.push(armOf(verb, result));
    if (result.continuation !== undefined) {
      owed.set(result.continuation, armOf(verb, result));
      continued.push(armOf(verb, result));
    }
    return result;
  };
  /** run the literal command and report its streams, including a refusal or a non-JSON release */
  async function run(continuation: Continuation, values: Record<string, unknown> = {}, omit: readonly string[] = [],
    json = withResultJson) {
    for (const operand of continuation.argv) {
      if (operand !== "<title-file>" && operand !== "<body-file>") expect(operand, continuation.argv.join(" ")).not.toMatch(/<[^>]*>/u);
    }
    expect(JSON.stringify(continuation.stdin ?? null)).not.toMatch(/"<[^"]*>"/u);
    if (continuation.reference !== undefined) {
      expect(JSON.stringify(continuation)).toContain(continuation.reference.value);
    }
    const stdin = suppliedInput(continuation, values, omit);
    const [program, ...args] = argvAtCheckout(continuation.argv);
    if (program === "git") {
      await input.git(args);
      return undefined;
    }
    expect(program).toBe("arc");
    return input.cli(json(args), stdin);
  }
  return {
    arms,
    run,
    argvAtCheckout,
    /** the arms whose result carried a continuation, in the order the walk reached them */
    continued,
    /** run an entry the caller composes, which no earlier result names */
    async enter(args: string[], stdin?: unknown, exit = 0): Promise<Printed> {
      return record(verbOf(args), await input.cli(asJson(args), stdin), exit);
    },
    /** run a command again without `--json`, where a rerun replays its result, and check its reading against the JSON */
    async reread(args: string[], stdin: unknown, printed: Printed, exit = 0): Promise<string[]> {
      return expectReading(await input.cli(args, stdin), printed, exit, `${verbOf(args)} reading`);
    },
    /** run a named continuation, adding the values it asks the caller to supply; a null exit accepts any status */
    async follow(continuation: Continuation, values: Record<string, unknown> = {}, exit: number | null = 0): Promise<Printed | undefined> {
      // two results that name the same command line and input name one step, so running it follows both
      const command = JSON.stringify([continuation.argv, continuation.stdin ?? null]);
      for (const other of owed.keys()) if (JSON.stringify([other.argv, other.stdin ?? null]) === command) owed.delete(other);
      const ran = await run(continuation, values, [], asJson);
      return ran === undefined ? undefined : record(verbOf(continuation.argv.slice(1)), ran, exit ?? undefined);
    },
    /** the arms whose continuation the walk has not yet run */
    unfollowed: () => [...owed.values()],
  };
}

/**
 * a session that carries a granted Errand along its run, with where it had each command from and which command wrote each
 * entry of the run's log.
 *
 * both are read off what was printed and stored, and never said by the case. a command is `printed` where a result that
 * the same session has seen holds it whole, with its input. it is `worded` where one only names it in its text. it is
 * `composed` where none does, so that nothing but the workflow the session follows could have told it. a session that
 * starts after a compaction has seen nothing of what the one before it was shown, only what the harness tells it.
 *
 * @module
 */
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { delimiter, join, resolve } from "node:path";
import { isDeepStrictEqual } from "node:util";
import { expect } from "vitest";
import type { LoggedEntry } from "../../src/lib/store/kinds/autonomy-log/index.js";
import { CLI_PATH } from "./cli-spawn.js";
import { execaWithTimeLimit } from "./execa-with-time-limit.js";
import { runLog } from "./granted-errand.js";
import type { CliCall } from "./landing-driver.js";
import type { ErrandFixture } from "./landing-errand.js";

/** where a session had a command from */
export type StepOrigin = "printed" | "worded" | "composed";
/** one command a session ran, by its words alone */
export interface FollowedStep { readonly command: string; readonly origin: StepOrigin }
/** an entry of the run's log, with the command that was running when it appeared */
export interface EntryWritten { readonly by: string; readonly entry: LoggedEntry }

/** a command as a result prints it: its words, its input, and the members the caller adds to that */
interface PrintedCommand { readonly argv: readonly string[]; readonly stdin: unknown; readonly supply: readonly (readonly string[])[]; readonly next: boolean }
interface Ran { readonly argv: readonly string[]; readonly stdin: unknown }
type Members = Record<string, unknown>;

const compactionHook = resolve(import.meta.dirname, "../../arc/system/.internal/harness-hooks/common/session-start-compact.mjs");
// the hook gives its own seed 20 s, and always prints after that
const hookLimit = 30_000;
const isMembers = (value: unknown): value is Members => typeof value === "object" && value !== null && !Array.isArray(value);
const isWords = (value: unknown): value is string[] => Array.isArray(value) && value.length > 0 && value.every(word => typeof word === "string");
// what these hold is a person's, a record's or a request's, and tells the session to run nothing
const NO_DIRECTION = new Set(["preflight", "confirmation", "report", "payload", "stdin", "closure", "breakOut", "recorded"]);

/** each command a result prints whole, the one it names next marked */
function readCommands(result: unknown, next = false): PrintedCommand[] {
  if (Array.isArray(result)) return result.flatMap(item => readCommands(item));
  if (!isMembers(result)) return [];
  const argv = [result.argv, result.command].find(isWords), supply = Array.isArray(result.supply) ? result.supply as { path: string[] }[] : [];
  return [...argv === undefined ? [] : [{ argv, stdin: result.stdin, supply: supply.map(({ path }) => path), next }],
    ...Object.entries(result).filter(([name]) => !NO_DIRECTION.has(name)).flatMap(([name, value]) => readCommands(value, name === "continuation"))];
}

/** each sentence of a result that tells the session what to do */
function readDirections(result: unknown): string[] {
  if (Array.isArray(result)) return result.flatMap(readDirections);
  if (!isMembers(result)) return [];
  return Object.entries(result).filter(([name]) => !NO_DIRECTION.has(name)).flatMap(([name, value]) =>
    typeof value === "string" ? ["text", "detail", "recommendedPromptText"].includes(name) ? [value] : [] : readDirections(value));
}

/** a request without the members its caller was to add, and without the generation, which a resume changes */
function asPrinted(stdin: unknown, supply: readonly (readonly string[])[], generation: boolean): unknown {
  if (!isMembers(stdin)) return stdin;
  const drop = (members: Members, [name = "", ...rest]: readonly string[]): Members => {
    const { [name]: value, ...others } = members, left = rest.length > 0 && isMembers(value) ? drop(value, rest) : {};
    return Object.keys(left).length === 0 ? others : { ...others, [name]: left };
  };
  return [...supply, ...generation ? [] : [["autonomyGeneration"]]].reduce(drop, JSON.parse(JSON.stringify(stdin)) as Members);
}

/** the words of a command that say what it is, without the flag for its JSON */
const bare = (argv: readonly string[]) => argv.filter(word => word !== "--json");
/** whether a command is run as a result has it, apart from the files and the arguments that it leaves to the session */
function hasWords(ran: Ran, { argv }: PrintedCommand): boolean {
  const asked = bare(argv), given = bare(ran.argv);
  return (asked[0] === "git" && asked.length === 2 ? given.length >= 2 : given.length === asked.length)
    && asked.every((word, index) => /^<[^>]+>$/u.test(word) || word === given[index]);
}
function matches(ran: Ran, printed: PrintedCommand, generation = true): boolean {
  if (!hasWords(ran, printed)) return false;
  // a person's own words take the place of the input here
  if (printed.argv.at(-2) === "--words") return true;
  return isDeepStrictEqual(asPrinted(ran.stdin, printed.supply, generation), asPrinted(printed.stdin, printed.supply, generation));
}

/** a command by its own words, with nothing that differs from one run to the next */
export function nameOf(argv: readonly string[]): string {
  const [program = "", ...words] = argv;
  if (program === "git") return `git ${words[0] ?? ""}`;
  const end = words[0] === "review" ? words.findIndex(word => word.startsWith("-")) : words[1] === "boundary" ? 3 : 2;
  return [program, ...words.slice(0, end < 0 ? undefined : end)].join(" ");
}

/** end a session as a compaction does, with the hook that ships for it, and give what the hook tells the next one */
async function compact(f: ErrandFixture): Promise<string> {
  const arc = `"${process.execPath}" "${CLI_PATH}"`;
  const hook = await execaWithTimeLimit(process.execPath, [compactionHook], { cwd: f.cwd, reject: false, timeout: hookLimit,
    // without a session's ID the hook holds no tool back
    input: `${JSON.stringify({ hook_event_name: "SessionStart", source: "compact" })}\n`,
    env: { ...process.env, ARC_DISABLE_UPDATE_CHECKS: "1", NO_COLOR: "1", CLAUDE_PROJECT_DIR: f.cwd, ARC_HOOK_ARC_COMMAND: arc, ARC_HOOK_SEED_TIMEOUT_MS: "" } });
  expect(hook.exitCode, hook.stderr).toBe(0);
  const { hookSpecificOutput: { additionalContext } } = JSON.parse(hook.stdout) as { hookSpecificOutput: { additionalContext: string } };
  return additionalContext.replaceAll(arc, "arc");
}

/** a `gh` in front of the test host that keeps what it was asked and hands each call on */
async function installHostLog(directory: string, env: NodeJS.ProcessEnv) {
  const calls = join(directory, "calls"), below = join((env.PATH ?? "").split(delimiter)[0] ?? "", "gh");
  await mkdir(directory, { recursive: true });
  await writeFile(calls, "");
  const script = `#!/usr/bin/env node
require("node:fs").appendFileSync(${JSON.stringify(calls)}, JSON.stringify(process.argv.slice(2)) + "\\n");
require(${JSON.stringify(below)});
`;
  await writeFile(join(directory, "gh"), script, { mode: 0o755 });
  if (process.platform === "win32") {
    await writeFile(join(directory, "gh.cjs"), script);
    await writeFile(join(directory, "gh.cmd"), `@"${process.execPath}" "%~dp0gh.cjs" %*\r\n`);
  }
  return {
    env: { ...env, PATH: `${directory}${delimiter}${env.PATH ?? ""}` },
    calls: async () => (await readFile(calls, "utf8")).split("\n").filter(line => line !== "").map(line => JSON.parse(line) as string[]),
  };
}

/** a run to follow: its sessions, every command they ran in order, and what wrote each entry of its log */
export async function followedRun(f: ErrandFixture) {
  const log = runLog(f), host = await installHostLog(join(f.cwd, ".git", "host-log"), { ...f.host.env, ...f.reviewer.env });
  const steps: FollowedStep[] = [], written: EntryWritten[] = [];

  /** find which command wrote what is new in the log, and hold what it said it wrote to that */
  async function attribute(by: string, printed: unknown): Promise<void> {
    const known = new Set(written.map(({ entry }) => entry.id)), added = (await log.entries()).filter(({ id }) => !known.has(id));
    written.push(...added.map(entry => ({ by, entry })));
    if (!isMembers(printed) || !("recorded" in printed)) return;
    const { entries } = (printed.recorded ?? { entries: [] }) as { entries: { id: string }[] };
    expect(entries.map(({ id }) => id), by).toEqual(added.map(({ id }) => id));
  }

  /** start a session that has seen nothing yet, apart from what its harness told it */
  function session(told: readonly string[] = []) {
    const printed: PrintedCommand[] = [], ran: Ran[] = [];
    /** each text that told it what to do, with how many commands it had run by then */
    const directions = told.map(text => ({ text, at: 0 }));

    function originOf(call: Ran): StepOrigin {
      if (printed.some(command => matches(call, command))) return "printed";
      // the same boundary once more, which an answer asks for without repeating the command
      const before = ran.map(earlier => isDeepStrictEqual(earlier, call)).lastIndexOf(true);
      if (before >= 0 && directions.some(({ text, at }) => at > before && /\b(?:boundary again|again where it stopped)\b/u.test(text))) return "worded";
      if (printed.some(command => hasWords(call, command))) return "composed";
      const words = bare(call.argv).filter(word => word !== "-").join(" ");
      return directions.some(({ text }) => text.includes(words)) ? "worded" : "composed";
    }
    const keep = (call: Ran) => {
      steps.push({ command: nameOf(call.argv), origin: originOf(call) });
      ran.push(call);
    };
    const learn = (result: unknown) => {
      // a page sets each command it has the session run apart from the record it shows
      const texts = typeof result === "string" ? result.match(/`arc [^`]+`/gu) ?? [] : readDirections(result);
      directions.push(...texts.map(text => ({ text, at: ran.length })));
      printed.push(...readCommands(result));
    };

    const d = f.session(f.cwd, host.env, async ({ args, stdin, result }: CliCall) => {
      const call = { argv: ["arc", ...args], stdin };
      keep(call);
      let said: unknown = result.stdout;
      try { said = JSON.parse(result.stdout); } catch { /* a page is read as the text it is */ }
      learn(said);
      await attribute(nameOf(call.argv), said);
    });
    return {
      d,
      /** run one command and give its JSON */
      async arc(argv: readonly string[], stdin?: unknown, exit = 0): Promise<unknown> {
        const { exitCode, stdout, stderr } = await d.cli(argv.slice(1), stdin);
        expect(exitCode, stdout + stderr).toBe(exit);
        return JSON.parse(stdout);
      },
      /** run one Git command */
      async git(argv: readonly string[]): Promise<string> {
        keep({ argv, stdin: undefined });
        return f.git(...argv.slice(1));
      },
      /** each command a result named next that this session never ran, whatever generation it came with */
      passedOver: () => printed.filter(({ next, argv }) => next && argv[0] === "arc").filter(command => !ran.some(call => matches(call, command, false))).map(({ argv }) => nameOf(argv)),
    };
  }

  return { session, steps, log,
    /** the session that takes over after a compaction */
    compacted: async () => session([await compact(f)]),
    /** how often the host was asked to open a change request, and to merge one */
    async hostActs() {
      const calls = await host.calls();
      return { opened: calls.filter(([noun, verb]) => noun === "pr" && verb === "create").length,
        merged: calls.filter(([noun, path = ""]) => (noun === "api" && path.endsWith("/merge")) || (noun === "pr" && path === "merge")).length };
    },
    /** each entry of the log as it stands, with the command that wrote it */
    written: async () => (await log.entries()).map(entry => ({ by: written.find(each => each.entry.id === entry.id)?.by ?? "nothing that ran", entry })),
    /** the commands that no result printed or named, in the order they were run */
    composed: () => steps.filter(({ origin }) => origin === "composed").map(({ command }) => command) };
}
/** one session of a run that is followed */
export type FollowedSession = ReturnType<Awaited<ReturnType<typeof followedRun>>["session"]>;

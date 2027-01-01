import type { ExecFileException } from "node:child_process";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { CLI_PATH, assertCliBuilt } from "../cli-spawn.js";
import { execFileWithTimeLimit } from "../exec-file-with-time-limit.js";
import { recordCliInvocationForCurrentTest } from "../test-cost-timeout.js";
import { TestTimeLimitError } from "../test-time-limit-error.js";
import type {
  ContentParseEvent, DecodeEvent, MetadataParseEvent, ObjectReadEvent, ProjectionStartEvent, PullEvent,
} from "../../../src/lib/store/diagnostics.js";

const preload = new URL("./measure-cli-preload.mjs", import.meta.url).href;

interface StoreEvents {
  "object-read": ObjectReadEvent;
  "decode": DecodeEvent;
  "metadata-parse": MetadataParseEvent;
  "content-parse": ContentParseEvent;
  "projection-start": ProjectionStartEvent;
  "pull": PullEvent;
}

export type StoreDiagnosticChannel = keyof StoreEvents;
export type StoreDiagnosticEvent = {
  [Channel in StoreDiagnosticChannel]: { channel: Channel; payload: StoreEvents[Channel] };
}[StoreDiagnosticChannel];

export interface GitStart {
  sid: string;
  argv: string[];
}

export interface MeasureStoreCliOptions {
  cwd: string;
  channels: readonly StoreDiagnosticChannel[];
  /** time limit in milliseconds for each CLI invocation */
  timeout: number;
  env?: NodeJS.ProcessEnv;
  /** defaults to true. set false when measuring the checkout's first invocation. */
  warmUp?: boolean;
  /** defaults to 0. the exit code of a command that is measured doing only part of what it was asked. */
  exitCode?: number;
  /** defaults to true. set false for wall-clock timing without Git tracing. */
  traceGit?: boolean;
}

export interface MeasuredStoreCli {
  stdout: string;
  stderr: string;
  wallMs: number;
  gitStarts: GitStart[];
  events: StoreDiagnosticEvent[];
}

type RunPhase = "warm-up" | "measured";

async function runFixtureCli(args: readonly string[], options: MeasureStoreCliOptions, phase: RunPhase, directory: string) {
  const trace = options.traceGit === false ? undefined : join(directory, `${phase}-git.jsonl`);
  const diagnostics = join(directory, `${phase}-store.jsonl`);
  await Promise.all([trace === undefined ? undefined : writeFile(trace, ""), writeFile(diagnostics, "")]);
  const env = { ...process.env, ...options.env, FORCE_COLOR: undefined, NO_COLOR: "1", CLICOLOR: undefined,
    CLICOLOR_FORCE: undefined, ARC_DISABLE_UPDATE_CHECKS: "1", GIT_TRACE2_PARENT_SID: undefined, GIT_TRACE2_EVENT: trace,
    ARC_TEST_MEASURE_CLI_CHANNELS: options.channels.join(","), ARC_TEST_MEASURE_CLI_DIAGNOSTICS: diagnostics };
  recordCliInvocationForCurrentTest(options.timeout);
  const argv = ["--import", preload, CLI_PATH, ...args];
  const execution = { cwd: options.cwd, env, timeout: options.timeout, killSignal: "SIGKILL" as const };
  const start = performance.now(), expectedExit = options.exitCode ?? 0;
  try {
    const output = await execFileWithTimeLimit(process.execPath, argv, execution);
    const wallMs = performance.now() - start;
    if (expectedExit !== 0) throw new Error(`arc ${JSON.stringify(args)} ${phase} exited 0, not ${expectedExit}`);
    return { trace, diagnostics, wallMs, ...output };
  } catch (error) {
    const failure = error as ExecFileException & { stdout?: string; stderr?: string };
    if (expectedExit !== 0 && failure.code === expectedExit) {
      return { trace, diagnostics, wallMs: performance.now() - start, stdout: failure.stdout ?? "", stderr: failure.stderr ?? "" };
    }
    const limited = error instanceof TestTimeLimitError;
    const status = limited ? `over its ${options.timeout}ms limit`
      : typeof failure.code === "number" ? `exit ${failure.code}` : failure.code ?? failure.signal ?? "spawn error";
    throw new (limited ? TestTimeLimitError : Error)(`arc ${JSON.stringify(args)} ${phase} failed (${status})\nstdout:\n${failure.stdout ?? ""}\nstderr:\n${failure.stderr ?? ""}`,
      { cause: error });
  }
}

async function readJsonLines(path: string): Promise<unknown[]> {
  return (await readFile(path, "utf8")).split("\n").filter(Boolean).map((line): unknown => JSON.parse(line));
}

function gitStarts(events: unknown[]): GitStart[] {
  const starts: GitStart[] = [];
  for (const event of events) {
    if (typeof event !== "object" || event === null || !("event" in event) || event.event !== "start") continue;
    if (!("sid" in event) || typeof event.sid !== "string" || !("argv" in event) || !Array.isArray(event.argv)
      || !event.argv.every((arg: unknown) => typeof arg === "string")) {
      throw new Error(`Invalid Git trace start: ${JSON.stringify(event)}`);
    }
    if (!event.sid.includes("/")) starts.push({ sid: event.sid, argv: event.argv });
  }
  return starts;
}

/** the Git processes a trace file records as started by the traced process, without the ones Git starts itself */
export async function readGitStarts(trace: string): Promise<GitStart[]> {
  return gitStarts(await readJsonLines(trace));
}

/** run the built CLI in a fixture and collect the measured run's Git starts, subscribed store events and output */
export async function measureStoreCli(args: readonly string[], options: MeasureStoreCliOptions): Promise<MeasuredStoreCli> {
  assertCliBuilt();
  const directory = await mkdtemp(join(tmpdir(), "arc-measure-cli-"));
  try {
    if (options.warmUp !== false) await runFixtureCli(args, options, "warm-up", directory);
    const { trace, diagnostics, wallMs, stdout, stderr } = await runFixtureCli(args, options, "measured", directory);
    const [starts, diagnosticEvents] = await Promise.all([trace === undefined ? [] : readGitStarts(trace), readJsonLines(diagnostics)]);
    // the preload writes the channel name with each payload from the store's typed publishers
    return { stdout, stderr, wallMs, gitStarts: starts, events: diagnosticEvents as StoreDiagnosticEvent[] };
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
}

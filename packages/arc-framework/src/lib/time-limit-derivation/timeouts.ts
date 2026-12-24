/** classify each time limit a shard record shows by the timer that ended it */

import { matches, timeLimitTimer, type TimeLimitTimer } from "../portability-check/rule.js";
import type { KnownFailureEntry } from "../portability-known-failures.js";
import { parsePortabilityRecord, type PortabilityError, type PortabilityErrorDetail, type PortabilityRecord,
  type PortabilityRunErrorSource, type PortabilityTask } from "../portability-record.js";
import type { DerivationArtifact, DerivationPlatform } from "./artifacts.js";
import type { RunReports } from "./runs.js";
import type { CaseSamples } from "./samples.js";

const recordPlatforms = { Windows: "win32", macOS: "darwin", Linux: "linux" } as const;
// the known-failures list holds no Linux entries
const listPlatforms = { Windows: "windows", macOS: "macos", Linux: undefined } as const;

/** the run and report archive a time limit or failed row was read from */
export interface RowOrigin {
  readonly runId: string;
  readonly artifactName: string;
}

/** the first line of a time-limit error's own message, and of the error that carries it when that is another */
export interface LimitLines {
  /** the task's or run's first recorded error, or for a helper's limit the `TestTimeLimitError` along its causes */
  readonly firstLine: string;
  /** the first recorded error, where a helper's `TestTimeLimitError` is one of its causes */
  readonly outerLine?: string;
}

/** a task a recorded time limit ended, as one archive's shard record shows it */
export type TimeLimitStop = RowOrigin & LimitLines & {
  readonly timer: TimeLimitTimer;
  /** whether a known-failures entry for the task's platform, file, kind and name matches that error */
  readonly listed: boolean;
} & (
  /** a test cut right after another cut test in its file, within one record, with that earlier test's name */
  | { readonly kind: "test"; readonly followedCut?: string }
  /** a suite's or file's own stop, with its descendant tests that did not pass and have no error of their own */
  | { readonly kind: "suite" | "file"; readonly blocked: readonly string[] }
);

/**
 * why no shard record classifies a failed report row: its archive holds no record, or its record holds no failed test
 * of its own to explain it
 */
export type UnclassifiedReason =
  | "no-record"
  /** the record holds no test of its file and name */
  | "no-test"
  /** the record holds its name only on tests that did not fail */
  | "not-failed"
  /** the record's failed tests of its name have no error of their own */
  | "no-error"
  /** the report has more failed rows of its name than the record has failed tests with an error of their own */
  | "outnumbered";

/** a failed report row no shard record can classify */
export interface UnclassifiedRow extends RowOrigin {
  readonly reason: UnclassifiedReason;
}

/** the time-limit stops and unclassifiable failures of one name in one package-relative file on one platform */
export interface CaseTimeLimits {
  readonly platform: DerivationPlatform;
  readonly file: string;
  readonly fullName: string;
  readonly stops: TimeLimitStop[];
  readonly unclassified: UnclassifiedRow[];
}

/** a time limit among a record's run errors, which names no task, for a session to identify the limit */
export interface RunErrorLimit extends RowOrigin, LimitLines {
  readonly platform: DerivationPlatform;
  readonly source: PortabilityRunErrorSource;
  readonly timer: TimeLimitTimer;
}

/** the classified time limits and unclassifiable failed rows by case, and the time limits among run errors */
export interface TimeLimitReading {
  readonly timeLimits: readonly CaseTimeLimits[];
  readonly runErrorLimits: readonly RunErrorLimit[];
}

type Groups = Map<string, CaseTimeLimits>;
type Children = ReadonlyMap<string, readonly PortabilityTask[]>;

interface RecordOrigin extends RowOrigin {
  readonly platform: DerivationPlatform;
}

function caseGroup(groups: Groups, platform: DerivationPlatform, file: string, fullName: string): CaseTimeLimits {
  const key = JSON.stringify([platform, file, fullName]);
  const existing = groups.get(key);
  if (existing !== undefined) return existing;
  const created: CaseTimeLimits = { platform, file, fullName, stops: [], unclassified: [] };
  groups.set(key, created);
  return created;
}

function parseRecord(artifact: DerivationArtifact, text: string): PortabilityRecord | string {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  const record = parsePortabilityRecord(value);
  if (record === null) return "Its shape or schema version is unsupported.";
  // a lifted job's record names shard 1 of 1 under an archive named for its job, so only the platform is compared
  const platform = recordPlatforms[artifact.platform];
  if (record.platform !== platform) {
    return `It names platform ${record.platform}, but the archive is a ${artifact.platform} (${platform}) archive.`;
  }
  return record;
}

function readRecord(runId: string, artifact: DerivationArtifact, text: string): PortabilityRecord {
  const record = parseRecord(artifact, text);
  if (typeof record === "string") throw new Error(`Invalid shard record in ${artifact.name} for run ${runId}. ${record}`);
  return record;
}

function firstLine({ message }: PortabilityErrorDetail): string {
  return message.split(/\r?\n/u, 1)[0] ?? "";
}

// a helper's own message can name its limit where the error carrying it, such as a Git process error, names only the
// command; Vitest's own limits are the error itself
function limitLines(error: PortabilityError, timer: TimeLimitTimer): LimitLines {
  const own = timer === "helper" && error.name !== "TestTimeLimitError"
    ? error.causes.find(cause => cause.name === "TestTimeLimitError") : undefined;
  return own === undefined ? { firstLine: firstLine(error) } : { firstLine: firstLine(own), outerLine: firstLine(error) };
}

function childrenOf(record: PortabilityRecord): Children {
  const children = new Map<string, PortabilityTask[]>();
  for (const task of record.tasks) {
    if (task.parentId === null) continue;
    const siblings = children.get(task.parentId) ?? [];
    siblings.push(task);
    children.set(task.parentId, siblings);
  }
  return children;
}

// a suite's or file's failed hook leaves its tests skipped, or failed with nothing recorded of their own
function blockedTests(id: string, children: Children, seen = new Set([id])): string[] {
  return (children.get(id) ?? []).flatMap(child => {
    if (seen.has(child.id)) return [];
    seen.add(child.id);
    if (child.kind !== "test") return blockedTests(child.id, children, seen);
    return child.state !== "passed" && child.errors.length === 0 ? [child.name] : [];
  });
}

function timerOf(task: PortabilityTask): TimeLimitTimer | undefined {
  const [first] = task.errors;
  return first === undefined ? undefined : timeLimitTimer(first);
}

// a cut is Vitest's case or per-case hook stop, so a helper's limit and a suite's or file's own stop are not
function isCut(task: PortabilityTask): boolean {
  const timer = timerOf(task);
  return task.kind === "test" && (timer === "case" || timer === "hook");
}

function isListed(entries: readonly KnownFailureEntry[], platform: DerivationPlatform, task: PortabilityTask,
  error: PortabilityError): boolean {
  const listed = listPlatforms[platform];
  return listed !== undefined && entries.some(entry => entry.platform === listed && entry.file === task.file
    && entry.kind === task.kind && entry.name === task.name && matches(entry, error));
}

function classifyRecord(groups: Groups, origin: RecordOrigin, record: PortabilityRecord,
  entries: readonly KnownFailureEntry[]): void {
  const { platform, ...from } = origin;
  const children = childrenOf(record);
  // a record keeps each file's definition order, the order its tests ran
  const lastTests = new Map<string, PortabilityTask>();
  for (const task of record.tasks) {
    const earlier = task.kind === "test" ? lastTests.get(task.file) : undefined;
    if (task.kind === "test") lastTests.set(task.file, task);
    const [first] = task.errors;
    const timer = timerOf(task);
    if (first === undefined || timer === undefined) continue;
    const details = { ...from, timer, ...limitLines(first, timer), listed: isListed(entries, platform, task, first) };
    const followed = earlier !== undefined && isCut(earlier) && isCut(task) ? { followedCut: earlier.name } : {};
    const stop: TimeLimitStop = task.kind === "test" ? { ...details, kind: "test", ...followed }
      : { ...details, kind: task.kind, blocked: blockedTests(task.id, children) };
    caseGroup(groups, platform, task.file, task.name).stops.push(stop);
  }
}

function timedRunErrors(origin: RecordOrigin, { runErrors }: PortabilityRecord): RunErrorLimit[] {
  return runErrors.flatMap(({ source, error }) => {
    const timer = timeLimitTimer(error);
    return timer === undefined ? [] : [{ ...origin, source, timer, ...limitLines(error, timer) }];
  });
}

function archiveKey({ runId, artifactName }: RowOrigin): string {
  return JSON.stringify([runId, artifactName]);
}

function testKey(file: string, name: string): string {
  return JSON.stringify([file, name]);
}

// a record's tests of one file and name: how many failed, and how many of those have an error of their own, the only
// tests that explain a failed row
interface Tally {
  readonly failed: number;
  readonly explaining: number;
}

// a record's test name is its titles joined by a space, as a report row's full name is
function recordedTests(record: PortabilityRecord): ReadonlyMap<string, Tally> {
  const tallies = new Map<string, Tally>();
  for (const task of record.tasks) {
    if (task.kind !== "test") continue;
    const key = testKey(task.file, task.name);
    const { failed, explaining } = tallies.get(key) ?? { failed: 0, explaining: 0 };
    const own = task.state === "failed" ? 1 : 0;
    tallies.set(key, { failed: failed + own, explaining: explaining + (task.errors.length > 0 ? own : 0) });
  }
  return tallies;
}

// the reason a failed row is unexplained, given how many rows of its name its archive's tests have explained before it
function unexplainedBy(tally: Tally | undefined, explained: number): UnclassifiedReason | undefined {
  if (tally === undefined) return "no-test";
  const { failed, explaining } = tally;
  if (explained < explaining) return undefined;
  if (explaining > 0) return "outnumbered";
  return failed === 0 ? "not-failed" : "no-error";
}

// a failed row is explained only by a failed test of its own with an error, one test for each row of its name
function setApart(groups: Groups, cases: readonly CaseSamples[],
  recorded: ReadonlyMap<string, ReadonlyMap<string, Tally>>): void {
  for (const { platform, file, fullName, failures } of cases) {
    // a case's rows are in the order the reports hold them, so the first rows of an archive are the ones explained
    const explained = new Map<string, number>();
    for (const { runId, artifactName } of failures) {
      const archive = archiveKey({ runId, artifactName });
      const tests = recorded.get(archive);
      const count = explained.get(archive) ?? 0;
      const reason = tests === undefined ? "no-record" : unexplainedBy(tests.get(testKey(file, fullName)), count);
      if (reason === undefined) explained.set(archive, count + 1);
      else caseGroup(groups, platform, file, fullName).unclassified.push({ runId, artifactName, reason });
    }
  }
}

/** classify every time limit in the runs' shard records and set apart the failed rows no record can classify */
export function classifyTimeLimits(runs: readonly RunReports[], cases: readonly CaseSamples[],
  knownFailures: readonly KnownFailureEntry[]): TimeLimitReading {
  const groups: Groups = new Map();
  const recorded = new Map<string, ReadonlyMap<string, Tally>>();
  const runErrorLimits: RunErrorLimit[] = [];
  for (const run of runs) {
    for (const artifact of run.artifacts) {
      const text = run.records.get(artifact.name);
      if (text === undefined) continue;
      const origin = { runId: run.id, artifactName: artifact.name, platform: artifact.platform };
      const record = readRecord(run.id, artifact, text);
      classifyRecord(groups, origin, record, knownFailures);
      runErrorLimits.push(...timedRunErrors(origin, record));
      recorded.set(archiveKey(origin), recordedTests(record));
    }
  }
  setApart(groups, cases, recorded);
  return { timeLimits: [...groups.values()], runErrorLimits };
}

/** classify each time limit a shard record shows by the timer that ended it */

import { matches, timeLimitTimer, type TimeLimitTimer } from "../portability-check/rule.js";
import type { KnownFailureEntry } from "../portability-known-failures.js";
import { parsePortabilityRecord, type PortabilityError, type PortabilityRecord,
  type PortabilityTask } from "../portability-record.js";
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

/** a task a recorded time limit ended, as one archive's shard record shows it */
export type TimeLimitStop = RowOrigin & {
  readonly timer: TimeLimitTimer;
  /** the first line of the task's first recorded error */
  readonly firstLine: string;
  /** whether a known-failures entry for the task's platform, file, kind and name matches that error */
  readonly listed: boolean;
} & (
  /** a test cut right after another cut test in its file, within one record, with that earlier test's name */
  | { readonly kind: "test"; readonly followedCut?: string }
  /** a suite's or file's own stop, with its descendant tests that did not pass and have no error of their own */
  | { readonly kind: "suite" | "file"; readonly blocked: readonly string[] }
);

/** a failed report row no shard record can classify */
export interface UnclassifiedRow extends RowOrigin {
  readonly reason: "no-record";
}

/** the time-limit stops and unclassifiable failures of one name in one package-relative file on one platform */
export interface CaseTimeLimits {
  readonly platform: DerivationPlatform;
  readonly file: string;
  readonly fullName: string;
  readonly stops: TimeLimitStop[];
  readonly unclassified: UnclassifiedRow[];
}

/** a failed report row whose archive's record holds no test of its file and full name */
export interface UnjoinedRow extends RowOrigin {
  readonly platform: DerivationPlatform;
  readonly file: string;
  readonly fullName: string;
}

/** the classified time limits by case, with any failed rows their records do not hold */
export interface TimeLimitReading {
  readonly timeLimits: readonly CaseTimeLimits[];
  readonly unjoined: readonly UnjoinedRow[];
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

function firstLine({ message }: PortabilityError): string {
  return message.split(/\r?\n/u, 1)[0] ?? "";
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
    const details = { ...from, timer, firstLine: firstLine(first), listed: isListed(entries, platform, task, first) };
    const followed = earlier !== undefined && isCut(earlier) && isCut(task) ? { followedCut: earlier.name } : {};
    const stop: TimeLimitStop = task.kind === "test" ? { ...details, kind: "test", ...followed }
      : { ...details, kind: task.kind, blocked: blockedTests(task.id, children) };
    caseGroup(groups, platform, task.file, task.name).stops.push(stop);
  }
}

function archiveKey({ runId, artifactName }: RowOrigin): string {
  return JSON.stringify([runId, artifactName]);
}

function testKey(file: string, name: string): string {
  return JSON.stringify([file, name]);
}

// a record's test name is its titles joined by a space, as a report row's full name is
function recordedTests(record: PortabilityRecord): ReadonlySet<string> {
  return new Set(record.tasks.flatMap(task => task.kind === "test" ? [testKey(task.file, task.name)] : []));
}

function setApart(groups: Groups, cases: readonly CaseSamples[],
  recorded: ReadonlyMap<string, ReadonlySet<string>>): UnjoinedRow[] {
  const unjoined: UnjoinedRow[] = [];
  for (const { platform, file, fullName, failures } of cases) {
    for (const { runId, artifactName } of failures) {
      const tests = recorded.get(archiveKey({ runId, artifactName }));
      if (tests === undefined) {
        caseGroup(groups, platform, file, fullName).unclassified.push({ runId, artifactName, reason: "no-record" });
      } else if (!tests.has(testKey(file, fullName))) {
        unjoined.push({ platform, file, fullName, runId, artifactName });
      }
    }
  }
  return unjoined;
}

/** classify every time limit in the runs' shard records and set apart the failed rows no record can classify */
export function classifyTimeLimits(runs: readonly RunReports[], cases: readonly CaseSamples[],
  knownFailures: readonly KnownFailureEntry[]): TimeLimitReading {
  const groups: Groups = new Map();
  const recorded = new Map<string, ReadonlySet<string>>();
  for (const run of runs) {
    for (const artifact of run.artifacts) {
      const text = run.records.get(artifact.name);
      if (text === undefined) continue;
      const origin = { runId: run.id, artifactName: artifact.name, platform: artifact.platform };
      const record = readRecord(run.id, artifact, text);
      classifyRecord(groups, origin, record, knownFailures);
      recorded.set(archiveKey(origin), recordedTests(record));
    }
  }
  const unjoined = setApart(groups, cases, recorded);
  return { timeLimits: [...groups.values()], unjoined };
}

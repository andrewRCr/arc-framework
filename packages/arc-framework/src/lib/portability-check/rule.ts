/** decide a whole-suite run's verdict from its gathered evidence */
import type { KnownFailureEntry } from "../portability-known-failures.js";
import type { PortabilityError, PortabilityRecord, PortabilityRunError, PortabilityTask } from "../portability-record.js";
import type { PortabilityInput } from "./gather.js";

interface ShardLocation {
  readonly platform: KnownFailureEntry["platform"];
  readonly shard: number;
  readonly attempt: number;
}

interface TaskLocation extends ShardLocation, Pick<PortabilityTask, "file" | "kind" | "name"> {
  readonly taskId: string;
}

type TaskErrorOutcome = {
  readonly task: TaskLocation;
  readonly error: PortabilityError;
  readonly synthetic: boolean;
} & (
  | { readonly outcome: "covered"; readonly entry: KnownFailureEntry }
  | { readonly outcome: "time-limit" }
  | { readonly outcome: "red"; readonly reason: "unlisted-error" }
);

interface TimeLimitCase {
  readonly task: TaskLocation;
  readonly firstError: PortabilityError;
  readonly laterErrors: readonly PortabilityError[];
}

type EntryStatus = "matched" | "passed" | "unmatched" | "gone";

interface EntryResult {
  readonly entry: KnownFailureEntry;
  readonly status?: EntryStatus;
}

interface DuplicateTestName {
  readonly reason: "duplicate-test-name";
  readonly tasks: readonly TaskLocation[];
}

interface RunErrorOutcome extends PortabilityRunError {
  readonly location: ShardLocation;
  readonly outcome: "red";
  readonly reason: "run-error";
}

interface InputProblem {
  readonly reason: "input-problem";
  readonly problem: string;
}

type ErrorOutcome = TaskErrorOutcome | RunErrorOutcome;
type RedItem = Extract<ErrorOutcome, { outcome: "red" }> | DuplicateTestName | InputProblem;

/** the run details and all findings needed to summarize its verdict */
export interface PortabilityResult extends Pick<PortabilityInput, "id" | "head" | "checkoutHead" | "latestAttempt" | "coverage" | "problems"> {
  readonly verdict: "green" | "red";
  readonly errors: readonly ErrorOutcome[];
  readonly timeLimits: readonly TimeLimitCase[];
  readonly redItems: readonly RedItem[];
  readonly entries: readonly EntryResult[];
}

const platforms = { Windows: "windows", macOS: "macos" } as const;

type TaskIdentity = Pick<TaskLocation, "platform" | "file" | "kind" | "name">;

interface Findings {
  errors: ErrorOutcome[];
  timeLimits: TimeLimitCase[];
  redItems: RedItem[];
  statuses: Map<KnownFailureEntry, EntryStatus | undefined>;
}

function taskKey({ platform, file, kind, name }: TaskIdentity): string {
  return JSON.stringify([platform, file, kind, name]);
}

function indexEntries(entries: PortabilityInput["knownFailures"]): ReadonlyMap<string, readonly KnownFailureEntry[]> {
  const index = new Map<string, KnownFailureEntry[]>();
  for (const entry of entries) {
    const key = taskKey(entry);
    const group = index.get(key) ?? [];
    group.push(entry);
    index.set(key, group);
  }
  return index;
}

function isTimeLimit(error: PortabilityError): boolean {
  return /^(?:(?:Test|Hook) timed out in \d+ms\.|The \S+ phase of "[^"]+" hook timed out after \d+ms\.)/u.test(error.message)
    || error.name === "TestTimeLimitError"
    || error.causes.some(cause => cause.name === "TestTimeLimitError");
}

function matches(entry: KnownFailureEntry, error: PortabilityError): boolean {
  const { text } = entry;
  return text === undefined || error.message.includes(text) || error.causes.some(cause => cause.message.includes(text));
}

function observedStatus(entry: KnownFailureEntry, state: PortabilityTask["state"],
  matched: ReadonlySet<KnownFailureEntry>): EntryStatus | undefined {
  if (state !== "passed" && state !== "failed") return undefined;
  if (matched.has(entry)) return "matched";
  if (state === "passed") return "passed";
  return entry.text === undefined ? undefined : "unmatched";
}

// a duplicate name can produce several observations for one entry
const statusPriority = { gone: 0, unmatched: 1, passed: 2, matched: 3 } as const;

function recordStatuses(entries: readonly KnownFailureEntry[], task: PortabilityTask,
  matched: ReadonlySet<KnownFailureEntry>, statuses: Findings["statuses"]): void {
  for (const entry of entries) {
    const observed = observedStatus(entry, task.state, matched);
    const previous = statuses.get(entry);
    if (previous === undefined || (observed !== undefined && statusPriority[observed] > statusPriority[previous])) {
      statuses.set(entry, observed);
    }
  }
}

function recordTask(location: TaskLocation, task: PortabilityTask, entries: readonly KnownFailureEntry[],
  findings: Findings, { synthetic, lastAttempt }: { synthetic: boolean; lastAttempt: boolean }): void {
  const matched = new Set<KnownFailureEntry>();
  const errors = synthetic ? [{ name: "", message: "", causes: [] }] : task.errors;
  const [firstError, ...laterErrors] = task.errors;
  const timeLimited = firstError !== undefined && isTimeLimit(firstError);
  if (timeLimited) findings.timeLimits.push({ task: location, firstError, laterErrors });
  for (const error of errors) {
    const matching = entries.filter(entry => synthetic ? entry.kind === "test" && entry.text === undefined : matches(entry, error));
    for (const entry of matching) matched.add(entry);
    const [entry] = matching;
    const details = { task: location, error, synthetic };
    if (timeLimited) findings.errors.push({ ...details, outcome: "time-limit" });
    else if (entry !== undefined) findings.errors.push({ ...details, outcome: "covered", entry });
    else {
      const red = { ...details, outcome: "red", reason: "unlisted-error" } as const;
      findings.errors.push(red);
      findings.redItems.push(red);
    }
  }
  if (lastAttempt) recordStatuses(entries, task, matched, findings.statuses);
}

function entryResult(entry: KnownFailureEntry, statuses: Findings["statuses"]): EntryResult {
  const status = statuses.has(entry) ? statuses.get(entry) : "gone";
  return status === undefined ? { entry } : { entry, status };
}

function recordShard(shard: ShardLocation, record: PortabilityRecord, findings: Findings,
  byTask: ReturnType<typeof indexEntries>, lastAttempt: boolean): void {
  const failedParents = new Set(record.tasks.flatMap(task =>
    task.state === "failed" && task.parentId !== null ? [task.parentId] : []));
  const listedTests = new Map<string, TaskLocation[]>();
  for (const task of record.tasks) {
    const { id: taskId, file, kind, name } = task;
    const location = { ...shard, file, kind, name, taskId };
    const synthetic = task.state === "failed" && task.errors.length === 0 && !failedParents.has(task.id);
    const key = taskKey(location);
    const entries = byTask.get(key) ?? [];
    recordTask(location, task, entries, findings, { synthetic, lastAttempt });
    if (lastAttempt && kind === "test" && entries.length > 0) {
      const group = listedTests.get(key) ?? [];
      group.push(location);
      listedTests.set(key, group);
    }
  }
  for (const tasks of listedTests.values()) {
    if (tasks.length > 1) findings.redItems.push({ reason: "duplicate-test-name", tasks });
  }
  for (const runError of record.runErrors) {
    const red = { ...runError, location: shard, outcome: "red", reason: "run-error" } as const;
    findings.errors.push(red);
    findings.redItems.push(red);
  }
}

/** judge every gathered record and describe each known failure's current status */
export function decidePortability(input: PortabilityInput): PortabilityResult {
  const { id, head, checkoutHead, latestAttempt, coverage, problems } = input;
  const findings: Findings = {
    errors: [], timeLimits: [], statuses: new Map(),
    redItems: problems.map(problem => ({ reason: "input-problem", problem })),
  };
  const byTask = indexEntries(input.knownFailures);
  for (const archivePlatform of ["Windows", "macOS"] as const) {
    for (const [shard, attempts] of input.records[archivePlatform]) {
      for (const [attempt, record] of attempts) {
        const lastAttempt = input.lastAttempts[archivePlatform].get(shard) === attempt;
        recordShard({ platform: platforms[archivePlatform], shard, attempt }, record, findings, byTask, lastAttempt);
      }
    }
  }
  const { errors, timeLimits, redItems, statuses } = findings;
  return { id, head, checkoutHead, latestAttempt, coverage, problems,
    verdict: redItems.length === 0 ? "green" : "red", errors, timeLimits, redItems,
    entries: input.knownFailures.map(entry => entryResult(entry, statuses)) };
}

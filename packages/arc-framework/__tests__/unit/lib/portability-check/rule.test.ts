import { describe, expect, it } from "vitest";
import { shardRecord } from "../../../helpers/portability-record-fixture.js";
import type { PortabilityInput } from "../../../../src/lib/portability-check/gather.js";
import { decidePortability } from "../../../../src/lib/portability-check/rule.js";
import { readKnownFailures, type KnownFailureEntry } from "../../../../src/lib/portability-known-failures.js";
import { parsePortabilityRecord, type PortabilityError,
  type PortabilityTask } from "../../../../src/lib/portability-record.js";

const file = "__tests__/unit/example.test.ts";
const listed = { platform: "windows", file, kind: "test", name: "known failure", cause: "posix-root" } as const;
const subject = { ...listed, name: "subject" };

function error(message: string, name = "Error", causes: PortabilityError["causes"] = []): PortabilityError {
  return { name, message, causes };
}

const knownError = error("Permission denied");
const ordinary = error("first ordinary failure");
const laterOrdinary = error("later ordinary failure");
const limit = error("Test timed out in 5000ms.\nIf this is a long-running test, pass a timeout value as the last argument or configure it globally with \"testTimeout\".");
const laterLimit = { ...limit, message: limit.message.replace("5000", "10000") };

function testTask(id: string, name: string, errors: readonly PortabilityError[] = [],
  overrides: Partial<PortabilityTask> = {}): PortabilityTask {
  return { id, parentId: "file", file, kind: "test", name, state: "failed", errors, ...overrides };
}

function fileTask(state: PortabilityTask["state"] = "failed", errors: readonly PortabilityError[] = []): PortabilityTask {
  return { id: "file", parentId: null, file, kind: "file", name: "", state, errors };
}

const knownTask = testTask("known", listed.name, [knownError]);

type ShardRecord = ReturnType<typeof shardRecord>;

function makeInput(tasks: readonly PortabilityTask[], entries: readonly KnownFailureEntry[] = [],
  mac = shardRecord("macOS")): PortabilityInput {
  const knownFailures = readKnownFailures(JSON.stringify({ entries: [
    ...entries.filter(entry => entry.platform === "macos"), listed, ...entries.filter(entry => entry.platform === "windows"),
  ] }));
  if (!knownFailures.ok) throw new Error(knownFailures.problems.join("\n"));
  const windows = shardRecord("Windows", 1, 1, { tasks: [fileTask(), knownTask, ...tasks] });
  for (const record of [windows, mac]) expect(parsePortabilityRecord(record)).toEqual(record);
  const coverage = { recorded: 1, counts: [1] };
  return {
    id: "101", head: "a".repeat(40), checkoutHead: "b".repeat(40), latestAttempt: 1,
    records: { Windows: new Map([[1, new Map([[1, windows]])]]), macOS: new Map([[1, new Map([[1, mac]])]]) },
    lastAttempts: { Windows: new Map([[1, 1]]), macOS: new Map([[1, 1]]) },
    coverage: { Windows: coverage, macOS: coverage }, problems: [], knownFailures: knownFailures.entries,
  };
}

function withWindowsAttempts(input: PortabilityInput, last: number,
  attempts: readonly (readonly [number, ShardRecord])[]): PortabilityInput {
  for (const [, record] of attempts) expect(parsePortabilityRecord(record)).toEqual(record);
  return { ...input, latestAttempt: last,
    records: { ...input.records, Windows: new Map([[1, new Map(attempts)]]) },
    lastAttempts: { ...input.lastAttempts, Windows: new Map([[1, last]]) } };
}

function taskLocation(task: PortabilityTask, attempt = 1, platform = "windows") {
  return { platform, shard: 1, attempt, file: task.file, kind: task.kind, name: task.name, taskId: task.id };
}

function taskOutcome(task: PortabilityTask, recorded: PortabilityError, outcome: "covered" | "time-limit" | "red",
  entry?: KnownFailureEntry, options: { attempt?: number; synthetic?: boolean; platform?: "windows" | "macos" } = {}) {
  return {
    task: taskLocation(task, options.attempt, options.platform),
    error: recorded, synthetic: options.synthetic ?? false, outcome,
    ...(entry === undefined ? {} : { entry }),
    ...(outcome === "red" ? { reason: "unlisted-error" } : {}),
  };
}

const knownOutcome = taskOutcome(knownTask, knownError, "covered", listed);
const knownStatus = { entry: listed, status: "matched" };

const errorRows = [false, true].flatMap(firstIsLimit => {
  const first = firstIsLimit ? limit : ordinary;
  return [undefined, laterOrdinary, laterLimit].flatMap(later => {
    const errors = later === undefined ? [first] : [first, later];
    const firstText = firstIsLimit ? "5000ms." : "first";
    const laterText = later === laterLimit ? "10000ms." : "later";
    const bothText = later === laterOrdinary && !firstIsLimit ? "ordinary" : " failure";
    const commonText = firstIsLimit || later === laterLimit ? " " : bothText;
    return [
      { label: "unlisted", entries: [], matching: [] },
      { label: "without text", entries: [subject], matching: errors },
      { label: "neither", entries: [{ ...subject, text: "First missing" }], matching: [] },
      { label: "first", entries: [{ ...subject, text: firstText }], matching: [first] },
      { label: "later", entries: [{ ...subject, text: laterText }], matching: later === undefined ? [] : [later] },
      { label: "both", entries: [{ ...subject, text: commonText }], matching: errors },
    ].map(row => ({ ...row, firstIsLimit, errors,
      laterKind: later === undefined ? "absent" : later === laterLimit ? "limit" : "ordinary" }));
  });
});

describe("decidePortability", () => {
  it.each(errorRows)("judges first limit=$firstIsLimit, later=$laterKind, entry=$label",
    ({ firstIsLimit, errors, entries, matching }) => {
      const task = testTask("subject", subject.name, errors);
      const [entry] = entries;
      const expected = errors.map(recorded => {
        if (firstIsLimit) return taskOutcome(task, recorded, "time-limit");
        return matching.includes(recorded) ? taskOutcome(task, recorded, "covered", entry)
          : taskOutcome(task, recorded, "red");
      });
      const red = expected.filter(item => item.outcome === "red");
      const result = decidePortability(makeInput([task], entries));
      expect(result.verdict).toBe(red.length > 0 ? "red" : "green");
      expect(result.errors).toEqual([knownOutcome, ...expected]);
      expect(result.redItems).toEqual(red);
      expect(result.entries).toEqual(entry === undefined ? [knownStatus]
        : [knownStatus, { entry, status: matching.length > 0 ? "matched" : "unmatched" }]);
    });

  it.each([false, true])("judges a failed test with no recorded error, listed without text=%s", covered => {
    const task = testTask("subject", subject.name);
    const result = decidePortability(makeInput([task], covered ? [subject] : []));
    const expected = taskOutcome(task, error("", ""), covered ? "covered" : "red",
      covered ? subject : undefined, { synthetic: true });
    expect(result.verdict).toBe(covered ? "green" : "red");
    expect(result.errors).toEqual([knownOutcome, expected]);
    expect(result.redItems).toEqual(covered ? [] : [expected]);
    expect(result.entries).toEqual(covered ? [knownStatus, { entry: subject, status: "matched" }] : [knownStatus]);
  });

  it("turns red for an empty afterAll failure even when all tests in its file passed", () => {
    const hookFile = { ...fileTask(), id: "hooks", file: "__tests__/unit/later-hooks.test.ts" };
    const passed = testTask("passed", "passes", [], { file: hookFile.file, parentId: hookFile.id, state: "passed" });
    const entry = { ...listed, file: hookFile.file, kind: "file", name: "", text: "cleanup" } as const;
    const result = decidePortability(makeInput([hookFile, passed], [entry]));
    const expected = taskOutcome(hookFile, error("", ""), "red", undefined, { synthetic: true });
    expect(result.verdict).toBe("red");
    expect(result.errors).toEqual([knownOutcome, expected]);
    expect(result.redItems).toEqual([expected]);
    expect(result.entries).toEqual([knownStatus, { entry, status: "unmatched" }]);
  });

  it.each([true, false])("uses parent ids for colliding names when the suite child fails=%s", childFails => {
    const suite = { ...testTask("suite", "a"), kind: "suite" } as const;
    const listedSuite = { ...testTask("listed-suite", "listed"), kind: "suite" } as const;
    const entry = { ...listed, name: "listed child" };
    const child = testTask("listed-child", entry.name, [ordinary], { parentId: listedSuite.id });
    const top = testTask("top", "a b", childFails ? [] : [limit],
      { state: childFails ? "passed" : "failed" });
    const nested = testTask("nested", top.name, childFails ? [limit] : [],
      { parentId: suite.id, state: childFails ? "failed" : "passed" });
    const result = decidePortability(makeInput([suite, top, nested, listedSuite, child], [entry]));
    const timeout = taskOutcome(childFails ? nested : top, limit, "time-limit");
    const hookError = taskOutcome(suite, error("", ""), "red", undefined, { synthetic: true });
    expect(result.verdict).toBe(childFails ? "green" : "red");
    expect(result.errors).toEqual([knownOutcome, ...(childFails ? [] : [hookError]), timeout,
      taskOutcome(child, ordinary, "covered", entry)]);
    expect(result.redItems).toEqual(childFails ? [] : [hookError]);
    expect(result.entries).toEqual([knownStatus, { entry, status: "matched" }]);
  });

  it("omits the status of a skipped test even when it passed before the covered setup failure", () => {
    const setupFile = { ...fileTask(), id: "setup-file", file: "__tests__/unit/setup.test.ts" };
    const setup = { ...testTask("setup", "setup", [ordinary]),
      kind: "suite", parentId: setupFile.id, file: setupFile.file } as const;
    const skipped = testTask("skipped", "setup subject", [],
      { state: "skipped", file: setup.file, parentId: setup.id });
    const setupEntry = { ...listed, file: setup.file, kind: setup.kind, name: setup.name, text: "ordinary" };
    const skippedEntry = { ...listed, file: skipped.file, name: skipped.name };
    const input = makeInput([setupFile, setup, skipped], [setupEntry, skippedEntry]);
    const earlier = shardRecord("Windows", 1, 1, {
      tasks: [{ ...setupFile, state: "passed" }, { ...setup, state: "passed", errors: [] }, { ...skipped, state: "passed" }],
    });
    const current = shardRecord("Windows", 1, 1, { tasks: [fileTask(), knownTask, setupFile, setup, skipped] });
    const result = decidePortability(withWindowsAttempts(input, 2, [[2, current], [1, earlier]]));
    expect(result.verdict).toBe("green");
    expect(result.errors).toEqual([taskOutcome(knownTask, knownError, "covered", listed, { attempt: 2 }),
      taskOutcome(setup, ordinary, "covered", setupEntry, { attempt: 2 })]);
    expect(result.redItems).toEqual([]);
    expect(result.entries).toEqual([knownStatus, { entry: setupEntry, status: "matched" }, { entry: skippedEntry }]);
  });

  it.each(["suite", "file"] as const)("turns red for an unlisted %s error", kind => {
    const task: PortabilityTask = kind === "suite"
      ? { ...testTask("suite", "broken setup", [ordinary]), kind }
      : { ...fileTask("failed", [ordinary]), id: "other-file", file: "__tests__/unit/import.test.ts" };
    const result = decidePortability(makeInput([task]));
    const expected = taskOutcome(task, ordinary, "red");
    expect(result.verdict).toBe("red");
    expect(result.errors).toEqual([knownOutcome, expected]);
    expect(result.redItems).toEqual([expected]);
    expect(result.entries).toEqual([knownStatus]);
  });

  it("names both collected tests sharing a listed name, including a skipped test, only in the last attempt", () => {
    const duplicate = testTask("duplicate", listed.name, [], { state: "skipped" });
    const input = makeInput([duplicate]);
    const result = decidePortability(input);
    expect(result.verdict).toBe("red");
    expect(result.errors).toEqual([knownOutcome]);
    expect(result.redItems).toEqual([{ reason: "duplicate-test-name", tasks: [knownOutcome.task, taskLocation(duplicate)] }]);
    expect(result.entries).toEqual([knownStatus]);

    const first = shardRecord("Windows", 1, 1, { tasks: [fileTask(), knownTask, duplicate] });
    const current = shardRecord("Windows", 1, 1, { tasks: [fileTask(), knownTask] });
    const rerun = decidePortability(withWindowsAttempts(input, 2, [[1, first], [2, current]]));
    expect(rerun.verdict).toBe("green");
    expect(rerun.errors).toEqual([knownOutcome, taskOutcome(knownTask, knownError, "covered", listed, { attempt: 2 })]);
    expect(rerun.redItems).toEqual([]);
    expect(rerun.entries).toEqual([knownStatus]);
  });

  it.each([
    { source: "unhandled", error: error("unhandled fixture rejection", "TypeError") },
    { source: "completion", error: error("No test cases completed; check name filters and skipped or pending selections.", "string") },
    { source: "launch-floor", error: error("Unit launch allowlist idle: /work/example.test.ts (unit); remove its exception.", "string") },
    { source: "close", error: error("logged close failure", "TypeError", [{ name: "string", message: "close detail" }]) },
    { source: "thrown", error: error("Unable to confirm release of lock /work/.arc-build.lock; repair filesystem access and rerun the operation.") },
  ] as const)("turns red for a run error from $source", runError => {
    const state = runError.source === "completion" ? "skipped" : "passed";
    const mac = shardRecord("macOS", 1, 1, { runErrors: [runError],
      tasks: [fileTask(state), testTask("test", "runs a case", [], { state })] });
    const result = decidePortability(makeInput([], [], mac));
    const expected = { ...runError, location: { platform: "macos", attempt: 1, shard: 1 },
      outcome: "red", reason: "run-error" };
    expect(result.verdict).toBe("red");
    expect(result.errors).toEqual([knownOutcome, expected]);
    expect(result.redItems).toEqual([expected]);
    expect(result.entries).toEqual([knownStatus]);
  });

  it.each([
    { label: "missing last-attempt record", last: [[1, 2]], records: [[1, 1, 1]], counts: [],
      problems: ["macOS shard 1, attempt 2: no shard archive", "macOS: no shard records"] },
    { label: "unreadable record", last: [[1, 1]], records: [], counts: [],
      problems: ["full-portability-report-macOS-1-1: invalid JSON", "macOS: no shard records"] },
    { label: "missing shard", last: [[1, 1]], records: [[1, 1, 2]], counts: [2],
      problems: ["macOS shard 2: missing"] },
    { label: "disagreeing shard counts", last: [[1, 1], [2, 1]], records: [[1, 1, 2], [2, 1, 3]], counts: [2, 3],
      problems: ["macOS: shard counts disagree (2, 3)", "macOS shard 3: missing"] },
  ] as const)("turns red for input with $label", ({ last, records, counts, problems }) => {
    const input = makeInput([]);
    const mac = new Map(records.map(([index, attempt, count]) => {
      const record = shardRecord("macOS", index, count);
      expect(parsePortabilityRecord(record)).toEqual(record);
      return [index, new Map([[attempt, record]])] as const;
    }));
    const result = decidePortability({ ...input, problems, records: { ...input.records, macOS: mac },
      latestAttempt: Math.max(...last.map(([, attempt]) => attempt)),
      lastAttempts: { ...input.lastAttempts, macOS: new Map<number, number>(last) },
      coverage: { ...input.coverage, macOS: { counts, recorded: counts.length } } });
    expect(result.verdict).toBe("red");
    expect(result.errors).toEqual([knownOutcome]);
    expect(result.problems).toEqual(problems);
    expect(result.redItems).toEqual(problems.map(problem => ({ reason: "input-problem", problem })));
    expect(result.entries).toEqual([knownStatus]);
  });

  it("turns red for an unlisted failure in an earlier attempt even after that test passed", () => {
    const failure = testTask("subject", subject.name, [ordinary]);
    const formerEntry = { ...listed, name: "vanished" };
    const vanished = testTask("vanished", formerEntry.name, [ordinary]);
    const first = shardRecord("Windows", 1, 1, { tasks: [fileTask(), failure, vanished] });
    const current = shardRecord("Windows", 1, 1, {
      tasks: [fileTask(), knownTask, { ...failure, state: "passed", errors: [] }],
    });
    const input = withWindowsAttempts(makeInput([], [formerEntry]), 2, [[1, first], [2, current]]);
    const result = decidePortability(input);
    const expected = taskOutcome(failure, ordinary, "red");
    expect(result.verdict).toBe("red");
    expect(result.errors).toEqual([expected, taskOutcome(vanished, ordinary, "covered", formerEntry),
      taskOutcome(knownTask, knownError, "covered", listed, { attempt: 2 })]);
    expect(result.redItems).toEqual([expected]);
    expect(result.entries).toEqual([knownStatus, { entry: formerEntry, status: "gone" }]);
  });

  it.each([
    { label: "deep in the cause chain", first: error("could not run the fixture", "Error", [
      { name: "Error", message: "child command failed" },
      { name: "TestTimeLimitError", message: "runCli timed out after 5000ms" },
    ]) },
    { label: "wrapped by .resolves", first: error('promise rejected "TestTimeLimitError: runCli timed out after 5000ms" instead of resolving',
      "AssertionError", [{ name: "TestTimeLimitError", message: "runCli timed out after 5000ms" }]) },
  ])("stays green when the first error is a time limit $label", ({ first }) => {
    const task = testTask("subject", subject.name, [first, laterOrdinary]);
    const entry = { ...subject, text: "later ordinary failure" };
    const result = decidePortability(makeInput([task], [entry]));
    expect(result.verdict).toBe("green");
    expect(result.errors).toEqual([knownOutcome, taskOutcome(task, first, "time-limit"),
      taskOutcome(task, laterOrdinary, "time-limit")]);
    expect(result.timeLimits).toEqual([{ task: taskLocation(task), firstError: first, laterErrors: [laterOrdinary] }]);
    expect(result.redItems).toEqual([]);
    expect(result.entries).toEqual([knownStatus, { entry, status: "matched" }]);
  });

  it.each([
    { label: "separate errors", texts: ["first", "later"], errors: [ordinary, laterOrdinary], owners: [0, 1] },
    { label: "one shared error", texts: ["first", "ordinary"], errors: [ordinary], owners: [0] },
    { label: "case-sensitive text in a nested cause", texts: ["Original", "original", "rejection"],
      errors: [error("wrapped error", "Error", [
        { name: "Error", message: "child command failed" }, { name: "Error", message: "the original rejection" },
      ])], owners: [1] },
  ])("matches several entries against $label", ({ texts, errors, owners }) => {
    const entries = texts.map(text => ({ ...subject, text }));
    const task = testTask("subject", subject.name, errors);
    const result = decidePortability(makeInput([task], entries));
    expect(result.verdict).toBe("green");
    expect(result.errors).toEqual([knownOutcome, ...errors.map((recorded, index) =>
      taskOutcome(task, recorded, "covered", entries[owners[index] ?? -1]))]);
    expect(result.redItems).toEqual([]);
    expect(result.entries).toEqual([knownStatus, ...entries.map(entry => ({
      entry, status: entry.text === "Original" ? "unmatched" : "matched",
    }))]);
  });

  it.each([
    { kind: "test", platform: "windows", first: error("runCli timed out after 5000ms", "TestTimeLimitError"),
      later: [] },
    { kind: "suite", platform: "windows",
      first: error('Hook timed out in 10000ms.\nIf this is a long-running hook, pass a timeout value as the last argument or configure it globally with "hookTimeout".'),
      later: [laterOrdinary] },
    { kind: "file", platform: "macos",
      first: error('The setup phase of "aroundAll" hook timed out after 10000ms.', "AroundHookSetupError"),
      later: [] },
  ] as const)("reports the $platform $kind time-limit case and every later error", ({ kind, platform, first, later }) => {
    const errors = [first, ...later];
    const hookFile = { ...fileTask(), id: "time-file", file: "__tests__/unit/time-limit.test.ts" };
    const task: PortabilityTask = kind === "file" ? { ...hookFile, errors }
      : { ...testTask("timed", "timed setup", errors), kind, file: hookFile.file, parentId: hookFile.id };
    const entry: KnownFailureEntry = { ...listed, platform, kind, file: task.file, name: task.name, text: first.message };
    const blocked = testTask("blocked", `${task.name} blocked`.trim(), [],
      { file: task.file, parentId: task.id, state: "skipped" });
    const input = platform === "macos" ? makeInput([], [entry], shardRecord("macOS", 1, 1, { tasks: [task, blocked] }))
      : makeInput(kind === "suite" ? [hookFile, task, blocked] : [hookFile, task], [entry]);
    const result = decidePortability(input);
    const matched = { entry, status: "matched" };
    expect(result.verdict).toBe("green");
    expect(result.errors).toEqual([knownOutcome, ...errors.map(recorded => taskOutcome(task, recorded, "time-limit", undefined,
      { platform }))]);
    expect(result.timeLimits).toEqual([{ task: taskLocation(task, 1, platform), firstError: first, laterErrors: later }]);
    expect(result.redItems).toEqual([]);
    expect(result.entries).toEqual(platform === "macos" ? [matched, knownStatus] : [knownStatus, matched]);
  });

  it.each(["passed", "unmatched", "gone"] as const)("reports %s without turning the run red", status => {
    const entry = { ...subject, text: "known assertion" };
    const task = status === "passed" ? testTask("subject", entry.name, [], { state: "passed" })
      : testTask("subject", entry.name, [limit]);
    const result = decidePortability(makeInput(status === "gone" ? [] : [task], [entry]));
    expect(result.verdict).toBe("green");
    expect(result.errors).toEqual(status === "unmatched" ? [knownOutcome, taskOutcome(task, limit, "time-limit")]
      : [knownOutcome]);
    expect(result.redItems).toEqual([]);
    expect(result.entries).toEqual([knownStatus, { entry, status }]);
  });
});

import { describe, expect, it } from "vitest";
import { shardRecord } from "../../../helpers/portability-record-fixture.js";
import type { PortabilityInput } from "../../../../src/lib/portability-check/gather.js";
import { decidePortability } from "../../../../src/lib/portability-check/rule.js";
import { formatSummary } from "../../../../src/lib/portability-check/summary.js";
import { readKnownFailures, type KnownFailureEntry } from "../../../../src/lib/portability-known-failures.js";
import { parsePortabilityRecord, type PortabilityError, type PortabilityTask,
  type PortabilityRunError } from "../../../../src/lib/portability-record.js";

const file = "__tests__/unit/example.test.ts";
const known = { platform: "windows", file, kind: "test", name: "opens the repository", cause: "per-file",
  text: "Permission denied" } as const;

function error(message: string): PortabilityError {
  return { name: "Error", message, causes: [] };
}

const limit = error('Test timed out in 5000ms.\nIf this is a long-running test, pass a timeout value as the last argument or configure it globally with "testTimeout".');

function testTask(id: string, name: string, errors: readonly PortabilityError[] = [],
  overrides: Partial<PortabilityTask> = {}): PortabilityTask {
  return { id, parentId: "file", file, kind: "test", name, state: "failed", errors, ...overrides };
}

function fileTask(errors: readonly PortabilityError[] = [], overrides: Partial<PortabilityTask> = {}): PortabilityTask {
  return { id: "file", parentId: null, file, kind: "file", name: "", state: "failed", errors, ...overrides };
}

interface Evidence {
  readonly windows?: readonly PortabilityTask[];
  readonly macos?: readonly PortabilityTask[];
  readonly entries?: readonly KnownFailureEntry[];
  readonly runErrors?: readonly PortabilityRunError[];
  readonly problems?: readonly string[];
}

function summary({ windows = [], macos = [], entries = [], runErrors = [], problems = [] }: Evidence = {}): string {
  const win = shardRecord("Windows", 1, 1, { tasks: windows, runErrors });
  const mac = shardRecord("macOS", 1, 1, { tasks: macos });
  for (const record of [win, mac]) expect(parsePortabilityRecord(record)).toEqual(record);
  const list = readKnownFailures(JSON.stringify({ entries }));
  if (!list.ok) throw new Error(list.problems.join("\n"));
  const coverage = { recorded: 1, counts: [1] };
  const input: PortabilityInput = {
    id: "101", head: "a".repeat(40), checkoutHead: "b".repeat(40), latestAttempt: 1,
    records: { Windows: new Map([[1, new Map([[1, win]])]]), macOS: new Map([[1, new Map([[1, mac]])]]) },
    lastAttempts: { Windows: new Map([[1, 1]]), macOS: new Map([[1, 1]]) },
    coverage: { Windows: coverage, macOS: coverage }, problems, knownFailures: list.entries,
  };
  return formatSummary(decidePortability(input));
}

describe("portability summary", () => {
  it.each([false, true])("counts recorded errors, time-limit cases and entry statuses (red=%s)", red => {
    const output = summary({
      windows: [fileTask(), testTask("known", known.name, [error("Permission denied")]),
        testTask("limit", "opens a worktree", [limit, error("Worktree cleanup failed")]),
        ...(red ? [testTask("new", "reads a branch", [error("Branch is missing")])] : [])],
      entries: [known],
    });
    expect(output.split("\n")).toContain(`# Run 101 at ${"a".repeat(40)} — ${red ? "red" : "green"}`
      + " · excused 1 failed case (per-file 1, captures 0) · time limits 1 (previous scheduled nightly not read)");
    expect(output).toContain(
      `- Recorded errors: ${red ? 4 : 3} (1 covered by an entry, 2 in time-limit cases, ${red ? 1 : 0} red)\n` +
      "- Time-limit cases: 1\n- Entries: 1 (1 matched, 0 passed, 0 unmatched, 0 gone, 0 no status)",
    );
  });

  it("counts each fully covered failed case once under its first error's cause", () => {
    const capture = { ...known, name: "reads a capture", cause: "1a2b3c4d", text: "Capture failed" } as const;
    const partial = { ...known, name: "reads partly", text: "Known part" } as const;
    const synthetic = { ...known, name: "fails silently" } as const;
    const output = summary({
      windows: [fileTask(), testTask("known", known.name, [error("Permission denied"), error("Permission denied again")]),
        testTask("capture", capture.name, [error("Capture failed")]),
        testTask("partial", partial.name, [error("Known part"), error("Unknown part")]),
        testTask("silent", synthetic.name),
        testTask("limit", "opens a worktree", [limit])],
      entries: [synthetic, known, capture, partial],
    });
    expect(output.split("\n")[0]).toBe(`# Run 101 at ${"a".repeat(40)} — red · excused 2 failed cases`
      + " (per-file 1, captures 1) · time limits 1 (previous scheduled nightly not read)");
  });

  it("names every time-limit case, including two suites with the same hook error", () => {
    const hookLimit = error('Hook timed out in 10000ms.\nIf this is a long-running hook, pass a timeout value as the last argument or configure it globally with "hookTimeout".');
    const output = summary({
      windows: [fileTask(), testTask("reads", "reads the record", [limit]),
        testTask("local", "local config", [hookLimit], { kind: "suite" }),
        testTask("remote", "remote config", [hookLimit, error("Cleanup failed")], { kind: "suite" }),
        testTask("local-reads", "local config reads", [], { parentId: "local", state: "skipped" }),
        testTask("remote-reads", "remote config reads", [], { parentId: "remote", state: "skipped" })],
      macos: [fileTask([hookLimit]), testTask("blocked", "reads a record", [], { state: "skipped" })],
    });
    expect(output.split("\n")).toEqual(expect.arrayContaining([
      "## Time-limit cases",
      `- windows · ${file} · test "reads the record" (shard 1, attempt 1, task reads) — Test timed out in 5000ms.`,
      `- windows · ${file} · suite "local config" (shard 1, attempt 1, task local) — Hook timed out in 10000ms.`,
      `- windows · ${file} · suite "remote config" (shard 1, attempt 1, task remote) — Hook timed out in 10000ms.`,
      `- macos · ${file} · file (shard 1, attempt 1, task file) — Hook timed out in 10000ms.`,
    ]));
  });

  it("gives a valid entry line for each listable red error", () => {
    const existing = { ...known, text: "Permission denied" };
    const output = summary({
      windows: [
        fileTask([error("Cannot remove fixture 23\nSome cleanup details")]),
        testTask("hooks", "worktree hooks", [error("Cannot write metadata\r\nMore details")], { kind: "suite" }),
        testTask("known", known.name, [error("Repository is locked")]),
        testTask("new", 'reads a "record"', [error("Record is missing")]),
      ],
      entries: [existing],
    });
    const entries = output.split("\n").filter(line => line.startsWith("      {")).map(line => line.trim());
    expect(entries).toEqual([
      `{"platform":"windows","file":"${file}","kind":"file","name":"","cause":"per-file","text":"Cannot remove fixture 23"}`,
      `{"platform":"windows","file":"${file}","kind":"suite","name":"worktree hooks","cause":"per-file","text":"Cannot write metadata"}`,
      `{"platform":"windows","file":"${file}","kind":"test","name":"opens the repository","cause":"per-file","text":"Repository is locked"}`,
      `{"platform":"windows","file":"${file}","kind":"test","name":"reads a \\"record\\"","cause":"per-file","text":"Record is missing"}`,
    ]);
    expect(readKnownFailures(`{"entries":[${[
      ...entries.slice(0, 2), JSON.stringify(existing), ...entries.slice(2),
    ].join(",")}]}`)).toMatchObject({ ok: true });
    expect(output).toContain("Add to portability-known-failures.json");
    expect(output).toContain('editing "text" to a part that stays the same from run to run and names what failed');
    expect(output).toContain("Some cleanup details");
    expect(output).toContain("More details");
  });

  it("takes text from the first non-blank line, or a cause's when the message has none, and shows each cause", () => {
    const blank: PortabilityError = { name: "Error", message: "\n  \n", causes: [
      { name: "Error", message: "" }, { name: "TypeError", message: "\nspawn git ENOENT\nmore" }] };
    const output = summary({ windows: [fileTask(),
      testTask("outer", "reads the outer line", [error("\n  Branch is missing  \nDetails")]),
      testTask("inner", "reads a cause", [blank])] });
    const entries = output.split("\n").filter(line => line.startsWith("      {")).map(line => JSON.parse(line) as object);
    expect(entries).toEqual([
      expect.objectContaining({ name: "reads the outer line", text: "Branch is missing" }),
      expect.objectContaining({ name: "reads a cause", text: "spawn git ENOENT" }),
    ]);
    expect(output).toContain("  Caused by: spawn git ENOENT");
  });

  it("names what to fix for red items that cannot be listed", () => {
    const problem = "full-portability-report-Windows-2-1: invalid record";
    const output = summary({
      windows: [fileTask(), testTask("first", known.name, [], { state: "passed" }),
        testTask("second", known.name, [], { state: "passed" }),
        testTask("empty-hook", "worktree hooks", [], { kind: "suite" }),
        testTask("hook-body", "worktree hooks reads", [], { parentId: "empty-hook", state: "passed" })],
      macos: [fileTask(), testTask("file-body", "reads", [], { state: "passed" })],
      entries: [known],
      runErrors: [{ source: "unhandled", error: error("Worker connection closed") }],
      problems: [problem],
    });
    expect(output.split("\n")).toEqual(expect.arrayContaining([
      "## Red items",
      `- Fix input evidence: ${problem}`,
      '- Rename one of the tasks sharing this listed test name:',
      `  - windows · ${file} · test "opens the repository" (shard 1, attempt 1, task first)`,
      `  - windows · ${file} · test "opens the repository" (shard 1, attempt 1, task second)`,
      `- windows · ${file} · suite "worktree hooks" (shard 1, attempt 1, task empty-hook) — Failed without a recorded error.`,
      `- macos · ${file} · file (shard 1, attempt 1, task file) — Failed without a recorded error.`,
      "  Fix the task failure. An error with no message line cannot be listed.",
      "- windows (shard 1, attempt 1) · run error (unhandled) — Worker connection closed",
      "  Fix the run error at its source.",
      "- Failed tasks without a recorded error, each red: 2",
    ]));
    expect(output).not.toContain("Add to portability-known-failures.json");
  });

  it("lists passed, unmatched and gone entries, counting the other statuses", () => {
    const output = summary({
      entries: [{ ...known, name: "gone case" }, known, { ...known, name: "passed case" },
        { ...known, name: "skipped case" }, { ...known, name: "timed case", text: "Read failed" }],
      windows: [fileTask(), testTask("known", known.name, [error("Permission denied")]),
        testTask("passed", "passed case", [], { state: "passed" }),
        testTask("skipped", "skipped case", [], { state: "skipped" }),
        testTask("timed", "timed case", [limit])],
    });
    expect(output).toContain("- Entries: 5 (1 matched, 1 passed, 1 unmatched, 1 gone, 1 no status)");
    expect(output.split("## Entry statuses\n\n")[1]).toBe([
      `- Passed · windows · ${file} · test "passed case" · text "Permission denied"`,
      `- Unmatched · windows · ${file} · test "timed case" · text "Read failed"`,
      `- Gone · windows · ${file} · test "gone case" · text "Permission denied"`,
    ].join("\n"));
  });

  it("groups every later error by its whole message with paths and numbers masked", () => {
    const output = summary({
      windows: [fileTask(), testTask("copy", "reuses a prepared copy", [limit,
        error(String.raw`EPERM: operation not permitted, rmdir 'C:\Users\RUNNER~1\AppData\Local\Temp\arc-prepared-copy-Ab12Cd\repo'`),
        error(String.raw`EPERM: operation not permitted, rmdir 'C:\Users\RUNNER~1\AppData\Local\Temp\arc-prepared-copy-Cs3dE4\repo'`),
        error("ENOENT: could not open file:///C:/Users/RUNNER~1/AppData/Local/Temp/arc-test-x9Yz/work/state23.json (attempt 3)"),
        error(String.raw`ENOENT: could not rename '../fixtures/record22.json' -> results\latest\record22.json (attempt 3)`),
        error("expected 1 to be +0 // Object.is equality"),
      ]), testTask("new", "reads a branch", [error("Branch is missing")])],
      macos: [fileTask(), testTask("worktree", "closes a worktree", [limit,
        error("EPERM: operation not permitted, rmdir '/tmp/arc-prepared-copy-M3N9Tx/repo'\nCleanup was retried"),
        error("ENOENT: could not open /tmp/arc-test-p0Q7/work/state98.json (attempt 12)"),
        error("ENOENT: could not rename '../fixtures/record88.json' -> results/latest/record88.json (attempt 12)"),
      ])],
    });
    const later = output.split("## Errors recorded after a time limit\n\n")[1];
    expect(later).toBe([
      "- 2 errors", "", "      EPERM: operation not permitted, rmdir '<path:arc-prepared-copy->'", "",
      `  - windows · ${file} · test "reuses a prepared copy" (shard 1, attempt 1, task copy) — 2 errors`,
      "- 2 errors", "", "      ENOENT: could not open <path:arc-test-> (attempt <n>)", "",
      `  - windows · ${file} · test "reuses a prepared copy" (shard 1, attempt 1, task copy)`,
      `  - macos · ${file} · test "closes a worktree" (shard 1, attempt 1, task worktree)`,
      "- 2 errors", "", "      ENOENT: could not rename '<path>' -> <path> (attempt <n>)", "",
      `  - windows · ${file} · test "reuses a prepared copy" (shard 1, attempt 1, task copy)`,
      `  - macos · ${file} · test "closes a worktree" (shard 1, attempt 1, task worktree)`,
      "- 1 error", "", "      expected <n> to be +<n> // Object.is equality", "",
      `  - windows · ${file} · test "reuses a prepared copy" (shard 1, attempt 1, task copy)`,
      "- 1 error", "", "      EPERM: operation not permitted, rmdir '<path:arc-prepared-copy->'", "      Cleanup was retried", "",
      `  - macos · ${file} · test "closes a worktree" (shard 1, attempt 1, task worktree)`,
    ].join("\n"));
  });

  it("masks a quoted path whole whatever follows its first separator", () => {
    const output = summary({
      windows: [fileTask(), testTask("copy", "reuses a prepared copy", [limit,
        error(String.raw`EPERM: operation not permitted, rmdir 'C:\Users\RUNNER~1\AppData\Local\Temp\arc-prepared-copy-Ab12Cd\repo'`),
        error(String.raw`EPERM: operation not permitted, rmdir '\\?\C:\Users\RUNNER~1\AppData\Local\Temp\arc-prepared-copy-Cs3dE4\repo'`),
        error("ENOENT: no such file or directory, open '/[repo]/.arc/active/state.json'"),
      ])],
    });
    const later = output.split("## Errors recorded after a time limit\n\n")[1];
    expect(later).toBe([
      "- 2 errors", "", "      EPERM: operation not permitted, rmdir '<path:arc-prepared-copy->'", "",
      `  - windows · ${file} · test "reuses a prepared copy" (shard 1, attempt 1, task copy) — 2 errors`,
      "- 1 error", "", "      ENOENT: no such file or directory, open '<path>'", "",
      `  - windows · ${file} · test "reuses a prepared copy" (shard 1, attempt 1, task copy)`,
    ].join("\n"));
  });
});

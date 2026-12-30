/** A new-head check's result names its elapsed time, what it did on its tree, and the tree a landing report joins by. */
import { describe, expect, it } from "vitest";
import { newHeadElapsed } from "../../../../src/handlers/check/new-head-measure.js";
import type { DeclaredCheckResult, RunDeclaredChecksResult } from "../../../../src/handlers/check/run.js";

const base = "a".repeat(40);
const tree = "b".repeat(40);
type Result = Extract<RunDeclaredChecksResult, { kind: "result" }>["result"];
const row = (id: string, outcome: DeclaredCheckResult["outcome"], extra: Partial<DeclaredCheckResult> = {}): DeclaredCheckResult =>
  ({ id, kind: "enforcement", outcome, ...extra });
const completed = (checks: DeclaredCheckResult[]): Result => ({ status: "completed", checks, base, tree });

describe("the elapsed time of a new-head check", () => {
  it("carries its producer, event, units and an identity drawn from what it checked", () => {
    const measure = newHeadElapsed({ elapsedMs: 1234.6, dryRun: false, result: completed([row("lint", "passed")]) });
    expect(measure).toMatchObject({
      measure: "new-head-check-elapsed", producer: "arc check new-head", event: "invocation entry to result",
      units: "milliseconds", status: "observed", from: base, tree, outcome: "ran", counted: true,
    });
    expect(measure?.status === "observed" && Number.isInteger(measure.value)).toBe(true);
    expect(measure?.identity).toMatch(/^sha256:[0-9a-f]{64}$/u);
  });

  it("keeps one identity for a rerun on the same tree, whatever its time or outcome", () => {
    const first = newHeadElapsed({ elapsedMs: 9000, dryRun: false, result: completed([row("lint", "passed")]) });
    const replay = newHeadElapsed({ elapsedMs: 40, dryRun: false, result: completed([row("lint", "reused")]) });
    const other = newHeadElapsed({ elapsedMs: 40, dryRun: false, result: { ...completed([row("lint", "passed")]), tree: "c".repeat(40) } });
    expect(replay?.identity).toBe(first?.identity);
    expect(other?.identity).not.toBe(first?.identity);
  });

  it.each([
    { name: "every check ran", checks: [row("lint", "passed"), row("test", "passed")], outcome: "ran", counted: true },
    { name: "some checks reused a pass", checks: [row("lint", "reused"), row("test", "passed")], outcome: "partly reused", counted: true },
    { name: "every check reused a pass", checks: [row("lint", "reused"), row("test", "reused")], outcome: "reused", counted: false },
    { name: "a check failed", checks: [row("lint", "failed"), row("test", "passed")], outcome: "failed", counted: true },
    { name: "a check found nothing to examine", checks: [row("lint", "no evidence")], outcome: "failed", counted: true },
    { name: "a check could not run", checks: [row("lint", "couldn't run")], outcome: "couldn't run", counted: false },
    { name: "no check was selected", checks: [row("lint", "not selected", { reason: "inputs unchanged" })], outcome: "none selected", counted: false },
  ] as const)("states its treatment when $name", ({ checks, outcome, counted }) => {
    expect(newHeadElapsed({ elapsedMs: 10, dryRun: false, result: completed([...checks]) })).toMatchObject({ outcome, counted });
  });

  it("states its treatment when no check is declared", () => {
    const measure = newHeadElapsed({ elapsedMs: 10, dryRun: false, result: { status: "none declared", checks: [], base, tree } });
    expect(measure).toMatchObject({ outcome: "none declared", counted: false, hostRun: { match: "skipped" } });
  });

  it("carries no measure for a dry run, which runs no check", () => {
    expect(newHeadElapsed({ elapsedMs: 10, dryRun: true, result: completed([row("lint", "would run")]) })).toBeUndefined();
  });

  it("reports the elapsed time unavailable where the request resolved no tree or base", () => {
    const { base: omitted, ...rest } = completed([row("lint", "passed")]);
    void omitted;
    expect(newHeadElapsed({ elapsedMs: 10, dryRun: false, result: rest })).toMatchObject({
      status: "unavailable", reason: expect.stringContaining("base"),
    });
  });

  it("never matches a host run without evidence of the tree it exercised", () => {
    expect(newHeadElapsed({ elapsedMs: 10, dryRun: false, result: completed([row("lint", "passed")]) }))
      .toMatchObject({ hostRun: { match: "unknown" } });
    expect(newHeadElapsed({ elapsedMs: 10, dryRun: false, result: completed([row("lint", "reused")]) }))
      .toMatchObject({ hostRun: { match: "skipped" } });
  });
});

describe("the host run this result does not read", () => {
  it("states no match, and names the join by tree a landing report makes with the checkpoint's host runs", () => {
    expect(newHeadElapsed({ elapsedMs: 10, dryRun: false, result: completed([row("lint", "passed")]) }))
      .toMatchObject({ tree, hostRun: { match: "unknown", reason: expect.stringContaining("joins") } });
  });

  it("leaves a check that read worktree inputs other than its tree out of that join", () => {
    const result = completed([row("lint", "passed", { divergent: ["src/a.ts"] })]);
    expect(newHeadElapsed({ elapsedMs: 10, dryRun: false, result }))
      .toMatchObject({ hostRun: { match: "unknown", reason: expect.stringContaining("no host run joins") } });
  });
});

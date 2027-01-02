/** the one next step of a granted run for each answer that is short of ready, by the answer's own type */
import { describe, expect, it } from "vitest";
import type { HostHoldFinding } from "../../../../src/scripts/review-gate/host-hold-finding.js";
import type { ReviewClosure } from "../../../../src/scripts/review-gate/review-closure-schema.js";
import { stepForBaseMerge, stepForClosure, stepForComparison, stepForErrandMerge, stepForMergeAct, stepForResolution, stepForWait, type MergeNotReady, type RunStep }
  from "../../../../src/scripts/integration/run-step.js";

const HEAD = "a".repeat(40), SHORT = "a".repeat(12);
const check = (name: string, state: "failed" | "pending" = "failed") => ({ name, state }) as const;
const FAILED: HostHoldFinding = { kind: "check-failed", check: check("CI") }, REVIEW: HostHoldFinding = { kind: "review-required" };
const CHANGES: HostHoldFinding = { kind: "changes-requested", blockingReviews: [] }, THREADS: HostHoldFinding = { kind: "threads-open", urls: [null], count: 1 };
type Name = RunStep["step"];

describe("a merge that is not ready to be asked for", () => {
  it.each<[reason: MergeNotReady["reason"], nextAction: MergeNotReady["nextAction"], findings: readonly HostHoldFinding[] | undefined, step: Name]>([
    ["base-reconcile-required", "reconcile-base", undefined, "go-on"],
    ["regenerable-reconcile-required", "reconcile-regenerable", undefined, "go-on"],
    ["substantive-conflict", "stop", undefined, "go-on"],
    ["checks-pending", "await", [], "go-on"],
    ["host-rules-unmet", "await", [], "go-on"],
    ["checks-failed", "stop", [FAILED], "correct"],
    ["host-rules-unmet", "stop", [FAILED, REVIEW], "correct"],
    ["pull-request-draft", "stop", [FAILED], "correct"],
    ["drift-observation-failed", "retry", undefined, "halt"],
    ["host-pending", "retry", [], "halt"],
    ["host-rules-unmet", "stop", [REVIEW], "break-out"],
    ["host-rules-unmet", "stop", [], "break-out"],
    ["pull-request-draft", "stop", [], "break-out"],
    ["host-state-unrecognized", "stop", [], "break-out"],
    ["rebase-unavailable", "stop", [], "break-out"],
    ["host-refused", "stop", undefined, "break-out"],
    ["base-unrelated", "stop", undefined, "break-out"],
    ["unsafe-reconcile", "retry", undefined, "break-out"],
  ])("where its reason is %s, next %s, found %j: %s → %s", (reason, nextAction, findings, step) => {
    const taken = stepForMergeAct({ reason, nextAction, detail: "The host said so.", findings });
    expect(taken.step).toBe(step);
    if (taken.step === "halt") expect(taken.text).toContain("The host said so.");
    if (taken.step === "break-out") expect(taken.found).toContain("The host said so.");
  });
  it("recommends what clears each thing that holds it, all of them in one sentence", () => {
    expect(stepForMergeAct({ reason: "host-rules-unmet", nextAction: "stop", detail: "Held.", findings: [REVIEW, CHANGES, THREADS] })).toMatchObject({ recommendation:
      "Get the approving review that the branch asks for, and settle the review that asks for changes, and resolve the open review threads. Then have the run ask for the merge again." });
    expect(stepForMergeAct({ reason: "host-rules-unmet", nextAction: "stop", detail: "Held.", findings: [] }))
      .toMatchObject({ recommendation: "Clear what its rules still ask for. Then have the run ask for the merge again." });
  });
});

describe("a comparison that could not run", () => {
  type Reason = Extract<NonNullable<ReviewClosure["comparison"]>, { kind: "could-not-run" }>["reason"];
  const refused = (reason: Reason) => ({ kind: "could-not-run", reason, detail: "Git said no.", recovery: { kind: "repair", remedy: "Do this, then retry." } }) as const;
  it.each<[Reason, Name]>([["git-failure", "once"], ["incomplete-history", "once"], ["unverified-endpoints", "once"], ["starting-point-lost", "once"],
    ["ambiguous-merge-base", "merge-by-hand"], ["base-unrelated", "break-out"], ["merge-tree-write-tree-unsupported", "break-out"]])("because of %s takes the step %s", (reason, step) => {
    expect(stepForComparison(refused(reason), HEAD).step).toBe(step);
  });
  it("is told apart by its head and its reason, and keeps what to do about it", () => {
    const at = (reason: Reason, head = HEAD) => { const taken = stepForComparison(refused(reason), head); return taken.step === "once" ? taken.text : ""; };
    expect(at("git-failure")).toBe(`What was reviewed at ${SHORT} could not be compared with what would land (git-failure). Git said no. Next: Do this, then retry.`);
    expect(new Set([at("git-failure"), at("incomplete-history"), at("git-failure", "b".repeat(40))]).size).toBe(3);
  });
  it("stops for a conflict with the base, which only a merge by hand settles", () => {
    expect(stepForComparison({ kind: "reconcile-first", detail: "They conflict in a.ts.", remedy: "Run git merge." }, HEAD)).toMatchObject({ step: "break-out", found: expect.stringContaining("They conflict in a.ts.") });
  });
  it("decides the step only where the first thing review owes is that comparison", () => {
    const comparison = { kind: "reconcile-first", detail: "They conflict in a.ts.", remedy: "Run git merge." } as const, { detail, recovery: { remedy } } = refused("git-failure");
    const owing = (own: string, compared: ReviewClosure["comparison"]): ReviewClosure => ({ retired: [], comparison: compared, blockers: [{ kind: "code-read-owed", headSha: HEAD, remedy: own }] });
    expect(stepForClosure(owing("Run git merge.", comparison), HEAD).step).toBe("break-out");
    expect(stepForClosure(owing(`${detail} ${remedy}`, refused("git-failure")), HEAD).step).toBe("once");
    for (const compared of [comparison, refused("git-failure"), { kind: "carries" } as const, undefined]) expect(stepForClosure(owing("Read it.", compared), HEAD).step).toBe("go-on");
    expect(stepForClosure({ retired: [], blockers: [], comparison }, HEAD).step).toBe("go-on");
  });
});

describe("an approved merge that did not land", () => {
  type Result = Parameters<typeof stepForErrandMerge>[0];
  const result = (members: Record<string, unknown>) => ({ detail: "It said so.", continuation: { kind: "remedy" }, ...members }) as unknown as Result;
  it.each<[Record<string, unknown>, Name]>([
    [{ state: "reconcile-base" }, "go-on"], [{ state: "reconcile-regenerable" }, "go-on"], [{ state: "invalidated" }, "go-on"], [{ state: "merge-retry" }, "go-on"],
    [{ state: "review-closure-open" }, "go-on"], [{ state: "conflict" }, "go-on"], [{ state: "conflict", continuation: { kind: "terminal-explanation" } }, "break-out"],
    [{ state: "awaiting-checks", diagnosticFailures: [] }, "halt"], [{ state: "awaiting-checks", diagnosticFailures: [check("CI")] }, "correct"],
    [{ state: "host-rules-unmet", reason: "checks-failed", findings: [FAILED] }, "correct"], [{ state: "host-rules-unmet", reason: "host-rules-unmet", findings: [THREADS] }, "break-out"],
    [{ state: "host-pending" }, "halt"], [{ state: "merge-outcome-unknown" }, "halt"], [{ state: "host-refused" }, "break-out"],
    [{ state: "operation-failed", nextAction: "retry", reason: "provider-operation-failed" }, "halt"], [{ state: "operation-failed", nextAction: "stop", reason: "provider-operation-failed" }, "break-out"],
    [{ state: "operation-failed", nextAction: "retry", reason: "identity-observation-failed" }, "break-out"],
    // the run refused it, and its boundary puts what waits
    [{ state: "operation-failed", nextAction: "stop", reason: "autonomy-refused" }, "go-on"],
  ])("as %j takes the step %s", (members, step) => { expect(stepForErrandMerge(result(members)).step).toBe(step); });
});

describe("a wait for checks that ended", () => {
  type Result = Parameters<typeof stepForWait>[0];
  const result = (members: Record<string, unknown>) => ({ headSha: HEAD, checks: [], diagnosticFailures: [], ...members }) as unknown as Result;
  it.each<[Record<string, unknown>, RunStep]>([
    [{ state: "pending", checks: [check("CI", "pending"), check("Lint", "pending")] }, { step: "halt", text: `The wait for the checks on ${SHORT} ended with them still running: CI, Lint.` }],
    [{ state: "pending" }, { step: "halt", text: `The wait for the checks on ${SHORT} ended with them still running.` }],
    [{ state: "unavailable", detail: "GitHub gave no answer." }, { step: "halt", text: `The checks on ${SHORT} could not be read. GitHub gave no answer.` }],
    [{ state: "blocked", reason: "checks-unavailable", detail: "No token." }, { step: "halt", text: "The checks could not be read. No token." }],
    [{ state: "blocked", reason: "invalid-input" }, { step: "correct" }],
    [{ state: "failed" }, { step: "correct" }],
    // a failure ends the wait early, so there is something to put right and nothing to wait for
    [{ state: "pending", diagnosticFailures: [check("CI")] }, { step: "correct" }], [{ state: "unavailable", diagnosticFailures: [check("CI")] }, { step: "correct" }],
    ...["green", "settled", "not-required", "unreported", "stale-target", "target-mismatch"].map((state): [Record<string, unknown>, RunStep] => [{ state }, { step: "go-on" }]),
  ])("as %j takes its step", (members, step) => { expect(stepForWait(result(members))).toEqual(step); });
});

describe("a base merge the run started", () => {
  it.each<[Parameters<typeof stepForBaseMerge>[0]["state"], boolean, Name]>([["merged", false, "go-on"], ["skipped-clean", false, "go-on"], ["base-moved", false, "go-on"], ["head-moved", false, "go-on"],
    ["head-contained-by-base", false, "break-out"], ["blocked", true, "halt"], ["blocked", false, "correct"]])("that came back %s, the host unread: %s, takes the step %s", (state, unread, step) => {
    expect(stepForBaseMerge({ state, expectedHead: HEAD, detail: "It said so." }, unread).step).toBe(step);
  });
});

it.each<[Parameters<typeof stepForResolution>[0]["kind"], Name]>([["not-required", "go-on"], ["local-read", "go-on"], ["push-for-hosted", "go-on"], ["hosted-request", "go-on"], ["accepted-stop", "break-out"]])(
  "goes on from a resolution whose review is %s by the step %s", (kind, step) => { expect(stepForResolution({ kind, detail: "No reader." }, HEAD).step).toBe(step); });

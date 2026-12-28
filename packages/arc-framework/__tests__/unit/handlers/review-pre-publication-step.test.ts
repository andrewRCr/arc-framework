/** the step an open pre-publication names before its re-entry */
import { describe, expect, it } from "vitest";

import { localReadStep, pendingReviewStep, type UnitLaunches } from "../../../src/handlers/review-pre-publication-step.js";
import type { ReviewClosure } from "../../../src/scripts/review-gate/review-closure-schema.js";
import type { ReviewResolveEnvelope } from "../../../src/scripts/review-gate/policy/review-policy-driver.js";

const headSha = "a".repeat(40);
const routing = { contentKind: "code-bearing", reviewRisk: "sensitive" };
const judgment = { selfReview: "settled" as const, changeSet: { changeSetState: "known", ...routing },
  lanes: { standard: { scopeMode: "whole-target" as const } } };
const fresh: UnitLaunches = { some: false, atHead: false, owed: false, readsLocally: true };
const closure = (...blockers: object[]) => ({ blockers, retired: [] }) as unknown as ReviewClosure;
const policy = (state: string, sourceId?: string) => ({ state, payload: { sourceId } }) as unknown as ReviewResolveEnvelope;
const local = policy("ready", "delegated-agent");
const paths = (step: ReturnType<typeof pendingReviewStep>) => (step?.supply ?? []).map(entry => entry.path.join("."));

describe("the step an open pre-publication names", () => {
  it("prepares the selected local read, with the unit's first launch as its criteria walk", () => {
    const step = pendingReviewStep({ policy: local, closure: closure(), judgment, launches: fresh });
    expect(step).toMatchObject({ argv: ["arc", "review", "local", "prepare", "-"], stdin: { routingFacts: routing,
      policyJudgment: { scopeMode: "whole-target" }, launch: { schemaVersion: 1, purpose: "criteria-walk", scope: "whole-target" } } });
    expect(step?.stdin).not.toHaveProperty("coverageAdmission");
    expect(paths(step)).toEqual(["evaluatorIdentity", "launch.sizedAt", "launch.marks"]);
  });

  it("asks for the routing judgments the call did not give", () => {
    const step = pendingReviewStep({ policy: local, closure: closure(), judgment: { ...judgment, changeSet: undefined }, launches: fresh });
    expect(paths(step)).toContain("routingFacts");
    expect(step?.stdin).not.toHaveProperty("routingFacts");
  });

  it("reads a held pass whole, and marks a later launch as a follow-up", () => {
    const held = { kind: "additional-pass-owed", headSha, remedy: "Run it.", laterRead: { kind: "local", source: "delegated-agent" } };
    expect(pendingReviewStep({ policy: local, closure: closure(held), judgment, launches: { ...fresh, some: true } })).toMatchObject({
      stdin: { coverageAdmission: { requestedCoverage: "complete" }, launch: { purpose: "follow-up" } } });
    expect(localReadStep("The difference is owed.", { judgment, launches: { ...fresh, some: true } }, false).stdin)
      .not.toHaveProperty("coverageAdmission");
  });

  it.each(["awaiting-change-request", "no-op", "unavailable", "owner-accepted"])("launches the walk where the lane is %s and no local source reads", state => {
    const step = pendingReviewStep({ policy: policy(state), closure: closure(), judgment, launches: { ...fresh, owed: true } });
    expect(step).toMatchObject({ argv: ["arc", "review", "launch", "-"], stdin: { purpose: "criteria-walk" } });
    expect(paths(step)).toEqual(["sizedAt", "marks"]);
  });

  it("carries an explicit choice of the source that waits for the pull request into the launch, which routes on its own", () => {
    const force = { ...judgment, lanes: { standard: { scopeMode: "whole-target" as const, invocation: { mode: "force" as const,
      sourceId: "codex-pr" as const } } } };
    const step = (state: string, call: typeof judgment | typeof force) =>
      pendingReviewStep({ policy: policy(state), closure: closure(), judgment: call, launches: fresh })?.stdin;
    expect(step("awaiting-change-request", force)).toMatchObject({ purpose: "criteria-walk", codeSource: "codex-pr" });
    expect(step("awaiting-change-request", judgment)).not.toHaveProperty("codeSource");
    // a choice the policy refused is not passed on
    expect(step("unavailable", force)).not.toHaveProperty("codeSource");
  });

  it("names no step once the head's launch stands, or while the lane waits on something a launch does not give", () => {
    const step = (state: string, launches: UnitLaunches) => pendingReviewStep({ policy: policy(state), closure: closure(), judgment, launches });
    expect(step("awaiting-change-request", { ...fresh, some: true, atHead: true })).toBeUndefined();
    expect(step("approval-required", fresh)).toBeUndefined();
    expect(pendingReviewStep({ policy: null, closure: closure(), judgment, launches: fresh })).toBeUndefined();
  });

  it("offers the stop first where no reader can run what the head owes", () => {
    const unread = { kind: "code-reader-unavailable", headSha, remedy: "Obtain an Owner-accepted stop." };
    expect(pendingReviewStep({ policy: local, closure: closure(unread), judgment, launches: { ...fresh, some: true, atHead: true } }))
      .toMatchObject({ argv: ["arc", "review", "stop", "-"], stdin: { action: "offer" } });
  });
});

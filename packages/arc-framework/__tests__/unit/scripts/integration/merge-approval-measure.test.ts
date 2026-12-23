/** A merge approval counts as asked again only where its head, target, method or policy no longer binds what would land. */
import { describe, expect, it } from "vitest";
import { approvalAskedAgain, methodChanges, targetChanges } from "../../../../src/scripts/integration/merge-approval-measure.js";
import type { MergeMethodResolveResult } from "../../../../src/scripts/review-gate/merge-method.js";

const oid = (character: string): string => character.repeat(40);
const digest = (character: string): `sha256:${string}` => `sha256:${character.repeat(64)}`;
const target = { repository: "owner/repo", pullRequest: 42, baseRef: "main", headRef: "feat/example", headSha: oid("c") };
const approvedMethod = { method: "merge" as const, policyFingerprint: digest("d"), repository: "owner/repo", stackPosition: "top" as const };
const resolved = (overrides: Partial<Extract<MergeMethodResolveResult, { state: "validated" }>> = {}): MergeMethodResolveResult => ({
  schemaVersion: 1, mode: "review-merge-method-resolve", repository: "owner/repo", stackPosition: "top", state: "validated",
  nextAction: "use-method", method: "merge", allowedMethods: ["merge"], policyFingerprint: digest("d"), ...overrides,
});

describe("the approved target against the observed one", () => {
  it.each([
    { name: "nothing moved", observed: target, changed: [] },
    { name: "the head moved", observed: { ...target, headSha: oid("f") }, changed: ["head"] },
    { name: "the change request was retargeted", observed: { ...target, baseRef: "release" }, changed: ["target"] },
    { name: "both moved", observed: { ...target, pullRequest: 43, headSha: oid("f") }, changed: ["head", "target"] },
    { name: "only the repository's case differs", observed: { ...target, repository: "Owner/Repo" }, changed: [] },
  ])("names $changed when $name", ({ observed, changed }) => {
    expect(targetChanges(target, observed)).toEqual(changed);
  });
});

describe("the approved merge method against the resolved one", () => {
  it.each([
    { name: "nothing moved", observed: resolved(), changed: [] },
    { name: "the method moved", observed: resolved({ method: "squash" }), changed: ["method"] },
    { name: "the policy moved", observed: resolved({ policyFingerprint: digest("f") }), changed: ["policy"] },
    { name: "the policy was resolved for another repository", observed: resolved({ repository: "other/repo" }), changed: ["policy"] },
  ])("names $changed when $name", ({ observed, changed }) => {
    expect(methodChanges(approvedMethod, observed)).toEqual(changed);
  });

  it("calls an unresolved method unknown rather than changed", () => {
    expect(methodChanges(approvedMethod, { schemaVersion: 1, mode: "review-merge-method-resolve", repository: "owner/repo",
      stackPosition: "top", state: "blocked", nextAction: "stop", reason: "policy-unreadable", configuredMethod: "merge",
      allowedMethods: [], remedy: { invariant: "Policy is readable.", text: "Retry", argv: ["arc"] } })).toBeNull();
  });
});

describe("the count a merge result carries", () => {
  const binding = { checkpointHandle: `checkpoint-v1:${oid("c")}:${digest("e")}` };

  it("counts one ask where the binding changed, and keeps one identity per approval asked again", () => {
    const head = approvalAskedAgain("arc integrate merge", binding, ["head"]);
    const method = approvalAskedAgain("arc integrate merge", binding, ["method"]);
    expect(head).toMatchObject({ measure: "merge-approval-asked-again", producer: "arc integrate merge", units: "asks",
      status: "observed", value: 1, changed: ["head"] });
    expect(method.identity).toBe(head.identity);
  });

  it("counts zero where the approval still binds, under an identity apart from its re-ask", () => {
    const kept = approvalAskedAgain("arc integrate merge", binding, []);
    expect(kept).toMatchObject({ status: "observed", value: 0, changed: [] });
    expect(kept.identity).not.toBe(approvalAskedAgain("arc integrate merge", binding, ["head"]).identity);
  });

  it("reports the count unavailable with its reason where the binding cannot be compared", () => {
    expect(approvalAskedAgain("arc errand merge", binding, { unavailable: "The merge method could not be resolved." }))
      .toMatchObject({ status: "unavailable", reason: "The merge method could not be resolved." });
  });
});

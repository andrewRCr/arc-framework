import { expect, it, vi } from "vitest";
import { dependencies, fixture, localRequest } from "../../../../fixtures/respond-command.js";
import { withReviewReport } from "../../../../fixtures/review-report-input.js";
import { respondToReviewCommand } from "../../../../../src/scripts/review-gate/runtime/respond-command.js";
import { currentApprovedDispositionNode } from "../../../../../src/scripts/review-gate/core/advisory-records.js";
import { resolveReviewRouting } from "../../../../../src/scripts/review-gate/policy/routing.js";
import { bindReviewMethodActivity, resolveReviewMethodActivity } from
  "../../../../../src/scripts/review-gate/policy/activity.js";
import { projectStandardReviewObligation } from
  "../../../../../src/scripts/review-gate/policy/standard-review-projection.js";
import type { StandardReviewObligationProjection } from
  "../../../../../src/scripts/review-gate/policy/standard-review-projection-schema.js";

async function recordedApproval(kind: "ordinary" | "successor", requirement?: StandardReviewObligationProjection) {
  const records = fixture(undefined, undefined, undefined, undefined, undefined, requirement);
  const deps = dependencies(records);
  const respond = (request: unknown) => respondToReviewCommand(withReviewReport(request), deps);
  const readRecord = () => deps.dispositionStore.readDispositionRecord(records.operation.operationId);
  const predecessor = localRequest(records);
  const request = localRequest(records, "defer");
  const storedPolicy = { ...request.policyRequest, frontlineActive: true };
  const supersedes = kind === "successor" ? {
    predecessorDispositionSetId: predecessor.dispositions.dispositionSet.dispositionSetId,
    expectedFixPaths: ["src/index.ts"],
  } : undefined;
  if (supersedes !== undefined) {
    await expect(respond({ ...predecessor, policyRequest: storedPolicy })).resolves.toMatchObject({ state: "ready-to-fix" });
  }
  const beforeSuccessor = await readRecord();
  await expect(respond({ ...request, policyRequest: storedPolicy, ...(supersedes === undefined ? {} : { supersedes }) }))
    .resolves.toMatchObject({ state: "settled" });
  return {
    respond,
    request: { ...request, ...(supersedes === undefined ? {} : { supersedes }) },
    readRecord,
    beforeSuccessor,
    storedPolicy,
  };
}

it.each(["ordinary", "successor"] as const)("replays the %s approval with a different frontline flag", async kind => {
  const { respond, request, readRecord, storedPolicy } = await recordedApproval(kind);
  const before = await readRecord();
  expect(before?.approvedDispositionLineage.at(-1)?.responsePolicyRequest).toEqual(storedPolicy);

  await expect(respond(request)).resolves.toMatchObject({
    state: "already-settled",
    ...(kind === "ordinary" ? {} : { payload: { supersession: { status: "replayed" } } }),
  });
  expect(await readRecord()).toEqual(before);
});

it.each(["ordinary", "successor"] as const)(
  "refuses the %s response replay under fresh routing when approval carries an inactive frontline reason",
  async kind => {
    const { activityPort } = bindReviewMethodActivity({ readMethodFile: () => undefined });
    const { decision } = resolveReviewRouting({ schemaVersion: 1, changeSetState: "known",
      contentKind: "code-bearing", reviewRisk: "sensitive", changeDeterminacy: "ordinary",
      ownership: "self", surfaceAuthority: "ordinary", assurance: { workContext: "work-unit", workClass: "Light" },
      activity: resolveReviewMethodActivity(activityPort).activity });
    const freshProjection = projectStandardReviewObligation(decision);
    const { respond, request, readRecord, storedPolicy } = await recordedApproval(kind, {
      ...freshProjection, reasons: ["frontline-inactive", "sensitive-change-set"],
    });
    const before = await readRecord();
    expect(before?.approvedDispositionLineage.at(-1)?.responsePolicyRequest).toEqual(storedPolicy);
    const freshPolicy = { ...request.policyRequest, standardReview: { ...freshProjection, reasons: [...freshProjection.reasons].sort() } };

    await expect(respond({ ...request, policyRequest: freshPolicy })).rejects.toMatchObject({
      name: "RespondCommandError", code: "invalid-input",
      message: `approved ${kind === "ordinary" ? "response" : "successor"} already resolved a different policy request; replay its exact policy request`,
    });
    await expect(respond({ ...request, policyRequest: storedPolicy })).resolves.toMatchObject({ state: "already-settled" });
    expect(await readRecord()).toEqual(before);
  },
);

it.each([
  ["ordinary", "reasons"], ["ordinary", "scope selection"],
  ["successor", "reasons"], ["successor", "scope selection"],
] as const)("refuses the %s approval replay with different %s", async (kind, field) => {
  const { respond, request, readRecord } = await recordedApproval(kind);
  const before = await readRecord();
  const patch = field === "reasons"
    ? { standardReview: {
      ...request.policyRequest.standardReview, reasons: ["project:review:different-policy-context"],
    } }
    : { scopeSelection: { mode: "whole-target", target: request.policyRequest.target } };
  await expect(respond({ ...request, policyRequest: { ...request.policyRequest, ...patch } }))
    .rejects.toThrow("resolved a different policy request; replay its exact policy request");
  expect(await readRecord()).toEqual(before);
});

it("keeps the predecessor policy when approving a successor", async () => {
  const { readRecord, beforeSuccessor } = await recordedApproval("successor");
  const predecessor = beforeSuccessor?.approvedDispositionLineage[0];
  expect(predecessor?.responsePolicyRequest.frontlineActive).toBe(true);
  const after = await readRecord();
  expect(after?.approvedDispositionLineage[0]).toEqual({ ...predecessor, successorDispositionSetId: after?.currentDispositionSetId });
});

async function approvalWithPass(kind: "ordinary" | "successor") {
  const records = fixture();
  const deps = dependencies(records);
  const respond = (request: unknown) => respondToReviewCommand(withReviewReport(request), deps);
  const readRecord = () => deps.dispositionStore.readDispositionRecord(records.operation.operationId);
  const predecessor = localRequest(records, "defer");
  if (kind === "successor") await respond(predecessor);
  const request = { ...localRequest(records), ...(kind === "ordinary" ? {} : { supersedes: {
    predecessorDispositionSetId: predecessor.dispositions.dispositionSet.dispositionSetId,
    expectedFixPaths: ["src/index.ts"],
  } }) };
  const passes = { exhaustedPassCount: 1, nextPass: 2 };
  const answer = { ...request,
    policyRequest: { ...request.policyRequest, ceilingOverride: {
      target: request.policyRequest.target, lane: request.policyRequest.lane, ...passes,
    } },
    conditionalNextPassAuthorization: { authorizedBy: records.authority.authorIdentity, ...passes },
  };
  return { deps, respond, readRecord, request, answer, passes };
}

it.each(["ordinary", "successor"] as const)("refuses to add a pass to a pending %s approval", async kind => {
  const { deps, respond, readRecord, request, answer } = await approvalWithPass(kind);
  const append = vi.spyOn(deps.dispositionStore, "appendDispositionRecord");
  const resolve = vi.spyOn(deps, "resolvePolicy").mockRejectedValueOnce(new Error("policy resolution failed"));
  const savePass = vi.fn(async () => {}).mockRejectedValueOnce(new Error("pass save failed"));
  deps.readAnsweredPassHold = async () => savePass;

  await expect(respond(request)).rejects.toThrow("policy resolution failed");
  const pending = await readRecord();
  expect(pending?.approvedDispositionLineage.at(-1)).toMatchObject({ policyProjectionPending: true });
  expect(pending?.approvedDispositionLineage.at(-1)).not.toHaveProperty("heldPassPending");
  append.mockClear();
  resolve.mockClear();

  await expect(respond(answer)).rejects.toMatchObject({ code: "invalid-input",
    message: expect.stringMatching(/Send the first answer again to finish the approval, then make its fixes.*next review or landing question/u) });
  expect(append).not.toHaveBeenCalled();
  expect(resolve).not.toHaveBeenCalled();
  expect(savePass).not.toHaveBeenCalled();
  expect(await readRecord()).toEqual(pending);
  await expect(respond(request)).resolves.toMatchObject({ state: "ready-to-fix" });
  expect((await readRecord())?.approvedDispositionLineage.at(-1)).not.toHaveProperty("policyProjectionPending");
  expect(savePass).not.toHaveBeenCalled();
});

it.each(["ordinary", "successor"] as const)("requires the taken pass when retrying a pending %s approval", async kind => {
  const { deps, respond, readRecord, request, answer, passes } = await approvalWithPass(kind);
  const savedPasses: number[] = [];
  const savePass = vi.fn(async () => { savedPasses.push(passes.nextPass); }).mockRejectedValueOnce(new Error("pass save failed"));
  deps.readAnsweredPassHold = async () => savePass;
  await expect(respond(answer)).rejects.toThrow("pass save failed");
  const pending = await readRecord();
  if (pending === null) throw new Error("expected the pending approval");
  const node = currentApprovedDispositionNode(pending);
  expect(node.policyProjectionPending).toBe(true);
  const rebuilt = { ...request, dispositions: node.approvedDisposition, policyRequest: node.responsePolicyRequest };
  for (const incomplete of [request, rebuilt]) {
    await expect(respond(incomplete)).rejects.toThrow("Send the same answer again with the pass it took.");
    expect(await readRecord()).toEqual(pending);
    expect(savePass).toHaveBeenCalledOnce();
  }
  expect(node.heldPassPending).toBe(true);
  await expect(respond(answer)).resolves.toMatchObject({ state: "ready-to-fix" });
  const settled = await readRecord();
  if (settled === null) throw new Error("expected the settled approval");
  expect(currentApprovedDispositionNode(settled).policyProjectionPending).toBeUndefined();
  expect(currentApprovedDispositionNode(settled).heldPassPending).toBeUndefined();
  expect(savedPasses).toEqual([2]);
});

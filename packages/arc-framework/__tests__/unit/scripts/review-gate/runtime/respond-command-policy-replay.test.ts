import { expect, it } from "vitest";
import { dependencies, fixture, localRequest } from "../../../../fixtures/respond-command.js";
import { withReviewReport } from "../../../../fixtures/review-report-input.js";
import { respondToReviewCommand } from "../../../../../src/scripts/review-gate/runtime/respond-command.js";

async function recordedApproval(kind: "ordinary" | "successor") {
  const records = fixture();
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

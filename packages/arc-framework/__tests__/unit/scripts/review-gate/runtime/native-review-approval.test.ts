/** Native approval publication binds canonical responses to actual portable producer outcomes. */
import { expect, it } from "vitest";
import { createNativeReviewApprovalFixture as nativeApproval } from "../../../../fixtures/native-review-approval.js";
import { SlugSchema } from "../../../../../src/lib/kernel/schema/slug.js";
import { approveDispositionState, proposeDispositionSet } from "../../../../../src/scripts/review-gate/core/dispositions.js";
import { reviewOutcomeKey } from "../../../../../src/lib/store/kinds/review/outcome/key.js";
import { publishNativeReviewApproval } from "../../../../../src/scripts/review-gate/runtime/native-review-approval.js";


it.each(["local", "hosted"] as const)("publishes one %s approval under its disposition set and immutable result key", async kind => {
  const { primary, outcome, approved, input } = await nativeApproval(kind);
  const stored = await publishNativeReviewApproval(input);
  expect(stored.reference.owner).toEqual(primary.reference.owner);
  expect(stored.value).toMatchObject({ result: { outcomeKey: reviewOutcomeKey(outcome), resultDigest: approved.result.resultDigest },
    dispositionSet: approved.dispositionSet, approval: approved.approval, binding: null,
    predecessorDispositionSetId: null, successorDispositionSetId: null, responsePolicyRequest: approved.responsePolicyRequest });
  expect(stored.value).not.toHaveProperty("performance");
  expect(stored.value).not.toHaveProperty("advisoryFixTags");
  if (kind === "hosted") {
    expect(stored.value.settlement).toEqual({ findingActions: [
      { findingId: "finding-1", disposition: "defer", channelAction: "reply-and-resolve" },
      { findingId: "finding-2", disposition: "defer", channelAction: "record-only" } ], evidence: [{
      dispositionSetId: approved.dispositionSet.dispositionSetId, findingId: "finding-2", disposition: "defer",
      channelAction: "record-only", carriedFromDispositionSetId: null, performedAt: input.now() }] });
  }
  expect(await input.evidence.readDispositionRecord(outcome.attemptId)).toMatchObject({ source: input.record.source,
    currentDispositionSetId: approved.dispositionSet.dispositionSetId });
  expect(await publishNativeReviewApproval(input)).toEqual(stored);
  const listing = await input.evidence.list();
  expect(listing.status === "complete" && listing.records.length).toBe(1);
});

it.each(["absent", "present"] as const)("retains an absent binding and %s advisory tags on approval replay", async tags => {
  const { outcome, input } = await nativeApproval("local", "fix");
  const tagged = { ...input, record: { ...input.record, approvedDispositionLineage: input.record.approvedDispositionLineage.map(node => ({
    ...node, ...(tags === "absent" ? {} : { advisoryFixTags: [{ findingId: "finding-1", tag: "new-design" as const }] }) })) } };
  const first = await publishNativeReviewApproval(tagged);
  expect(first.value.advisoryFixTags).toEqual(tags === "absent" ? undefined : [{ findingId: "finding-1", tag: "new-design" }]);
  if (outcome.lineage.kind !== "candidate") throw new Error("Expected Candidate-lineage producer");
  const changed = { ...tagged, record: { ...tagged.record, candidate: { workUnit: SlugSchema.parse("example"), candidateId: outcome.lineage.candidateId },
    approvedDispositionLineage: tagged.record.approvedDispositionLineage.map(node => ({ ...node,
      advisoryFixTags: [{ findingId: "finding-1", tag: "local-correction" as const }] })) } };
  expect(await publishNativeReviewApproval(changed)).toEqual(first);
  expect(await input.evidence.read(first.value.dispositionSet.dispositionSetId)).toEqual(first);
});

it.each([false, true])("finishes pending policy projection while retaining the stored %s flag and hosted settlement", async frontlineActive => {
  const { input } = await nativeApproval("hosted");
  const pending = { ...input, record: { ...input.record, approvedDispositionLineage: input.record.approvedDispositionLineage.map(node => ({
    ...node, responsePolicyRequest: { ...node.responsePolicyRequest, frontlineActive },
    policyProjectionPending: true as const })) } };
  const first = await publishNativeReviewApproval(pending);
  expect(first.value.policyProjectionPending).toBe(true);
  expect(first.value.responsePolicyRequest.frontlineActive).toBe(frontlineActive);
  const correctedPolicy = { ...first.value.responsePolicyRequest, frontlineActive: !frontlineActive,
    standardReview: { ...first.value.responsePolicyRequest.standardReview, reasons: ["project:review:corrected-policy-context"] as const } };
  const corrected = { ...input, record: { ...input.record, approvedDispositionLineage: input.record.approvedDispositionLineage.map(node => ({
    ...node, responsePolicyRequest: correctedPolicy })) } };
  const second = await publishNativeReviewApproval(corrected);
  expect(second.value).not.toHaveProperty("policyProjectionPending");
  expect(second.value.responsePolicyRequest).toEqual({ ...correctedPolicy, frontlineActive });
  expect(second.value.settlement).toEqual(first.value.settlement);
  expect(second.version).not.toBe(first.version);
  expect(await publishNativeReviewApproval(corrected)).toEqual(second);
});

it("keeps the taken pass pending in native evidence until its save is confirmed", async () => {
  const { input, outcome } = await nativeApproval("local", "fix");
  const pending = { ...input, record: { ...input.record, approvedDispositionLineage: input.record.approvedDispositionLineage.map(node => ({
    ...node, policyProjectionPending: true as const, heldPassPending: true as const,
  })) } };
  const first = await publishNativeReviewApproval(pending);
  expect(await input.evidence.readDispositionRecord(outcome.attemptId)).toEqual(pending.record);
  await expect(publishNativeReviewApproval(input)).rejects.toThrow("Send the same answer again with the pass it took.");
  expect(await input.evidence.read(first.value.dispositionSet.dispositionSetId)).toEqual(first);
  const saved = { ...input, heldPassSaved: true as const };
  const settled = await publishNativeReviewApproval(saved);
  expect(settled.value).not.toHaveProperty("policyProjectionPending");
  expect(settled.value).not.toHaveProperty("heldPassPending");
  expect(await publishNativeReviewApproval(input)).toEqual(settled);
});

it("refuses a replacement approval for an existing set and replays the original after repair", async () => {
  const { input } = await nativeApproval("local");
  const first = await publishNativeReviewApproval(input);
  const approved = approveDispositionState({ proposed: proposeDispositionSet(first.value.dispositionSet),
    approvedBy: "another-approver", approvedAt: "2026-10-20T13:00:00Z" });
  const changed = { ...input, record: { ...input.record, approvedDispositionLineage: input.record.approvedDispositionLineage.map(node => ({
    ...node, approvedDisposition: approved })) } };
  await expect(publishNativeReviewApproval(changed)).rejects.toThrow("replay the original approval");
  expect(await input.evidence.read(first.value.dispositionSet.dispositionSetId)).toEqual(first);
  expect(await publishNativeReviewApproval(input)).toEqual(first);
});

/** Producer-backed fixtures for local review outcomes. */
import type { ReviewLaneJudgment } from "../../src/scripts/review-gate/policy/review-policy-driver.js";
import { LocalReviewResultReader } from "../../src/scripts/review-gate/hosts/local/review-result-reader.js";
import { createLocalReviewPreparationFixture } from "./local-review-preparation.js";
import { prepareLocalReview } from "../../src/scripts/review-gate/runtime/local-prepare.js";
import { recordLocalReceiptConclusion } from "../../src/scripts/review-gate/lane-progress.js";
import { createReviewReceipt } from "../../src/scripts/review-gate/core/gate-contract-v2.js";
import type { LaneSubjectLineage } from "../../src/scripts/review-gate/core/lane-admission.js";
import type { LocalReviewAuthority } from "../../src/scripts/review-gate/core/local-review-authority.js";

const mappingErrand = { slug: "review-errand", claimId: "claim-live" };

export async function createLocalMappingFixture(context: {
  repositoryId?: string;
  lineage?: LaneSubjectLineage; vehicle?: LocalReviewAuthority["vehicle"];
} = {}) {
  const fixture = createLocalReviewPreparationFixture(context);
  const vehicle = context.vehicle ?? { kind: "errand" as const, identity: mappingErrand.slug, claimId: mappingErrand.claimId };
  fixture.dependencies.resolveLineage = async (_vehicle, headSha) => context.lineage ?? ({ kind: "head-bound", vehicleKind: "errand",
    vehicleIdentity: mappingErrand.claimId, headSha });
  fixture.dependencies.resolveAuthority = async () => ({ authority: {
    vehicle, authorIdentity: "author-1", evaluatorIdentity: "evaluator-1",
    attestationRuntimeKind: "arc-cli", runtimeIdentity: "arc-cli/0.1.0", attestationMechanism: "local-attestation",
  }, member: null });
  fixture.dependencies.resolveVehicle = async () => ({ vehicle,
    authorIdentity: "author-1", member: null });
  const target = fixture.changeSetTarget;
  fixture.deriveTarget.mockImplementation(async () => target);
  fixture.dependencies.readCurrentHeadSha = async () => target.headSha;
  fixture.dependencies.confirmTarget = async (attempted) => attempted.targetId === target.targetId
    ? { state: "current", target } : { state: "stale-target", attemptedTarget: attempted, currentTarget: target };
  async function prepare(policyJudgment: ReviewLaneJudgment = { scopeMode: "whole-target" }) {
    const prepared = await prepareLocalReview({ schemaVersion: 1, evaluatorIdentity: "evaluator-1",
      routingFacts: { contentKind: "code-bearing", reviewRisk: "routine", changeDeterminacy: "ordinary",
        ownership: "self", surfaceAuthority: "ordinary" }, policyJudgment }, fixture.dependencies);
    const state = fixture.published();
    if (prepared.state !== "ready" || state?.kind !== "local-review") throw new Error("Expected local producer");
    return state;
  }
  const state = await prepare();
  const receipts: ReturnType<typeof createReviewReceipt>[] = [];
  async function conclude(result: "clean" | "findings" | "failed" = "findings", producer = state) {
    const state = producer;
    const receipt = createReviewReceipt({ target: state.target, requirement: state.requirement, request: state.request,
      applicabilityId: null, reviewRunId: "run-1", evaluatorIdentity: state.request.evaluatorIdentity,
      attestingRuntimeIdentity: state.attestation.runtimeIdentity, attestationMechanism: state.attestation.mechanism,
      providerEventIdentity: null, result, findings: result === "findings" ? [{ findingId: "finding-1", severity: "major",
        locus: "src/example.ts:1", evidenceUrlOrId: "finding-1", sourceOrdinal: 1 }] : [] });
    receipts.push(receipt);
    await recordLocalReceiptConclusion(fixture.dependencies.operationStore, { state, receipt, now: fixture.dependencies.now() });
    fixture.dependencies.readReceipts = async (targetId) => ({ ledgerVersion: receipts.length,
      receipts: receipts.filter((item) => item.targetId === targetId) });
    return receipt;
  }
  const resultReader = new LocalReviewResultReader({
    operationIndex: { readOperationSnapshot: async () => ({ status: "complete", records: [...fixture.operations.values()] }) },
    sourceStore: fixture.dependencies.sourceStore,
    receiptIndex: {
      readReceiptEntries: async (targetId) => receipts.flatMap((receipt, index) => receipt.targetId === targetId
        ? [{ receipt, durableEvidenceRef: `git-common:review-gate/evidence/receipts-v2.json#${index + 1}` }] : []),
      readReceiptReference: async (ref) => receipts[Number(ref.split("#").at(-1)) - 1] ?? null,
    },
  });
  return { ...fixture, state, receipts, conclude, prepare, resultReader };
}

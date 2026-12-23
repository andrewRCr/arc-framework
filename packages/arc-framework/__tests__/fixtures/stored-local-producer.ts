/** Prepare and conclude a local producer through the invocation's selected review ports. */
import type { LaneSubjectLineage } from "../../src/scripts/review-gate/core/lane-admission.js";
import type { LocalReviewAuthority } from "../../src/scripts/review-gate/core/local-review-authority.js";
import type { LocalReviewState } from "../../src/scripts/review-gate/core/operation-state-schema.js";
import type { GitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { createReviewReceipt } from "../../src/scripts/review-gate/core/gate-contract-v2.js";
import { RepositoryLocalReviewSourceStore } from "../../src/scripts/review-gate/hosts/local/source-store.js";
import { recordLocalReceiptConclusion } from "../../src/scripts/review-gate/lane-progress.js";
import { prepareLocalReview } from "../../src/scripts/review-gate/runtime/local-prepare.js";
import { createLocalReviewPreparationFixture } from "./local-review-preparation.js";

export function storedLocalProducer(input: {
  repositoryId: string;
  vehicle: LocalReviewAuthority["vehicle"];
  lineage: LaneSubjectLineage;
  operations: Parameters<typeof prepareLocalReview>[1]["operationStore"];
  publisher: GitCommonStatePublisher;
  reviewRisk?: "routine" | "sensitive";
}) {
  const prepared = createLocalReviewPreparationFixture({ repositoryId: input.repositoryId });
  const { dependencies } = prepared;
  const resolveAuthority = dependencies.resolveAuthority;
  dependencies.resolveAuthority = async (...args) => {
    const resolved = await resolveAuthority(...args);
    return { ...resolved, authority: { ...resolved.authority, vehicle: input.vehicle } };
  };
  dependencies.resolveVehicle = async () => ({ vehicle: input.vehicle, authorIdentity: "author-1", member: null });
  dependencies.resolveLineage = async () => input.lineage;
  dependencies.operationStore = input.operations;
  dependencies.sourceStore = new RepositoryLocalReviewSourceStore(input.publisher);
  if (input.vehicle.kind === "errand") {
    dependencies.composeAssurance = async () => ({ ...await prepared.composeAssurance(),
      assurance: { workContext: "errand", workClass: "none" } });
  }

  async function prepare() {
    const result = await prepareLocalReview({ schemaVersion: 1, evaluatorIdentity: "evaluator-1",
      routingFacts: { contentKind: "code-bearing", reviewRisk: input.reviewRisk ?? "routine", changeDeterminacy: "ordinary",
        ownership: "self", surfaceAuthority: "ordinary" }, policyJudgment: { scopeMode: "whole-target" } }, dependencies);
    if (result.state !== "ready") throw new Error(JSON.stringify(result));
    const { state } = await input.operations.readOperation(result.payload.operationId);
    if (state?.kind !== "local-review") throw new Error("Expected pending local producer");
    return state;
  }

  async function conclude(state: LocalReviewState, result: "clean" | "findings" | "failed" = "findings") {
    const receipt = createReviewReceipt({ target: state.target, requirement: state.requirement, request: state.request,
      applicabilityId: null, reviewRunId: "run-1", evaluatorIdentity: state.request.evaluatorIdentity,
      attestingRuntimeIdentity: state.attestation.runtimeIdentity, attestationMechanism: state.attestation.mechanism,
      providerEventIdentity: null, result, findings: result === "findings" ? [{ findingId: "finding-1", severity: "major",
        locus: "src/example.ts:1", evidenceUrlOrId: "finding-1", sourceOrdinal: 1 }] : [] });
    const lane = await recordLocalReceiptConclusion(input.operations, { state, receipt, now: dependencies.now() });
    return { receipt, lane };
  }

  return { ...prepared, prepare, conclude };
}

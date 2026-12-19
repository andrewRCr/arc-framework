/** Approved local reviews written through the stored work-item review ports. */
import { onTestFinished } from "vitest";
import { approvedRecord } from "./review-response-proof.js";
import { createLocalReviewPreparationFixture } from "./local-review-preparation.js";
import { storedLocalProducer } from "./stored-local-producer.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { createReviewHarness } from "../helpers/store/review-harness.js";
import { createReviewCheckout } from "../helpers/store/review-checkout.js";
import { bindNativeReviewPorts } from "../helpers/store/native-review-ports.js";
import { transientContent } from "../helpers/store/in-repo-substrates.js";
import { OwnerIdentitySchema, recordReferences, type OwnerIdentity } from "../../src/lib/store/identity.js";
import { TransientIdentityRecordSchema } from "../../src/lib/errand/identity-record.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { writeCandidateRecord } from "../../src/lib/store/kinds/review/candidate/access.js";
import { writeMetaCurrentWorkflow } from "../../src/lib/store/kinds/meta/writers.js";
import type { CandidateManagedRecordV1 } from "../../src/lib/work-unit/candidate-attestation.js";
import { LocalReviewResultReader } from "../../src/scripts/review-gate/hosts/local/review-result-reader.js";
import { StoredReviewResultReader } from "../../src/scripts/review-gate/hosts/local/stored-result-reader.js";
import { currentApprovedDispositionNode } from "../../src/scripts/review-gate/core/advisory-records.js";
import { createFixAuthorization } from "../../src/scripts/review-gate/core/fix-authorization.js";
import { createNativeReviewApprovalEvidence } from
  "../../src/scripts/review-gate/runtime/native-review-approval.js";

const repositoryId = "123e4567-e89b-42d3-a456-426614174099";

async function approveLocalReview(harness: ReturnType<typeof createReviewHarness>, owner: OwnerIdentity,
  subject: Pick<Parameters<typeof storedLocalProducer>[0], "vehicle" | "lineage">, candidate?: CandidateManagedRecordV1) {
  const checkout = await createReviewCheckout(harness);
  onTestFinished(checkout.cleanup);
  const publisher = new RepositoryGitCommonStatePublisher(checkout.exec, checkout.cwd);
  const ports = bindNativeReviewPorts({ store: harness.store, owner, publisher, projectId: harness.projectId });
  if (candidate !== undefined) {
    await writeCandidateRecord(checkout.cwd, candidate.attestation.workUnit, candidate, null, { store: harness.store, owner });
  }
  const local = storedLocalProducer({ ...subject, operations: ports.inFlight, repositoryId, publisher });
  const state = await local.prepare();
  const { receipt, lane } = await local.conclude(state);
  const outcome = (await ports.outcomes.read(state.operationId))?.value;
  if (outcome === undefined) throw new Error("Expected a completed stored local review");

  // Rebuild the clone-local result from the preparation and conclusion for reader comparisons.
  const operations = new Map([state, lane].map(value => [value.operationId, { version: 1, state: value }]));
  const durableEvidenceRef = "git-common:review-gate/evidence/receipts-v2.json#1";
  const resultReader = new LocalReviewResultReader({
    operationIndex: { readOperationSnapshot: async () => ({ status: "complete", records: [...operations.values()] }) },
    sourceStore: local.dependencies.sourceStore,
    receiptIndex: {
      readReceiptEntries: async targetId => targetId === receipt.targetId ? [{ receipt, durableEvidenceRef }] : [],
      readReceiptReference: async ref => ref === durableEvidenceRef ? receipt : null,
    },
  });
  const producer = await new StoredReviewResultReader({ ...ports, readProjectId: harness.projectId }).readResult(state.operationId);
  const cloneLocal = await resultReader.readResult(state.operationId);
  const approval = { ...approvedRecord(cloneLocal, [{ sourceVerification: "verified", verifiedSeverity: "major",
    disposition: candidate === undefined ? "defer" : "fix" }]),
    candidate: candidate === undefined ? null : { workUnit: candidate.attestation.workUnit, candidateId: candidate.attestation.candidateId } };
  const node = currentApprovedDispositionNode(approval);
  const original = { ...approval, approvedDispositionLineage: [{
    ...node, fixAuthorization: candidate === undefined ? null
      : createFixAuthorization({ dispositionState: node.approvedDisposition, oldTarget: outcome.target }),
  }] };
  await ports.evidence.create(createNativeReviewApprovalEvidence(original, node, outcome, local.dependencies.now()));
  return { fixture: { ...local, state, operations, resultReader }, original, outcome, producer, ports };
}

/** Produce a concluded Errand review and its approved disposition. */
export async function storedLocalApproval() {
  const harness = createReviewHarness();
  await harness.seedProject(repositoryId);
  const reference = recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: "review-errand" }));
  const identity = TransientIdentityRecordSchema.parse(JSON.parse(transientContent(reference)));
  if (identity.kind !== "errand") throw new Error("Expected an Errand identity");
  const { reference: { owner } } = await harness.seedErrand(identity);
  const { fixture, original, outcome, ports } = await approveLocalReview(harness, owner, {
    vehicle: { kind: "errand", identity: identity.slug, claimId: identity.claimId },
    lineage: { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: identity.claimId, headSha: "c".repeat(40) },
  });
  return { harness, fixture, original, outcome, owner, evidence: ports.evidence, responses: ports.responses };
}

/** Produce a pending Candidate fix and persist its producer and approval in the same store. */
export async function storedCandidateApproval(candidate: CandidateManagedRecordV1) {
  const harness = createReviewHarness();
  const initialMeta = await harness.seedMeta(candidate.attestation.workUnit, { candidateId: candidate.attestation.candidateId,
    taskList: `tasks-${candidate.attestation.workUnit}.md` });
  const owner = initialMeta.reference.owner;
  await harness.seed(recordReferences["work-item/task-list"](owner),
    "# Task List\n\n## **Phase 1:** Build\n\n### `[x]` **1.1 Build feature**\n");
  lifecycleSuccess(await harness.store.write({ action: "put", reference: initialMeta.reference,
    expected: initialMeta.version, placement: { kind: "active" },
    content: writeMetaCurrentWorkflow(initialMeta.content, "prepare-work-unit"),
    provenance: { verb: "prepare-work-unit", lifecycleAction: "prepare" } }));
  const meta = lifecycleSuccess(await harness.store.read({ reference: initialMeta.reference }));
  await harness.seedProject(repositoryId);
  const { fixture, original, producer, ports } = await approveLocalReview(harness, owner, {
    vehicle: { kind: "work-unit", identity: owner.name },
    lineage: { kind: "candidate", candidateId: candidate.attestation.candidateId },
  }, candidate);
  return { harness, owner, meta, fixture, original, producer, candidate, responses: ports.responses };
}

/** produce a concluded singleton review and its approved disposition */
export async function storedSingletonApproval() {
  const harness = createReviewHarness();
  await harness.seedProject(repositoryId);
  const { reference: { owner } } = await harness.seedMeta("example");
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a design-unit generation");
  const { headSha } = createLocalReviewPreparationFixture().changeSetTarget;
  const { producer } = await approveLocalReview(harness, owner, { vehicle: { kind: "work-unit", identity: owner.name },
    lineage: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: owner.uid, headSha } });
  return { harness, owner, producer };
}

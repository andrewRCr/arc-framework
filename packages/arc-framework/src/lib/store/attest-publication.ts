/** Expected-version publication of one native Candidate, boundary, and metadata orientation. */
import type { AttestContext } from "../work-unit/verbs/attest.js";
import type { PublishedIntegrationBoundaryLocus } from "../../scripts/review-gate/policy/integration-boundary-locus.js";
import type { Store } from "./contract.js";
import type { StoreRecord } from "./read.js";
import type { StoreResult } from "./refusal.js";
import { readLifecycleMetaFields, recordPut, workUnitMetaPath, batchLifecycleWrites } from "./lifecycle-write.js";
import { writeMetaCurrentWorkflow, writeMetaNextAction } from "./kinds/meta/writers.js";
import { prepareCandidateRecordPut } from "./kinds/review/candidate/access.js";
import { prepareSubmissionBoundaryPut } from "./kinds/review/integration-boundary/access.js";
import type { RecordObservation } from "./write.js";
import { FrontlineReviewWorkError } from "./kinds/review/stored-frontline.js";

type Publication = Parameters<AttestContext["publish"]>[0];
type PublishedAttestation = Awaited<ReturnType<AttestContext["publish"]>>;

function isFrontlineAction(action: PublishedIntegrationBoundaryLocus["nextAction"]): boolean {
  if (action.kind === "run-convergence-verification") return isFrontlineAction(action.postAttestContinuation.nextAction);
  // The stored reader admits typed resolver requests only for the frontline resolver.
  return action.kind === "continue-pre-publication-review"
    && (action.request !== undefined || action.responseSource?.kind === "frontline");
}

/** Refuse a selected boundary carrying forward retired review work before attestation publishes it. */
export function assertAttestableBoundary(boundary: PublishedIntegrationBoundaryLocus): void {
  if (isFrontlineAction(boundary.nextAction)
    || ("postAttestContinuation" in boundary && boundary.postAttestContinuation !== undefined
      && isFrontlineAction(boundary.postAttestContinuation.nextAction))) {
    throw new FrontlineReviewWorkError("unit");
  }
}
/** Exact record bases and the caller's selected publication continuation. */
export interface StoredAttestationInput {
  cwd: string;
  store: Store;
  primary: StoreRecord;
  taskListObservation: RecordObservation;
  publication: Publication;
  boundary: PublishedIntegrationBoundaryLocus;
  expectedBoundaryVersion: string | null;
  boundaryMatches: boolean;
  nextAction: string;
}
/** Persist a native attestation while retaining every metadata field outside its orientation. */
export async function writeStoredAttestation(input: StoredAttestationInput): Promise<StoreResult<PublishedAttestation>> {
  const { store, primary, publication, boundary } = input;
  const fields = readLifecycleMetaFields(primary);
  if (fields.status === "refused") return fields;
  let content = primary.content;
  if (!publication.repairCurrent || fields.result.currentWorkflow !== publication.currentWorkflow) {
    content = writeMetaCurrentWorkflow(content, publication.currentWorkflow);
  }
  if (!publication.repairCurrent || !input.boundaryMatches || fields.result.nextAction === null) {
    content = writeMetaNextAction(content, input.nextAction);
  }
  const writes = [prepareCandidateRecordPut(publication.name, publication.record, publication.expectedRecordVersion, primary.reference.owner),
    prepareSubmissionBoundaryPut(boundary, input.expectedBoundaryVersion, primary.reference.owner), recordPut(primary, { content })];
  const metaPath = await workUnitMetaPath(input.cwd, primary);
  const written = await batchLifecycleWrites(store, writes, { verb: "attest", lifecycleAction: "attest" }, [input.taskListObservation]);
  if (written.status === "refused") return written;
  return { status: "ok", result: { metaPath, locus: boundary } };
}

/** Replay completed local admissions directly from their immutable native outcomes. */
import { canonicalize } from "../../../lib/kernel/index.js";
import { validateReviewReceipt } from "../core/gate-contract-v2.js";
import { LocalPrepareEnvelopeSchema } from "../core/review-command-envelope.js";
import type { LaneProgressState } from "../core/operation-state-schema.js";
import { reviewOutcomeLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";
import { reviewFactListingError } from "../../../lib/store/kinds/review/fact-access.js";
import type { ReviewOutcomePort } from "../core/ports.js";
import type { LocalPrepareDependencies, LocalPrepareRequest } from "./local-prepare.js";
import type { StablePendingReplayContext } from "./local-pending-replay.js";
import { LocalPrepareCommandError } from "./local-prepare-error.js";
import { confirmReservedLocalReplay } from "./local-reserved-obligation.js";
import { bindEndedLocalReview } from "./local-outcome-source.js";
import { localAttemptCoverageAdmission } from "../policy/local-review-coverage-selection.js";
import { projectDeliveryLocalReviewAdmissionIdentity } from "../policy/delivery-local-review-admission.js";
import type { z } from "zod";
import { readLocalAttemptLaunch } from "./local-launch-admission.js";

/** Preserve the admitted target, scope, pass, and reservation without recreating execution state. */
export async function replayCompletedNativeLocalAdmission(input: StablePendingReplayContext & {
  dependencies: LocalPrepareDependencies; outcomes: ReviewOutcomePort; persistedVersion: number;
}, attempt: LaneProgressState["attempts"][number]): Promise<z.infer<typeof LocalPrepareEnvelopeSchema> | null> {
  const stored = await input.outcomes.read(attempt.attemptId);
  const outcome = stored?.value, local = outcome?.local, binding = attempt.local;
  if (stored === null || outcome === undefined || local === undefined || binding === undefined
    || outcome.requirement === undefined || local.receipt === undefined
    || outcome.attemptId !== attempt.attemptId || local.operationId !== binding.operationId
    || local.requestId !== binding.requestId || canonicalize(outcome.target) !== canonicalize(input.target)
    || local.scopeMode !== binding.scopeMode || local.scopeMode !== input.scopeMode
    || outcome.logicalPass !== attempt.logicalPass || outcome.retryGeneration !== attempt.retryGeneration
    || canonicalize(localAttemptCoverageAdmission(local)) !== canonicalize(input.coverageAdmission)
    || canonicalize(outcome.lineage) !== canonicalize(input.lineage)
    || canonicalize(projectDeliveryLocalReviewAdmissionIdentity(local.deliveryAdmission))
      !== canonicalize(projectDeliveryLocalReviewAdmissionIdentity(input.request.deliveryAdmission))) {
    throw new LocalPrepareCommandError("local completed admission does not match its outcome");
  }
  const replay = bindEndedLocalReview(stored, local, input.dependencies,
    () => new LocalPrepareCommandError("local review source reference mismatch"));
  await confirmReservedLocalReplay({ request: input.request, state: { ...local, requirement: outcome.requirement },
    lineage: input.lineage, dependencies: input.dependencies });
  const receipt = validateReviewReceipt(outcome.target, outcome.requirement, local.request, local.receipt);
  await replay.readRetainedSource();
  const launch = await readLocalAttemptLaunch(input, attempt), codeRead = launch?.codeRead;
  if (codeRead?.orderedRead == null && receipt.result === "clean" && outcome.requirement.retrigger === "full-final"
    && local.requestedCoverage === "incremental"
    && input.request.coverageAdmission === undefined && input.request.deliveryAdmission === undefined) return null;
  await input.dependencies.act?.enter(launch?.id);
  return LocalPrepareEnvelopeSchema.parse({ schemaVersion: 1, mode: "review-local-prepare", diagnostics: [],
    state: "review-complete", nextAction: "reduce", payload: { operationId: outcome.attemptId,
      persistedVersion: input.persistedVersion, target: outcome.target,
      operationRef: replay.operationRef, ...(codeRead?.orderedRead == null ? {} : { readInput: codeRead.orderedRead.input }) } });
}

/** resolve an exact launch's immutable result before attempting to reopen execution or observe a new base */
export async function replayEndedLocalLaunch(request: LocalPrepareRequest,
  dependencies: LocalPrepareDependencies): Promise<z.infer<typeof LocalPrepareEnvelopeSchema> | null> {
  if (request.launchReplay === undefined || dependencies.outcomes === undefined) return null;
  const listing = await dependencies.outcomes.list();
  if (listing.status !== "complete") throw reviewFactListingError(listing);
  const { id, codeRead } = request.launchReplay;
  const matches = listing.records.filter(record => reviewOutcomeLaunchRequestId(record.value) === codeRead.requestId);
  if (matches.length > 1) throw new LocalPrepareCommandError("multiple outcomes match this local launch request");
  const stored = matches[0];
  if (stored === undefined) return null;
  const { value } = stored;
  if (value.local?.receipt === undefined || value.requirement === undefined
    || (value.outcome !== "clean" && value.outcome !== "findings")) {
    throw new LocalPrepareCommandError(`this launch's local request ${value.attemptId} already ended with ${value.outcome}; `
      + "name the failed launch in retryOfLaunchId with a new launch to retry its terms, or launch a fresh review");
  }
  validateReviewReceipt(value.target, value.requirement, value.local.request, value.local.receipt);
  const replay = bindEndedLocalReview(stored, value.local, dependencies,
    () => new LocalPrepareCommandError("local review source reference mismatch"));
  await replay.readRetainedSource();
  await dependencies.act?.enter(id);
  const { version } = await dependencies.operationStore.readOperation(value.attemptId);
  return LocalPrepareEnvelopeSchema.parse({ schemaVersion: 1, mode: "review-local-prepare", diagnostics: [],
    state: "review-complete", nextAction: "reduce", payload: { operationId: value.attemptId,
      persistedVersion: version, target: value.target, operationRef: replay.operationRef,
      ...(codeRead.orderedRead === null ? {} : { readInput: codeRead.orderedRead.input }) } });
}

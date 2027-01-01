/** present and answer the attestation boundary's exact separation-failure stop */
import { z } from "zod";
import { AutonomyGenerationShape } from "../core/run-fields.js";
import { canonicalDigest } from "../../../lib/kernel/index.js";
import { activeReviewLaunches, listLiveReviewLaunches } from "../../../lib/store/kinds/review/launch/access.js";
import { reviewLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";
import { SeparationAcceptanceSchema } from "../core/evaluator-disclosure.js";
import type { LocalAttestEnvelopeSchema } from "../core/review-command-envelope.js";
import { requireCurrentReviewAsk, ReviewAskIdentityShape } from "../core/review-response-ask.js";
import { ReviewReportInputError } from "../core/review-report-inputs.js";
import { RespondSeparationEnvelopeSchema } from "../review-respond-envelope.js";
import { retainReviewOperationReference } from "./continuation-invocation.js";
import { RespondFixRoundRequestSchema } from "./respond-fix-round.js";
import { resolveReviewInvocation, type ReviewInvocationInput } from "./invocation.js";
import { attestLocalReviewCommand, inspectLocalAttestStop, LocalAttestRequestSchema,
  type LocalAttestDependencies } from "./local-attest-command.js";
import { createLocalAttestDependencies } from "./local-attest-composition.js";
import { LocalPrepareRequestSchema, type LocalPrepareRequest } from "./local-prepare.js";
import { resolveLocalReviewAttestInvocation } from "./local-review-invocation.js";
import { RespondCriteriaRequestSchema } from "./criteria-response.js";
import { RespondRequestSchema } from "./respond-command.js";
import { SHOW_REPORT_WHOLE } from "./response-report.js";

export const RespondSeparationRequestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  ...AutonomyGenerationShape,
  pendingLocalAttestation: LocalAttestRequestSchema,
  separationReply: z.discriminatedUnion("action", [
    z.strictObject({ ...ReviewAskIdentityShape, action: z.literal("accept"),
      acceptedBy: SeparationAcceptanceSchema.shape.acceptedBy, acceptedAt: SeparationAcceptanceSchema.shape.acceptedAt }),
    z.strictObject({ ...ReviewAskIdentityShape, action: z.literal("rerun"), prepareRequest: LocalPrepareRequestSchema }),
  ]).optional(),
});
export type RespondSeparationRequest = z.infer<typeof RespondSeparationRequestSchema>;
export const ReviewRespondCommandRequestSchema = z.union([RespondRequestSchema, RespondSeparationRequestSchema, RespondCriteriaRequestSchema,
  RespondFixRoundRequestSchema]);

type Attest = (request: z.infer<typeof LocalAttestRequestSchema>, mode: "inspect" | "record") =>
  Promise<z.infer<typeof LocalAttestEnvelopeSchema>>;

async function respondToSeparation(request: RespondSeparationRequest, ports: {
  attest: Attest; rerun(operationId: string, request: LocalPrepareRequest): Promise<LocalPrepareRequest>;
}):
Promise<z.infer<typeof RespondSeparationEnvelopeSchema>> {
  const { pendingLocalAttestation, separationReply } = request;
  const stop = await ports.attest(pendingLocalAttestation, "inspect");
  if (stop.state !== "separation-failure") {
    const condition = "condition" in stop.payload ? stop.payload.condition : `Attest returned ${stop.state}.`;
    throw new ReviewReportInputError(`${condition} Follow arc review local attest's remedy; only the exact separation failure can be accepted here.`);
  }
  const { operationId, operationRef, resultDigest, disclosureLine, condition, continuations } = stop.payload;
  const reference = canonicalDigest({ domain: "arc.review.separation-ask/v1", operationId, operationRef: operationRef ?? null });
  const revision = canonicalDigest({ domain: "arc.review.separation-revision/v1", reference, resultDigest, disclosureLine, condition, continuations });
  const ask = { reference, revision };
  const header = { schemaVersion: 1, mode: "review-respond", diagnostics: [] };
  if (separationReply === undefined) {
    const dispositionReportText = [disclosureLine, condition,
      "**Decisions**\n- Accept this result or rerun the review with an independent evaluator."].join("\n\n");
    return RespondSeparationEnvelopeSchema.parse({ ...header, state: "separation-failure", nextAction: "accept-or-rerun",
      payload: { ask, stop, showReportWhole: SHOW_REPORT_WHOLE, dispositionReportText } });
  }
  requireCurrentReviewAsk(ask, separationReply);
  if (separationReply.action === "rerun") {
    const prepareInput = await ports.rerun(operationId, separationReply.prepareRequest);
    return RespondSeparationEnvelopeSchema.parse({ ...header, state: "rerun-local-review", nextAction: "prepare-local-review",
      payload: { ask, operationId, prepareInput } });
  }
  const { acceptedAt, acceptedBy } = separationReply;
  const attestation = await ports.attest({ ...pendingLocalAttestation, acceptance: { resultDigest, acceptedAt, acceptedBy } }, "record");
  if (attestation.state !== "attested-current") {
    throw new ReviewReportInputError(`Attest returned ${attestation.state} after the reply. Run arc review local resume for operation `
      + `${operationId} and follow its continuation.`);
  }
  return RespondSeparationEnvelopeSchema.parse({ ...header, state: "local-result-accepted", nextAction: "reduce",
    payload: { ask, attestation } });
}

async function readRerunLaunch(options: ReviewInvocationInput, operations: LocalAttestDependencies["operationStore"], operationId: string) {
  const { store, reads, workItem } = resolveReviewInvocation(options);
  const readOperation = () => operations.readOperation(operationId);
  const { state } = await (reads?.withLiveReads(readOperation) ?? readOperation());
  if (workItem === undefined || state?.kind !== "local-review" || state.operationId !== operationId) return undefined;
  const requestId = reviewLaunchRequestId({ kind: "local", operationId, evaluatorRequestId: state.requestId,
    logicalPass: state.logicalPass, retryGeneration: state.retryGeneration });
  const launches = activeReviewLaunches((await listLiveReviewLaunches(reads?.live ?? store, workItem)).map(record => record.value));
  return launches.find(launch => launch.repositoryId === state.repositoryId && launch.codeRead?.requestId === requestId)?.id;
}

/** re-observe the failure and bind the reply to its own operation and current launch */
export async function executeResponseSeparation(request: RespondSeparationRequest, options: ReviewInvocationInput):
Promise<z.infer<typeof RespondSeparationEnvelopeSchema>> {
  const input = await resolveLocalReviewAttestInvocation(options, request.pendingLocalAttestation);
  const dependencies = createLocalAttestDependencies(input);
  return respondToSeparation(request, {
    attest: async (attestation, mode) => retainReviewOperationReference(input,
      await (mode === "inspect" ? inspectLocalAttestStop(attestation, dependencies) : attestLocalReviewCommand(attestation, dependencies))),
    rerun: async (operationId, prepare) => {
      const launchId = await readRerunLaunch(input, dependencies.operationStore, operationId);
      if (launchId === undefined) {
        throw new ReviewReportInputError(`The active launch for local operation ${operationId} is unavailable. `
          + "Run arc review local resume with its prepared operation reference and follow the returned action.");
      }
      const { launch, retryOfLaunchId, ...selectors } = prepare;
      void launch; void retryOfLaunchId;
      return { ...selectors, launchId };
    },
  });
}

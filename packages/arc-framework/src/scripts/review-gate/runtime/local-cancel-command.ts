/** Cancel one local dispatch while retaining its immutable request and unmet review obligation. */

import { z } from "zod";
import { AutonomyGenerationShape } from "../core/run-fields.js";
import { ReviewIdentifierSchema } from "../core/gate-contract-v2-schema.js";
import { LocalCancelEnvelopeSchema } from "../core/local-cancel-envelope.js";
import { assertLocalReviewClaimBinding } from "../core/local-operation.js";
import { bindNativeReviewOperationReference, NativeReviewOperationRefSchema, nativeReviewOperationReferenceMatches } from "../core/review-operation-reference.js";
import type { ForwardReviewReceiptStore, ReviewDecisionPort, ReviewOperationStateStore, ReviewOutcomePort, StoredReviewFact } from "../core/ports.js";
import { readAdmittedLocalLaneAttempt, recordLaneAttempt } from "../lane-progress.js";
import type { ReviewOutcome } from "../../../lib/store/kinds/review/outcome/schema.js";
import { cancelledLocalOutcome, finishLocalCancellation, localCancellationDecision } from "../../../lib/store/kinds/review/decision/local-cancellation.js";
import { readLocalReviewReceipts } from "./local-outcome-receipts.js";

export const LocalCancelRequestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  ...AutonomyGenerationShape,
  operationId: ReviewIdentifierSchema,
  operationRef: NativeReviewOperationRefSchema.optional(),
}).refine(request => request.operationRef === undefined
  || nativeReviewOperationReferenceMatches(request.operationRef, request.operationId),
{ path: ["operationRef"], message: "reference must match the requested operation" });

export interface LocalCancelDependencies {
  withLocalReviewLock<T>(action: () => Promise<T>): Promise<T>;
  operationStore: ReviewOperationStateStore;
  receiptStore: Pick<ForwardReviewReceiptStore, "readReceipts">;
  outcomes?: ReviewOutcomePort;
  decisions?: ReviewDecisionPort;
  releaseCancelledMaterialization?(operationId: string): Promise<"released" | "retained">;
  releaseMaterialization(operationId: string): Promise<void>;
  now(): string;
}

/** Stable durable-state failure at the local cancellation boundary. */
export class LocalCancelCommandError extends Error {
  readonly code = "corrupt-state" as const;

  constructor(message: string) {
    super(message);
    this.name = "LocalCancelCommandError";
  }
}

type CancellationProgress = {
  outcome: "recorded" | "already-ended";
  sourceRelease: "released" | "retained" | "retry-cancel";
  releaseRemedy?: string;
};

async function releaseCancelledSource(dependencies: LocalCancelDependencies, operationId: string,
  outcome: CancellationProgress["outcome"]): Promise<CancellationProgress> {
  try {
    if (dependencies.releaseCancelledMaterialization !== undefined) {
      return { outcome, sourceRelease: await dependencies.releaseCancelledMaterialization(operationId) };
    }
    await dependencies.releaseMaterialization(operationId);
    return { outcome, sourceRelease: "released" };
  } catch (error) {
    return { outcome, sourceRelease: "retry-cancel", releaseRemedy: `${finishLocalCancellation(operationId)} ${String(error)}` };
  }
}

async function replayEndedLocalCancel(stored: StoredReviewFact<ReviewOutcome>, local: NonNullable<ReviewOutcome["local"]>,
  dependencies: LocalCancelDependencies) {
  const outcome = stored.value;
  assertLocalReviewClaimBinding(local);
  const operationRef = bindNativeReviewOperationReference({ operationId: outcome.attemptId,
    repositoryId: outcome.target.repositoryId, workItem: stored.reference.owner });
  if (await cancelledLocalOutcome(dependencies.decisions, outcome)) {
    return { cancelled: true, operationRef,
      progress: await releaseCancelledSource(dependencies, outcome.attemptId, "already-ended") };
  }
  if (local.receipt === undefined && outcome.outcome === "terminal-failure") {
    await dependencies.releaseMaterialization(outcome.attemptId);
  }
  return { cancelled: false, operationRef };
}

async function writeCancellationStep<T>(operationId: string, step: string, write: () => Promise<T>): Promise<T> {
  try {
    return await write();
  } catch (error) {
    throw new LocalCancelCommandError(`Cancellation could not finish writing its ${step} for ${operationId}. ${String(error)}. `
      + "Run arc review local cancel again for this operation.");
  }
}

/** End a pending dispatch without an evaluator result, receipt, or consumed review pass. */
export async function cancelLocalReviewCommand(
  requestInput: unknown,
  dependencies: LocalCancelDependencies,
): Promise<z.infer<typeof LocalCancelEnvelopeSchema>> {
  const request = LocalCancelRequestSchema.parse(requestInput);
  return dependencies.withLocalReviewLock(async () => {
    const persisted = await dependencies.operationStore.readOperation(request.operationId);
    const envelope = (cancelled: boolean, operationRef?: string, progress?: CancellationProgress) => LocalCancelEnvelopeSchema.parse({
      schemaVersion: 1,
      mode: "review-local-cancel",
      diagnostics: [],
      state: cancelled ? "cancelled" : "terminal-operation",
      nextAction: progress?.sourceRelease === "retry-cancel" ? "finish-cancel" : cancelled ? "rerun-review" : "resume-review",
      payload: { operationId: request.operationId, persistedVersion: persisted.version,
        ...(operationRef === undefined ? {} : { operationRef }), ...progress },
    });
    const stored = await dependencies.outcomes?.read(request.operationId);
    if (stored?.value.local !== undefined) {
      const replayed = await replayEndedLocalCancel(stored, stored.value.local, dependencies);
      return envelope(replayed.cancelled, replayed.operationRef, replayed.progress);
    }
    if (persisted.state === null || persisted.state.kind !== "local-review"
      || persisted.state.operationId !== request.operationId) {
      throw new LocalCancelCommandError("local review operation is unavailable");
    }
    const state = persisted.state;
    assertLocalReviewClaimBinding(state);
    const attempt = await readAdmittedLocalLaneAttempt(dependencies.operationStore, state);
    if (attempt === null) {
      throw new LocalCancelCommandError("local review operation is not durably admitted");
    }
    const ledger = await readLocalReviewReceipts(dependencies, state.targetId);
    const receipts = ledger.receipts.filter((receipt) => receipt.requestId === state.requestId);
    if (receipts.length > 1) {
      throw new LocalCancelCommandError("local review operation has multiple terminal receipts");
    }
    if (receipts.length !== 0 || attempt.outcome !== "pending") {
      // A retry also finishes cleanup if the earlier terminal write outlived its release.
      if (receipts.length === 0 && attempt.outcome === "terminal-failure") {
        await dependencies.releaseMaterialization(state.operationId);
      }
      return envelope(false);
    }
    const marked = dependencies.decisions !== undefined && state.vehicle.kind !== "delivery-member";
    if (marked) await writeCancellationStep(state.operationId, "mark",
      async () => dependencies.decisions?.create(localCancellationDecision(state, dependencies.now())));
    const writeOutcome = () => recordLaneAttempt(dependencies.operationStore, {
      lane: "standard",
      repositoryId: state.repositoryId,
      changeRequestId: null,
      headSha: state.target.headSha,
      lineage: state.lineage,
      logicalPass: state.logicalPass,
      retryGeneration: state.retryGeneration,
      attemptId: state.operationId,
      sourceId: state.laneSourceId,
      outcome: "terminal-failure",
      consumedPass: false,
      localOutcome: { state },
      local: attempt.local,
      now: dependencies.now(),
      advancePendingAttempt: true,
    });
    if (marked) {
      await writeCancellationStep(state.operationId, "outcome", writeOutcome);
      return envelope(true, undefined, await releaseCancelledSource(dependencies, state.operationId, "recorded"));
    }
    await writeOutcome();
    await dependencies.releaseMaterialization(state.operationId);
    return envelope(true);
  });
}

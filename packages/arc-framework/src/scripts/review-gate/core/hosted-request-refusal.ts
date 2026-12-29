/** machine-readable exits for hosted admission refusals */
import { finishLocalCancellation } from "../../../lib/store/kinds/review/decision/local-cancellation.js";
import { z } from "zod";
import { pendingReviewPassRemedy } from "./review-pass-allocation.js";
import { CanonicalDigestSchema } from "../../../lib/kernel/index.js";
import { SpineRemedySchema } from "../../integration/spine-refusal.js";
import { GitObjectIdSchema, ReviewIdentifierSchema } from "./gate-contract-v2-schema.js";

const header = {
  schemaVersion: z.literal(1),
  mode: z.literal("review-hosted-request"),
  diagnostics: z.tuple([]),
  error: z.strictObject({ code: z.literal("invalid-input"), message: z.string().min(1) }),
};
const retry = z.strictObject({ kind: z.literal("retry"), command: SpineRemedySchema });
const reconcile = z.strictObject({ kind: z.literal("reconcile-base"), base: ReviewIdentifierSchema,
  baseTipSha: GitObjectIdSchema, command: SpineRemedySchema });
const confirm = z.strictObject({ kind: z.literal("confirm-branch-base"), command: SpineRemedySchema });
const restore = z.strictObject({ kind: z.literal("restore-admitted-base"), base: ReviewIdentifierSchema });

export const HostedRequestRefusalSchema = z.discriminatedUnion("reason", [
  z.strictObject({ ...header, reason: z.literal("local-review-pending"), operationId: ReviewIdentifierSchema,
    requestId: CanonicalDigestSchema, exits: z.union([
      z.tuple([z.strictObject({ kind: z.literal("attest") }), z.strictObject({ kind: z.literal("cancel") })]),
      z.tuple([z.strictObject({ kind: z.literal("cancel") })]),
    ]) }),
  z.strictObject({ ...header, reason: z.literal("observation-unavailable"), exits: z.tuple([retry]) }),
  z.strictObject({ ...header, reason: z.literal("ambiguous-merge-base"), exits: z.tuple([reconcile]) }),
  z.strictObject({ ...header, reason: z.literal("base-unrelated"), exits: z.tuple([confirm]) }),
  z.strictObject({ ...header, reason: z.literal("base-mismatch"), exits: z.tuple([restore]) }),
  z.strictObject({ ...header, reason: z.literal("earlier-coverage-changed"), exits: z.union([
    z.tuple([z.strictObject({ kind: z.literal("local-read") }), z.strictObject({ kind: z.literal("accepted-stop") })]),
    z.tuple([z.strictObject({ kind: z.literal("accepted-stop") })]),
  ]) }),
]);

/** retain the local request that currently holds hosted admission */
export class HostedPendingLocalReviewError extends Error {
  constructor(readonly operationId: string, readonly requestId: string, operationRef?: string, readonly markedCancelled = false) {
    super(markedCancelled ? finishLocalCancellation(operationId) : operationRef === undefined
      ? `Local review operation ${operationId} (request ${requestId}) holds the lane. Attest it or cancel it before requesting a hosted read.`
      : pendingReviewPassRemedy({ pendingOperationId: operationId, pendingOperationRef: operationRef, pendingLocalRequestId: requestId }));
  }
}

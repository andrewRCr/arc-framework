/** public result contract shared by Errand open, materialize, and link */

import { z } from "zod";

import { StartApprovalSchema, UnusedApprovalSchema } from "../autonomy/start-result.js";
import type { EntryRefusal } from "../inbox/left-entry.js";
import { ErrandOfferSchema } from "../inbox/offer-reference.js";
import { SlugSchema } from "../kernel/index.js";
import {
  LocusIdentityV1Schema,
} from "../locus/schema/index.js";
import {
  LocusAbsolutePathSchema,
  LocusDigestSchema,
  LocusOpaqueTextSchema,
  LocusTokenSchema,
} from "../locus/schema/limits.js";
import { ErrandEntryRefusalSchema, ErrandErrorCodeSchema, ErrandRefusalReasonSchema, errandEntryRefusalFields } from "./result-common.js";

export const ErrandOperationSchema = z.enum(["errand-open", "errand-materialize", "errand-link"]);

const common = {
  operation: ErrandOperationSchema,
  recommendedPromptText: LocusOpaqueTextSchema,
};

const success = {
  ...common,
  allocation: z.strictObject({
    kind: z.enum(["primary", "spawned"]),
    checkoutPath: LocusAbsolutePathSchema,
  }).nullable(),
  subject: z.strictObject({
    kind: z.literal("errand"),
    key: SlugSchema,
    claimId: LocusTokenSchema.nullable(),
  }),
  parentCheckoutPath: LocusAbsolutePathSchema.optional(),
  identity: LocusIdentityV1Schema.nullable(),
  originEntry: LocusOpaqueTextSchema.nullable(),
  originEntrySourceDigest: LocusDigestSchema.nullable(),
  nextOffer: ErrandOfferSchema.nullable(),
  /** what became of the approval that a start's entry had; absent where it had none */
  approval: StartApprovalSchema.optional(),
};

const entryRecovery = z.discriminatedUnion("disposition", [
  z.strictObject({ entry: z.string(), disposition: z.literal("returned"), leftQueue: z.boolean() }),
  z.strictObject({ entry: z.string(), disposition: z.literal("retained"), errand: SlugSchema,
    residue: z.string().optional(), returnRefusal: z.strictObject({ reason: z.string(), condition: z.string(),
      foundVersion: z.string().optional() }).optional() }),
]).optional();

const ordinaryResult = z.discriminatedUnion("outcome", [
  z.strictObject({ outcome: z.enum(["applied", "idempotent"]), ...success }),
  z.strictObject({ outcome: z.literal("refused"), ...common, reason: ErrandRefusalReasonSchema, entryRecovery }),
  z.strictObject({
    outcome: z.literal("error"),
    ...common,
    entryRecovery,
    error: z.strictObject({ code: ErrandErrorCodeSchema, message: LocusOpaqueTextSchema }),
  }),
]);
export const ErrandOperationResultSchema = z.union([
  ordinaryResult,
  ErrandEntryRefusalSchema.extend({ ...common, outcome: z.literal("refused"),
    /** the approval that a start with nobody asked could not use, with what the person is asked; absent for any other refusal */
    approval: UnusedApprovalSchema.optional() }),
]).superRefine((value, context) => {
  if (value.outcome !== "applied" && value.outcome !== "idempotent") return;
  if (value.operation === "errand-link") {
    if (value.allocation !== null) {
      context.addIssue({ code: "custom", path: ["allocation"], message: "Link success has no allocation" });
    }
    if (value.parentCheckoutPath !== undefined) {
      context.addIssue({
        code: "custom",
        path: ["parentCheckoutPath"],
        message: "Link success has no parent checkout",
      });
    }
    return;
  }
  if (value.allocation === null) {
    context.addIssue({ code: "custom", path: ["allocation"], message: "Allocation success requires a checkout" });
  }
});

export type ErrandOperation = z.infer<typeof ErrandOperationSchema>;
export type ErrandOperationResult = z.infer<typeof ErrandOperationResultSchema>;

/** validate one final Errand operation result at its producer boundary */
export function createErrandOperationResult(
  value: z.input<typeof ErrandOperationResultSchema>,
): ErrandOperationResult {
  return ErrandOperationResultSchema.parse(value);
}

/** validate a start or link's entry refusal with its exact inbox evidence */
export function createErrandEntryRefusalResult(operation: "errand-open" | "errand-link", refusal: EntryRefusal): ErrandOperationResult {
  return createErrandOperationResult({ outcome: "refused", operation, ...errandEntryRefusalFields(refusal) });
}

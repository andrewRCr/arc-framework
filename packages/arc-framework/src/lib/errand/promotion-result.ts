/** public result contract for exact-generation Errand promotion */

import { z } from "zod";

import { SlugSchema } from "../kernel/index.js";
import {
  LocusAbsolutePathSchema,
  LocusDigestSchema,
  LocusOpaqueTextSchema,
  LocusTokenSchema,
} from "../locus/schema/index.js";
import { ErrandTerminalGenerationSchema } from "./terminal-result.js";
import { ErrandErrorCodeSchema, ErrandRefusalReasonSchema } from "./result-common.js";

const FixIdsSchema = z.array(z.string().min(1));
export const PromotionFixSelectionSchema = z.strictObject({ keptFixes: FixIdsSchema, withdrawnFixes: FixIdsSchema });
export type PromotionFixSelection = z.infer<typeof PromotionFixSelectionSchema>;
export const PromotionOutstandingFixSchema = z.strictObject({
  id: z.string().min(1), title: z.string().nullable(), location: z.string().min(1),
  read: z.strictObject({ kind: z.literal("code"), producerId: z.string().min(1) }),
});
export type PromotionOutstandingFix = z.infer<typeof PromotionOutstandingFixSchema>;

const operation = z.literal("errand-promote");
const subject = z.strictObject({
  kind: z.literal("errand"),
  slug: SlugSchema,
  claimId: LocusTokenSchema,
});
const common = {
  operation,
  recommendedPromptText: LocusOpaqueTextSchema,
};
const exact = {
  ...common,
  subject,
  generation: ErrandTerminalGenerationSchema,
  branch: LocusOpaqueTextSchema,
  metaPath: LocusOpaqueTextSchema,
  checkoutPath: LocusAbsolutePathSchema,
  allocation: z.enum(["primary", "spawned"]),
  parentCheckoutPath: LocusAbsolutePathSchema.nullable(),
};
const settlement = z.union([
  z.strictObject({
    state: z.literal("commit-required"),
    identity: z.literal("retained"),
    originEntry: LocusOpaqueTextSchema.nullable(),
    originEntrySourceDigest: LocusDigestSchema.nullable(),
  }),
  z.strictObject({
    state: z.literal("settled"),
    identity: z.literal("retired"),
    originEntry: z.null(),
    originEntrySourceDigest: z.null(),
  }),
]);
const refusalReason = ErrandRefusalReasonSchema;

export const ErrandPromotionResultSchema = z.union([
  z.strictObject({ outcome: z.enum(["applied", "idempotent"]), ...exact, settlement, ...PromotionFixSelectionSchema.shape,
    closedChangeRequest: z.strictObject({ number: z.number().int().positive(), url: z.url() }).nullable(),
  }),
  z.strictObject({
    outcome: z.literal("confirmation-required"),
    ...common,
    subject,
    checkoutPath: LocusAbsolutePathSchema.nullable(),
    generation: ErrandTerminalGenerationSchema,
    destructiveEffect: LocusOpaqueTextSchema,
  }),
  z.strictObject({
    outcome: z.literal("refused"),
    ...common,
    subject: subject.nullable(),
    checkoutPath: LocusAbsolutePathSchema.nullable(),
    generation: ErrandTerminalGenerationSchema.nullable(),
    reason: refusalReason,
    outstandingFixes: z.array(PromotionOutstandingFixSchema).optional(),
  }),
  z.strictObject({
    outcome: z.literal("error"),
    ...common,
    subject: subject.nullable(),
    checkoutPath: LocusAbsolutePathSchema.nullable(),
    generation: ErrandTerminalGenerationSchema.nullable(),
    error: z.strictObject({ code: ErrandErrorCodeSchema, message: LocusOpaqueTextSchema }),
  }),
]);

export type ErrandPromotionResult = z.infer<typeof ErrandPromotionResultSchema>;

/**
 * validate one complete promotion result at its producer boundary
 *
 * @param value - candidate promotion result
 * @returns the strict public promotion result
 */
export function createErrandPromotionResult(
  value: z.input<typeof ErrandPromotionResultSchema>,
): ErrandPromotionResult {
  return ErrandPromotionResultSchema.parse(value);
}

/** shared refusal and error vocabulary for Errand command results */

import { z } from "zod";
import type { EntryRefusal } from "../inbox/left-entry.js";
import { ErrandOfferSchema } from "../inbox/offer-reference.js";
import { RoutingListSchema } from "../store/kinds/routing-receipt.js";
import { renderExplained } from "../store/pull-consumption.js";
import { RemedySchema } from "../store/refusal.js";

export const ErrandResultOperationSchema = z.enum([
  "errand-open",
  "errand-link",
  "errand-leave",
  "errand-close",
  "errand-abandon",
  "errand-materialize",
  "errand-promote",
]);

export const ErrandRefusalReasonSchema = z.enum([
  "primary-occupied",
  "primary-dirty",
  "primary-off-base",
  "topology-unknown",
  "duplicate-locus",
  "checkout-missing",
  "role-conflict",
  "full-protection-required",
  "remote-unreachable",
  "identity-conflict",
  "not-found",
  "change-request-open",
  "change-request-unverifiable",
  "partial-handoff-forbidden",
  "preservation-unproven",
  "inbox-link-conflict",
  "work-unit-name-taken",
  "promotion-source-invalid",
  "promotion-fix-selection-required",
  "stub-ambiguous",
  "authority-unresolved",
  "generation-mismatch",
  "store-imported",
]);

/** the structured evidence of an Errand command's entry refusal */
export const ErrandEntryRefusalSchema = z.strictObject({
  reason: z.string().min(1),
  condition: z.string().min(1),
  remedy: RemedySchema,
  foundVersion: z.string().min(1).optional(),
  home: RoutingListSchema.optional(),
  errand: z.string().min(1).optional(),
  currentOffer: ErrandOfferSchema.nullable().optional(),
});

/** say a refusal's condition and remedy, and between them the version found when neither names it */
export function explainEntryRefusal({ condition, remedy, foundVersion }: Pick<EntryRefusal, "condition" | "remedy" | "foundVersion">): string {
  const named = foundVersion === undefined || `${condition} ${remedy.text}`.includes(foundVersion);
  return renderExplained(named ? [condition] : [condition, `The version found (\`foundVersion\`) is ${foundVersion}.`], remedy);
}

/** project an inbox decision's refusal to the same fields for any Errand command */
export function errandEntryRefusalFields({ code, condition, remedy, foundVersion, home, errand, currentOffer }: EntryRefusal):
  z.infer<typeof ErrandEntryRefusalSchema> & { recommendedPromptText: string } {
  return { reason: code, condition, remedy, recommendedPromptText: explainEntryRefusal({ condition, remedy, foundVersion }),
    ...(foundVersion === undefined ? {} : { foundVersion }), ...(home === undefined ? {} : { home }),
    ...(errand === undefined ? {} : { errand }), ...(currentOffer === undefined ? {} : { currentOffer }) };
}

export const ErrandErrorStageSchema = z.enum([
  "base",
  "base-ref",
  "basis",
  "change-request",
  "cleanup",
  "config",
  "failed",
  "frame",
  "handler",
  "host",
  "inbox",
  "input",
  "occupancy",
  "preservation",
  "protection",
  "provision",
  "push",
  "recover",
  "recovery",
  "refs",
  "resume",
  "resume-proof",
  "rollback",
  "state",
  "topology",
  "transform",
  "write",
  "ancestry",
  "fetch",
  "local-branch",
  "local-head",
  "remote-head",
  "identity",
  "identity-basis",
  "identity-cleanup",
  "identity-fetch",
  "identity-push",
  "identity-read",
  "identity-retire",
  "identity-transform",
  "identity-write",
  "pause-ancestry",
  "pause-cleanup",
  "pause-fetch",
  "pause-local-head",
  "pause-remote-head",
]);

export type ErrandErrorStage = z.infer<typeof ErrandErrorStageSchema>;
export type ErrandErrorCode = `locus.${z.infer<typeof ErrandResultOperationSchema>}.${ErrandErrorStage}`;

/** compose the stable public error code for one Errand operation stage */
export function errandErrorCode(
  operation: z.infer<typeof ErrandResultOperationSchema>,
  stage: ErrandErrorStage,
): ErrandErrorCode {
  return `locus.${operation}.${stage}`;
}

export const ErrandErrorCodeSchema = z.custom<ErrandErrorCode>(
  (value) => {
    if (typeof value !== "string") return false;
    const segments = value.split(".");
    return segments.length === 3
      && segments[0] === "locus"
      && ErrandResultOperationSchema.safeParse(segments[1]).success
      && ErrandErrorStageSchema.safeParse(segments[2]).success;
  },
  { error: "Error code must be `locus.<errand-operation>.<stage>`" },
);

export type ErrandRefusalReason = z.infer<typeof ErrandRefusalReasonSchema>;

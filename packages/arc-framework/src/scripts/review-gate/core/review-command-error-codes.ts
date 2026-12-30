/** Error codes shared by review commands and the pre-publication spine. */

import { z } from "zod";

export const ReviewCommandErrorCodeSchema = z.enum([
  "invalid-input",
  "project-identity-unavailable",
  "store-refused",
  "corrupt-state",
  "unexpected-failure",
]);
export type ReviewCommandErrorCode = z.infer<typeof ReviewCommandErrorCodeSchema>;

export const ReviewPrePublicationRefusalCodeSchema = z.enum([
  ...ReviewCommandErrorCodeSchema.options,
  "candidate-unexplained-delta",
  "attestation-ordering-conflict",
  "post-attest-judgment-mismatch",
  "review-in-progress",
  "review-closure-open",
  "scope-judgment-required",
  "delivery-member-local-review",
]);
export type ReviewPrePublicationRefusalCode = z.infer<typeof ReviewPrePublicationRefusalCodeSchema>;

/** Every shape the pre-publication verb refuses with, for exhaustive iteration. */
export const REVIEW_PRE_PUBLICATION_REFUSAL_CODES: readonly ReviewPrePublicationRefusalCode[] =
  ReviewPrePublicationRefusalCodeSchema.options;

/** Public boundary content versions and the backend's opaque read version. */
import { z } from "zod";
import { PublishedIntegrationBoundaryLocusSchema } from "../../../../../scripts/review-gate/policy/integration-boundary-locus.js";
import { SingletonPublicationBoundarySchema, type SingletonPublicationBoundary } from "./singleton.js";
import type { IntegrationBoundaryLocus } from "../../../../../scripts/review-gate/policy/integration-boundary-locus.js";
import type { IntegrationBoundaryLocusV2 } from "../../../../../scripts/review-gate/policy/integration-boundary-locus-v2.js";
export { IntegrationBoundaryLocusSchema, type IntegrationBoundaryLocus } from "../../../../../scripts/review-gate/policy/integration-boundary-locus.js";
export { IntegrationBoundaryLocusV2Schema, type IntegrationBoundaryLocusV2 } from "../../../../../scripts/review-gate/policy/integration-boundary-locus-v2.js";

export type ReviewIntegrationBoundary = IntegrationBoundaryLocus | IntegrationBoundaryLocusV2;
export type StoredReviewIntegrationBoundary = ReviewIntegrationBoundary | SingletonPublicationBoundary;
export const PublishedStoredReviewBoundarySchema = z.union([PublishedIntegrationBoundaryLocusSchema, SingletonPublicationBoundarySchema]);
/** A present or absent boundary paired with its backend's compare-and-swap version. */
export interface VersionedSubmissionBoundary<TBoundary extends StoredReviewIntegrationBoundary = ReviewIntegrationBoundary> {
  boundary: TBoundary | null;
  version: string | null;
}

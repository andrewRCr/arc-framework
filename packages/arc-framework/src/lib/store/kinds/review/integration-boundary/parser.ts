/** version-dispatched JSON reading for publication boundaries */
import { parseIntegrationBoundaryLocus } from "../../../../../scripts/review-gate/policy/integration-boundary-locus.js";
import { IntegrationBoundaryLocusV2Schema, type StoredReviewIntegrationBoundary } from "./schema.js";
import { SingletonPublicationBoundarySchema } from "./singleton.js";
import { z } from "zod";

/** Parse a persisted boundary under its declared format version. */
export function parseReviewIntegrationBoundary(content: string): StoredReviewIntegrationBoundary | null {
  const decoded = decodeReviewIntegrationBoundary(content);
  return decoded.success ? decoded.data : null;
}

/** decode persisted boundaries with their version-specific normalization and refusals */
export function decodeReviewIntegrationBoundary(content: string): { success: true; data: StoredReviewIntegrationBoundary } | { success: false; error: string } {
  let value: unknown;
  try { value = JSON.parse(content) as unknown; }
  catch (error) { return { success: false, error: `JSON: ${error instanceof Error ? error.message : String(error)}` }; }
  try {
    return { success: true, data: parseIntegrationBoundaryContent(value) };
  } catch (error) {
    return { success: false, error: error instanceof z.ZodError
      ? error.issues.map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`).join("; ")
      : error instanceof Error ? error.message : String(error) };
  }
}

/** parse decoded content under its own schema */
export function parseIntegrationBoundaryContent(value: unknown): StoredReviewIntegrationBoundary {
  const version = value !== null && typeof value === "object" && "schemaVersion" in value ? value.schemaVersion : undefined;
  if (version === 1) return parseIntegrationBoundaryLocus(value);
  if (version === 3) return SingletonPublicationBoundarySchema.parse(value);
  return IntegrationBoundaryLocusV2Schema.parse(value);
}

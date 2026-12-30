/** Registered input contract for exact-target review-chunking resolution. */

import { z } from "zod";

import type { KernelRegistry } from "../../../lib/kernel/index.js";
import { ReviewTargetSchema } from "./gate-contract-v2-schema.js";
import { ReviewTargetCoordinatesSchema } from "./review-target-coordinates.js";
import { ReviewLaunchBasisSchema } from "./review-launch-basis.js";
import { ReviewDifferenceInputSchema } from "../../../lib/git/review-read-input.js";

export const REVIEW_CHUNKING_RESOLVE_REQUEST_SCHEMA_ID = "review-chunking-resolve-request";

const RequiredTargetSchema = ReviewTargetCoordinatesSchema.optional().nonoptional("Target is required unless forLaunch is true.");
const ScopeSelectionSchema = z.strictObject({
  mode: z.enum(["whole-target", "chunked"]),
  target: RequiredTargetSchema,
  reviewDifference: ReviewDifferenceInputSchema.optional(),
});
const ExactReviewChunkingRequestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  target: RequiredTargetSchema,
  // the empty literal set lets the schema select this arm when the launch flag is absent
  forLaunch: z.literal([]).optional(),
  localSubject: z.enum(["index", "worktree"]).optional().describe(
    "Snapshot local content for sizing; target.headSha must be current HEAD. The returned target pins the snapshot.",
  ),
  scopeSelection: ScopeSelectionSchema.readonly().optional(),
});

/** accept exact Git coordinates, with the checkout supplying them by default for a launch */
export const ReviewChunkingResolveRequestSchema = z.discriminatedUnion("forLaunch", [
  ExactReviewChunkingRequestSchema,
  ExactReviewChunkingRequestSchema.extend({
    forLaunch: z.literal(true).describe("Capture the linked owner and artifact versions for review launch."),
    target: ReviewTargetCoordinatesSchema.optional().describe("Defaults to the committed head and configured base."),
    localSubject: z.never("Launch sizing requires the committed head without an index or worktree snapshot.").optional(),
    scopeSelection: ScopeSelectionSchema.extend({ target: ReviewTargetCoordinatesSchema.optional() }).readonly().optional(),
  }),
]);
export type ReviewChunkingResolveRequest = z.infer<typeof ReviewChunkingResolveRequestSchema>;

/** Trusted internal request after the public boundary has derived canonical targets. */
export const ReviewChunkingResolveCommandRequestSchema = z.strictObject({
  schemaVersion: z.literal(1),
  target: ReviewTargetSchema,
  launchBasis: ReviewLaunchBasisSchema.optional(),
  reviewDifference: ReviewDifferenceInputSchema.optional(),
  scopeSelection: z.strictObject({
    mode: z.enum(["whole-target", "chunked"]),
    target: ReviewTargetSchema,
    reviewDifference: ReviewDifferenceInputSchema.optional(),
  }).readonly().optional(),
});
export type ReviewChunkingResolveCommandRequest =
  z.infer<typeof ReviewChunkingResolveCommandRequestSchema>;

/** Register the strict-current review-chunking request contract. */
export function registerReviewChunkingCommandSchemas(registry: KernelRegistry): KernelRegistry {
  registry.register(ReviewChunkingResolveRequestSchema, {
    id: REVIEW_CHUNKING_RESOLVE_REQUEST_SCHEMA_ID,
    version: 1,
    migrationPosture: "strict-current", authored: "request",
  });
  return registry;
}

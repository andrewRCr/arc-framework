/** Resolve results persisted inside version-one integration boundaries. */

import { z } from "zod";
import { VerifiedTerminalReviewSignalSchema } from "../core/review-convergence.js";
import { CompletedReviewPassCountSchema, ReviewPassSchema } from "../core/review-pass.js";
import { ReviewScopeModeSchema } from "../core/review-primitives.js";
import { StoredHostedRequestEnvelopeSchema } from "../hosted/request.js";
import { ReviewPolicyTargetSchema } from "./review-additional-pass.js";
import { ReviewAttemptOutcomeSchema, ReviewAttemptSchema } from "./review-policy-attempt.js";
import { ResolvedOwnerAcceptedReviewTerminusSchema } from "./review-terminus.js";

const ReviewSourceIdSchema = z.string().regex(/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u);

const InvalidOverrideReasonSchema = z.enum([
  "target-mismatch",
  "lane-mismatch",
  "pass-count-mismatch",
  "next-pass-mismatch",
  "ceiling-not-exhausted",
  "incremental-coverage",
  "preceding-producer-mismatch",
  "pass-not-converged",
]);

const ReviewResolveHeaderShape = {
  schemaVersion: z.literal(1),
  mode: z.literal("review-resolve"),
  diagnostics: z.array(z.strictObject({
    code: z.string().min(1),
    message: z.string().min(1),
  })),
};

export const StoredReviewResolveEnvelopeSchema = z.discriminatedUnion("state", [
  z.strictObject({
    ...ReviewResolveHeaderShape,
    state: z.literal("stale-target"),
    nextAction: z.literal("select-scope"),
    payload: z.strictObject({
      lane: z.enum(["frontline", "standard"]),
      consumedPass: z.literal(false),
      selectedTarget: ReviewPolicyTargetSchema,
      currentTarget: ReviewPolicyTargetSchema,
    }),
  }),
  z.strictObject({
    ...ReviewResolveHeaderShape,
    state: z.literal("owner-accepted"),
    nextAction: z.literal("none"),
    payload: z.strictObject({
      lane: z.literal("standard"),
      scope: ReviewScopeModeSchema,
      completedPasses: CompletedReviewPassCountSchema,
      consumedPass: z.literal(false),
      attemptedSources: z.array(ReviewAttemptSchema).readonly(),
      terminus: ResolvedOwnerAcceptedReviewTerminusSchema,
    }),
  }),
  z.strictObject({
    ...ReviewResolveHeaderShape,
    state: z.literal("skipped"),
    nextAction: z.literal("none"),
    payload: z.strictObject({
      lane: z.literal("frontline"),
      scope: ReviewScopeModeSchema,
      consumedPass: z.literal(false),
      attemptedSources: z.array(ReviewAttemptSchema).readonly(),
      reason: z.enum(["inactive", "no-source", "invocation-skip", "phase-closed", "source-scope-ineligible"]),
    }),
  }),
  z.strictObject({
    ...ReviewResolveHeaderShape,
    state: z.literal("no-op"),
    nextAction: z.literal("none"),
    payload: z.strictObject({
      lane: z.literal("standard"),
      scope: ReviewScopeModeSchema,
      consumedPass: z.literal(false),
      attemptedSources: z.array(ReviewAttemptSchema).readonly(),
    }),
  }),
  z.strictObject({
    ...ReviewResolveHeaderShape,
    state: z.literal("invalid-override"),
    nextAction: z.literal("stop"),
    payload: z.strictObject({
      lane: z.enum(["frontline", "standard"]),
      scope: ReviewScopeModeSchema,
      consumedPass: z.literal(false),
      attemptedSources: z.array(ReviewAttemptSchema).readonly(),
      reason: InvalidOverrideReasonSchema,
    }),
  }),
  z.strictObject({
    ...ReviewResolveHeaderShape,
    state: z.literal("approval-required"),
    nextAction: z.literal("obtain-ceiling-override"),
    payload: z.strictObject({
      lane: z.enum(["frontline", "standard"]),
      scope: ReviewScopeModeSchema,
      consumedPass: z.literal(false),
      attemptedSources: z.array(ReviewAttemptSchema).readonly(),
      consequence: z.strictObject({
        target: ReviewPolicyTargetSchema,
        lane: z.enum(["frontline", "standard"]),
        exhaustedPassCount: CompletedReviewPassCountSchema,
        nextPass: ReviewPassSchema,
      }).readonly(),
    }),
  }),
  z.strictObject({
    ...ReviewResolveHeaderShape,
    state: z.literal("chunk-pending"),
    nextAction: z.literal("continue-chunks"),
    payload: z.strictObject({
      lane: z.enum(["frontline", "standard"]),
      scope: z.literal("chunked"),
      sourceId: ReviewSourceIdSchema,
      pass: ReviewPassSchema,
      completedPasses: CompletedReviewPassCountSchema,
      consumedPass: z.literal(false),
      attemptedSources: z.array(ReviewAttemptSchema).readonly(),
    }),
  }),
  z.strictObject({
    ...ReviewResolveHeaderShape,
    state: z.literal("pass-complete"),
    nextAction: z.literal("none"),
    payload: z.strictObject({
      lane: z.enum(["frontline", "standard"]),
      scope: ReviewScopeModeSchema,
      sourceId: ReviewSourceIdSchema,
      pass: ReviewPassSchema,
      completedPasses: CompletedReviewPassCountSchema,
      consumedPass: z.literal(true),
      attemptedSources: z.array(ReviewAttemptSchema).readonly(),
      verifiedTerminalSignal: VerifiedTerminalReviewSignalSchema,
    }),
  }),
  z.strictObject({
    ...ReviewResolveHeaderShape,
    state: z.literal("findings"),
    nextAction: z.literal("respond"),
    payload: z.strictObject({
      lane: z.enum(["frontline", "standard"]),
      scope: ReviewScopeModeSchema,
      sourceId: ReviewSourceIdSchema,
      pass: ReviewPassSchema,
      completedPasses: CompletedReviewPassCountSchema,
      consumedPass: z.literal(true),
      attemptedSources: z.array(ReviewAttemptSchema).readonly(),
      verifiedTerminalSignal: VerifiedTerminalReviewSignalSchema,
      postResponseAction: z.literal("resolve-next-pass"),
    }),
  }),
  z.strictObject({
    ...ReviewResolveHeaderShape,
    state: z.literal("coverage-required"),
    nextAction: z.literal("select-coverage"),
    payload: z.strictObject({
      lane: z.enum(["frontline", "standard"]),
      scope: ReviewScopeModeSchema,
      sourceId: ReviewSourceIdSchema,
      pass: ReviewPassSchema,
      completedPasses: CompletedReviewPassCountSchema,
      consumedPass: z.literal(true),
      attemptedSources: z.array(ReviewAttemptSchema).readonly(),
      verifiedTerminalSignal: VerifiedTerminalReviewSignalSchema,
      responseRequired: z.boolean(),
    }),
  }),
  z.strictObject({
    ...ReviewResolveHeaderShape,
    state: z.literal("blocked"),
    nextAction: z.literal("stop"),
    payload: z.strictObject({
      lane: z.enum(["frontline", "standard"]),
      scope: ReviewScopeModeSchema,
      sourceId: ReviewSourceIdSchema,
      outcome: ReviewAttemptOutcomeSchema,
      consumedPass: z.literal(false),
      attemptedSources: z.array(ReviewAttemptSchema).readonly(),
    }),
  }),
  z.strictObject({
    ...ReviewResolveHeaderShape,
    state: z.literal("unavailable"),
    nextAction: z.literal("stop"),
    payload: z.strictObject({
      lane: z.enum(["frontline", "standard"]),
      scope: ReviewScopeModeSchema,
      consumedPass: z.literal(false),
      attemptedSources: z.array(ReviewAttemptSchema).readonly(),
      ineligibleSources: z.array(ReviewSourceIdSchema).readonly(),
    }),
  }),
  z.strictObject({
    ...ReviewResolveHeaderShape,
    state: z.literal("awaiting-change-request"),
    nextAction: z.literal("open-change-request"),
    payload: z.strictObject({
      lane: z.literal("standard"),
      scope: z.literal("whole-target"),
      consumedPass: z.literal(false),
      attemptedSources: z.array(ReviewAttemptSchema).readonly(),
      waitingSources: z.array(ReviewSourceIdSchema).min(1).readonly(),
    }),
  }),
  z.strictObject({
    ...ReviewResolveHeaderShape,
    state: z.literal("ready"),
    nextAction: z.enum(["run-frontline", "local-prepare", "hosted-request"]),
    /** The submit-ready hosted request for an Errand's first pass, whose every input this request holds. */
    action: StoredHostedRequestEnvelopeSchema.optional(),
    payload: z.strictObject({
      lane: z.enum(["frontline", "standard"]),
      scope: ReviewScopeModeSchema,
      sourceId: ReviewSourceIdSchema,
      pass: ReviewPassSchema,
      maxPasses: ReviewPassSchema,
      /**
       * The standard look's coverage, when recorded facts already settle it; absent while preparation still offers
       * the choice. `complete` counts toward the pass ceiling, so after a converged fix check it names the complete
       * successor the Owner decides on before the look is admitted.
       */
      coverage: z.enum(["complete", "incremental"]).optional(),
      consumedPass: z.literal(false),
      ceilingOverrideApplied: z.boolean(),
      attemptedSources: z.array(ReviewAttemptSchema).readonly(),
      ineligibleSources: z.array(ReviewSourceIdSchema).readonly(),
    }),
  }),
]);

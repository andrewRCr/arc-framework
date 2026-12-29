/** Typed provisional pass facts shown before a disposition is approved or performed. */

import { z } from "zod";

import { isMaterialSeverity, ReviewLaneOfferSchema } from "./review-convergence.js";
import { ReviewCauseRecurrenceSchema } from "./review-cause-facts.js";
import { ReviewPassSchema } from "./review-pass.js";
import { LaterReviewSourceSchema } from "../policy/review-source-eligibility.js";

/** What approving the proposal's fixes does to the lane: whether the head moves, and what that head then needs. */
export const ProvisionalFixConsequenceSchema = z.discriminatedUnion("kind", [
  /** No finding is fixed, so the reviewed head stands. */
  z.strictObject({ kind: z.literal("no-fix") }),
  /** The fixed head closes the lane without another pass. */
  z.strictObject({ kind: z.literal("lane-closes") }),
  /** the fixed head needs no pass because standard review is off */
  z.strictObject({ kind: z.literal("review-off") }),
  /**
   * The fixed head needs the lane's next pass, with the coverage it expects, or null where the lane selects it;
   * `complete-or-incremental` admits either the configured source's complete pass or a fix check where its chain is
   * proven.
   */
  z.strictObject({
    kind: z.literal("next-pass"),
    coverage: z.enum(["complete", "incremental-when-proven", "complete-or-incremental"]).nullable(),
  }),
  /** The fixed head needs a pass beyond the configured ceiling. */
  z.strictObject({ kind: z.literal("ceiling-decision") }),
  z.strictObject({ kind: z.literal("accepted-stop") }),
  /** Review status at the fixed head decides whether another pass is needed. */
  z.strictObject({ kind: z.literal("decided-at-fixed-head") }),
]);
export type ProvisionalFixConsequence = z.infer<typeof ProvisionalFixConsequenceSchema>;

/** the response's complete-review choice can name the command that takes it past the limit */
export const ReviewResponseLaneOfferSchema = ReviewLaneOfferSchema.extend({
  completePass: ReviewLaneOfferSchema.shape.completePass.unwrap().extend({
    authorizationCommand: z.string().min(1).optional(),
  }).nullable(),
});
export type ReviewResponseLaneOffer = z.infer<typeof ReviewResponseLaneOfferSchema>;

export const ProvisionalPassAssessmentSchema = z.strictObject({
  status: z.literal("provisional"),
  lane: z.literal("standard"),
  admittedLogicalPass: ReviewPassSchema,
  ceilingPassCount: z.number().int().nonnegative(),
  configuredMaxPasses: ReviewPassSchema,
  proposedSignal: z.strictObject({
    confirmedFindingCount: z.number().int().nonnegative(),
    maxConfirmedSeverity: z.enum(["minor", "major", "critical"]).nullable(),
    /** whether the proposal fixes a major or critical finding */
    materialFix: z.boolean(),
  }),
  /** causes whose consecutive findings require a stop at this proposal */
  recurrenceStops: z.array(ReviewCauseRecurrenceSchema).min(1).optional(),
  capPosition: z.enum(["below-ceiling", "at-ceiling", "above-ceiling"]),
  fixConsequence: ProvisionalFixConsequenceSchema,
  fixReader: LaterReviewSourceSchema.optional(),
  laneOffer: ReviewResponseLaneOfferSchema.optional(),
  potentialStopReason: z.literal("cap-exhausted").nullable(),
  nextPassAuthority: z.literal("none"),
  summaryText: z.string().trim().min(1),
  /** The look's kind, position, and source, such as `Standard code review — complete passes 2 of 4, delegated agent (local)`. */
  positionText: z.string().trim().min(1),
  /** What the fixed head needs next, such as `another standard complete pass`, or null when no fix moves the head. */
  nextActivityText: z.string().trim().min(1).nullable(),
}).superRefine((assessment, context) => {
  const position = assessment.ceilingPassCount < assessment.configuredMaxPasses
    ? "below-ceiling"
    : assessment.ceilingPassCount === assessment.configuredMaxPasses
      ? "at-ceiling"
      : "above-ceiling";
  if (assessment.capPosition !== position) {
    context.addIssue({ code: "custom", path: ["capPosition"], message: "must match the counted passes and ceiling" });
  }
  const signal = assessment.proposedSignal;
  if ((signal.confirmedFindingCount === 0) !== (signal.maxConfirmedSeverity === null)) {
    context.addIssue({ code: "custom", path: ["proposedSignal"], message: "count and maximum severity must agree" });
  }
  if (signal.materialFix && !isMaterialSeverity(signal.maxConfirmedSeverity)) {
    context.addIssue({
      code: "custom",
      path: ["proposedSignal", "materialFix"],
      message: "a material fix requires a major or critical confirmed finding",
    });
  }
  const consequence = assessment.fixConsequence.kind;
  const passFollows = consequence === "next-pass" || consequence === "ceiling-decision";
  if (signal.materialFix && !passFollows && consequence !== "accepted-stop" && consequence !== "review-off") {
    context.addIssue({
      code: "custom",
      path: ["fixConsequence"],
      message: "a material fix needs another pass",
    });
  }
  // A fix check spends no complete pass, so a next pass that admits one stays a next pass at the ceiling.
  const incremental = assessment.fixConsequence.kind === "next-pass"
    && (assessment.fixConsequence.coverage === "incremental-when-proven"
      || assessment.fixConsequence.coverage === "complete-or-incremental");
  if (passFollows && !incremental && (consequence === "next-pass") !== (position === "below-ceiling")) {
    context.addIssue({
      code: "custom",
      path: ["fixConsequence"],
      message: "the next pass must be below the ceiling, and a ceiling decision at or above it",
    });
  }
  const stopReason = consequence === "ceiling-decision" ? "cap-exhausted" : null;
  if (assessment.potentialStopReason !== stopReason) {
    context.addIssue({
      code: "custom",
      path: ["potentialStopReason"],
      message: "must match a fix consequence that needs a ceiling decision",
    });
  }
});

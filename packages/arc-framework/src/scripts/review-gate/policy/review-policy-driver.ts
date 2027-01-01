/** Pure lane, source, pass, and scope resolution for configured review policy. */

import { z } from "zod";
import { AutonomyGenerationShape } from "../core/run-fields.js";

import { CompletedReviewPassCountSchema, ReviewPassSchema } from "../core/review-pass.js";
import { ReviewScopeModeSchema } from "../core/review-primitives.js";
import {
  ReviewSourceIdSchema, ReviewSourceInvocationSchema, StandardReviewSourceInvocationSchema,
  STANDARD_LANE_SKIP_MESSAGE,
} from "./review-source-id.js";
import {
  VerifiedTerminalReviewSignalSchema,
  InternalVerifiedTerminalReviewSignalSchema,
  isMaterialSeverity,
  projectReviewLaneOffer,
  ReviewLaneOfferSchema,
  type VerifiedTerminalReviewSignal,
} from "../core/review-convergence.js";
import {
  ReviewAdditionalPassAuthorizationSchema,
  ReviewPolicyTargetSchema,
  invalidAdditionalPassReason,
  ReviewAdditionalPassJudgmentSchema,
  isConvergedFixCheckCompleteSuccessor,
  verifiedAdditionalPassPredecessor,
} from "./review-additional-pass.js";
export { ReviewAdditionalPassAuthorizationSchema } from "./review-additional-pass.js";
export type { ReviewAdditionalPassAuthorization } from "./review-additional-pass.js";
import { ReviewCeilingOverrideSchema, ReviewCeilingJudgmentSchema, StandardReviewCeilingOverrideSchema,
  projectedCeilingPass } from "./review-ceiling-override.js";
export { ReviewCeilingOverrideSchema } from "./review-ceiling-override.js";
export type { ReviewCeilingOverride } from "./review-ceiling-override.js";
import {
  OwnerAcceptedReviewTerminusJudgmentSchema,
  OwnerAcceptedReviewTerminusSchema,
  ResolvedOwnerAcceptedReviewTerminusSchema,
} from "./review-terminus.js";
import { StandardReviewObligationProjectionSchema } from "./standard-review-projection-schema.js";
import { HostedRequestActionSchema } from "../hosted/request.js";
import { changeRequestContinuation, LaterReviewSourceSchema, REVIEW_SOURCE_CAPABILITIES, selectReviewSources,
  sourceAwaitingPullRequest, sourceDiagnostic } from "./review-source-eligibility.js";
export { sourceDiagnostic } from "./review-source-eligibility.js";
import { ReviewNextPassContextSchema, incrementalNextPass, nextLookCoverage, validateReviewNextPassContext,
  withCeilingFixCheck } from "./review-next-pass-schema.js";
import { errandFirstPassHostedRequest } from "./review-errand-hosted-request.js";

import {
  ReviewAttemptOutcomeSchema,
  ReviewAttemptSchema,
  StandardReviewAttemptSchema,
  isBlockingReviewOutcome,
  isSafeUnavailable,
  type ReviewAttempt,
} from "./review-policy-attempt.js";
export { isSafeUnavailable, projectReviewPolicyAttempt } from "./review-policy-attempt.js";

const FrontlinePolicyInvocationSchema = z.strictObject({
  mode: z.literal("skip"),
}).readonly();
const ReviewPolicyInvocationSchema = z.discriminatedUnion("mode", [
  FrontlinePolicyInvocationSchema,
  ReviewSourceInvocationSchema,
]);

interface ReviewPassProgressInput {
  target: { pullRequest: number | null };
  lane: "frontline" | "standard";
  completedPasses: number;
  attempts: readonly ReviewAttempt[];
  scopeSelection?: { mode: z.infer<typeof ReviewScopeModeSchema> };
  additionalPassAuthorization?: { precedingProducerId?: string };
  verifiedTerminalSignal?: VerifiedTerminalReviewSignal;
  heldAdditionalPass?: true;
  terminus?: unknown;
}

function hasHeadBoundStop(request: ReviewPassProgressInput): boolean {
  const { terminus } = request;
  return typeof terminus === "object" && terminus !== null && "owner" in terminus && terminus.owner !== undefined;
}

function lastEligibleAttempt(request: ReviewPassProgressInput): ReviewAttempt | undefined {
  const predecessor = verifiedAdditionalPassPredecessor(request);
  if (predecessor !== undefined) return predecessor;
  const scope = request.scopeSelection?.mode ?? "whole-target";
  const ignoreStale = hasHeadBoundStop(request) || request.heldAdditionalPass === true;
  for (let index = request.attempts.length - 1; index >= 0; index -= 1) {
    const attempt = request.attempts[index];
    if (attempt !== undefined
      && !(ignoreStale && attempt.outcome === "stale-target")
      && sourceDiagnostic(attempt.sourceId, request.lane, scope, request.target.pullRequest, "stored-attempt") === null) {
      return attempt;
    }
  }
  return undefined;
}

function validateTerminalPassProgress(
  request: ReviewPassProgressInput,
  context: z.RefinementCtx,
  deferPredecessorScope = false,
): void {
  const lastAttempt = lastEligibleAttempt(request);
  if (lastAttempt === undefined) return;
  const terminalOutcome = lastAttempt.outcome === "clean"
    || lastAttempt.outcome === "findings";
  const predecessorScopeIndependent = verifiedAdditionalPassPredecessor(request) !== undefined
    || (deferPredecessorScope && terminalOutcome && "reviewOperationId" in lastAttempt && request.additionalPassAuthorization !== undefined
      && lastAttempt.reviewOperationId === request.additionalPassAuthorization.precedingProducerId);
  const incompleteAggregate = lastAttempt.chunkSeriesComplete === false
    || (!predecessorScopeIndependent && request.scopeSelection?.mode === "chunked" && lastAttempt.chunkSeriesComplete !== true);
  if (terminalOutcome && incompleteAggregate) {
    context.addIssue({
      code: "custom",
      message: "chunked terminal attempt requires one complete aggregate producer",
      path: ["attempts", request.attempts.length - 1, "chunkSeriesComplete"],
    });
  }
  const completedTerminalPass = terminalOutcome
    && (predecessorScopeIndependent
      || request.scopeSelection?.mode !== "chunked" || lastAttempt.chunkSeriesComplete === true);
  if (completedTerminalPass && request.completedPasses === 0) {
    context.addIssue({
      code: "custom",
      message: "completedPasses must include the completed terminal pass",
      path: ["completedPasses"],
    });
  }
}

function validateVerifiedTerminalSignal(
  request: ReviewPassProgressInput & {
    verifiedTerminalSignal?: VerifiedTerminalReviewSignal;
  },
  context: z.RefinementCtx,
): void {
  const lastAttempt = lastEligibleAttempt(request);
  const terminalAttempt = lastAttempt?.outcome === "clean" || lastAttempt?.outcome === "findings"
    ? lastAttempt
    : undefined;
  const signal = request.verifiedTerminalSignal;
  if (terminalAttempt === undefined) {
    if (signal !== undefined) {
      context.addIssue({
        code: "custom",
        message: "verified terminal signal requires one terminal attempt",
        path: ["verifiedTerminalSignal"],
      });
    }
    return;
  }
  if (signal === undefined) {
    context.addIssue({
      code: "custom",
      message: "terminal attempt requires a verified terminal signal",
      path: ["verifiedTerminalSignal"],
    });
    return;
  }
  if (signal.reviewOperationId !== terminalAttempt.reviewOperationId) {
    context.addIssue({
      code: "custom",
      message: "verified terminal signal must bind the terminal attempt producer",
      path: ["verifiedTerminalSignal", "reviewOperationId"],
    });
  }
  if (terminalAttempt.outcome === "clean"
    && (signal.confirmedFindingCount !== 0 || signal.maxConfirmedSeverity !== null)) {
    context.addIssue({
      code: "custom",
      message: "a clean terminal producer cannot carry confirmed findings",
      path: ["verifiedTerminalSignal"],
    });
  }
}

function validateTerminalResponseSettlement(
  request: ReviewPassProgressInput & { terminalResponseSettled?: true },
  context: z.RefinementCtx,
): void {
  if (request.terminalResponseSettled === true
    && lastEligibleAttempt(request)?.outcome !== "findings") {
    context.addIssue({
      code: "custom",
      message: "terminal response settlement requires a findings producer",
      path: ["terminalResponseSettled"],
    });
  }
}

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
type InvalidOverrideReason = z.infer<typeof InvalidOverrideReasonSchema>;

const ReviewPolicyRequestBaseShape = {
  schemaVersion: z.literal(1),
  target: ReviewPolicyTargetSchema,
  lane: z.enum(["frontline", "standard"]),
  frontlineActive: z.boolean().default(false),
  standardReview: StandardReviewObligationProjectionSchema,
  completedPasses: CompletedReviewPassCountSchema,
  attempts: z.array(ReviewAttemptSchema).readonly(),
  scopeSelection: z.strictObject({
    mode: ReviewScopeModeSchema,
    target: ReviewPolicyTargetSchema,
  }).readonly().optional(),
  invocation: ReviewPolicyInvocationSchema.optional(),
  ceilingOverride: ReviewCeilingOverrideSchema.optional(),
  additionalPassAuthorization: ReviewAdditionalPassAuthorizationSchema.optional(),
  terminus: OwnerAcceptedReviewTerminusSchema.optional(),
};

function validatePolicyCommandInput(
  request: ReviewPassProgressInput & {
    invocation?: z.infer<typeof ReviewPolicyInvocationSchema>;
    terminus?: unknown;
  },
  context: z.RefinementCtx,
  deferPredecessorScope = false,
): void {
  validateTerminalPassProgress(request, context, deferPredecessorScope);
  if (request.lane === "standard" && request.invocation?.mode === "skip") {
    context.addIssue({
      code: "custom",
      message: STANDARD_LANE_SKIP_MESSAGE,
      path: ["invocation"],
    });
  }
  if (request.lane === "frontline" && request.invocation?.mode === "force") {
    context.addIssue({
      code: "custom",
      message: "standard source invocation cannot be applied to the frontline lane",
      path: ["invocation"],
    });
  }
  if (request.lane !== "standard" && request.terminus !== undefined) {
    context.addIssue({
      code: "custom",
      message: "owner-accepted terminus can be applied only to the standard lane",
      path: ["terminus"],
    });
  }
}

export const ReviewPolicyCommandRequestSchema = z.strictObject({
  ...ReviewPolicyRequestBaseShape,
}).superRefine((request, context) => { validatePolicyCommandInput(request, context, true); }).readonly();
export type ReviewPolicyCommandRequest = z.infer<typeof ReviewPolicyCommandRequestSchema>;

/** choose one Errand act or omit it for ordinary lane routing */
export const ErrandReviewActSchema = z.enum(["push", "merge"]);

/** Live resolve requests carry the standard lane. Stored requests use the shared schema. */
export const StandardReviewPolicyCommandRequestSchema = z.strictObject({
  ...ReviewPolicyRequestBaseShape,
  ...AutonomyGenerationShape,
  errandAct: ErrandReviewActSchema.optional(),
  localCodeReaderUnavailable: z.literal(true).optional(),
  lane: z.literal("standard"),
  invocation: StandardReviewSourceInvocationSchema.optional(),
  attempts: z.array(StandardReviewAttemptSchema).readonly(),
  ceilingOverride: StandardReviewCeilingOverrideSchema.optional(),
}).superRefine((request, context) => { validatePolicyCommandInput(request, context, true); }).readonly();

/** Policy facts returned for the standard review lane. */
export const ReviewPolicyResultRequestSchema = z.strictObject({
  ...ReviewPolicyRequestBaseShape,
  lane: z.literal("standard"),
  invocation: ReviewSourceInvocationSchema.optional(),
  ceilingOverride: StandardReviewCeilingOverrideSchema.optional(),
}).superRefine((request, context) => { validatePolicyCommandInput(request, context, true); }).readonly();

/** Authority-bound policy input; native termini are supplied only by the owning composition. */
export const ReviewPolicyBoundRequestSchema = z.strictObject({
  ...ReviewPolicyRequestBaseShape,
  terminus: ResolvedOwnerAcceptedReviewTerminusSchema.optional(),
}).superRefine((request, context) => { validatePolicyCommandInput(request, context, true); }).readonly();
export type ReviewPolicyBoundRequest = z.infer<typeof ReviewPolicyBoundRequestSchema>;

/**
 * The per-lane inputs above that are judgment rather than repository state.
 *
 * `scopeSelection` and `ceilingOverride` each carry a target, and `ceilingOverride` a lane, which a
 * caller composing against a resolved target should not restate — the mismatch refusals exist for
 * callers that assemble the whole request. This is the judgment half alone, for a caller that holds
 * the bounded scope decision or the exhausted-ceiling approval but not the target.
 */
export const ReviewLaneJudgmentSchema = z.strictObject({
  scopeMode: ReviewScopeModeSchema.optional(),
  invocation: StandardReviewSourceInvocationSchema.optional(),
  ceilingOverride: ReviewCeilingJudgmentSchema.optional(),
  additionalPassAuthorization: ReviewAdditionalPassJudgmentSchema.optional(),
  terminus: OwnerAcceptedReviewTerminusJudgmentSchema.optional(),
}).readonly();
export type ReviewLaneJudgment = z.infer<typeof ReviewLaneJudgmentSchema>;

function validateConfiguredAttempts(
  request: z.infer<typeof ReviewPolicyRequestSchema>,
  context: z.RefinementCtx,
): number {
  let previousSourceIndex = -1;
  const scope = request.scopeSelection?.mode ?? "whole-target";
  const predecessor = verifiedAdditionalPassPredecessor(request);
  for (const [attemptIndex, attempt] of request.attempts.entries()) {
    if ((hasHeadBoundStop(request) || request.heldAdditionalPass === true) && attempt.outcome === "stale-target") continue;
    const sourceIndex = request.sources.indexOf(attempt.sourceId);
    const diagnostic = sourceDiagnostic(attempt.sourceId, request.lane, scope, request.target.pullRequest);
    const historicalScopeAttempt = diagnostic?.code === "source-scope-ineligible"
      && ((attempt.outcome !== "clean" && attempt.outcome !== "findings") || attempt === predecessor);
    if (request.sources.length > 0 && sourceIndex <= previousSourceIndex) {
      context.addIssue({
        code: "custom",
        message: "attempts must be an ordered unique subsequence of configured sources",
        path: ["attempts", attemptIndex, "sourceId"],
      });
    }
    if (!historicalScopeAttempt
      && !isSafeUnavailable(attempt.outcome)
      && attemptIndex !== request.attempts.length - 1) {
      context.addIssue({
        code: "custom",
        message: "no source may be attempted after a non-fall-through outcome",
        path: ["attempts", attemptIndex, "outcome"],
      });
    }
    if (diagnostic !== null && !historicalScopeAttempt) {
      context.addIssue({
        code: "custom",
        message: "attempt source is ineligible for the selected lane, scope, or target",
        path: ["attempts", attemptIndex, "sourceId"],
      });
    }
    previousSourceIndex = sourceIndex;
  }
  return previousSourceIndex;
}

export const ReviewPolicyRequestSchema = z.strictObject({
  ...ReviewPolicyRequestBaseShape,
  lane: z.literal("standard"),
  terminus: ResolvedOwnerAcceptedReviewTerminusSchema.optional(),
  sources: z.array(ReviewSourceIdSchema).readonly(),
  /** Fresh-pass selection order, independently of historical terminal binding. */
  selectionSources: z.array(ReviewSourceIdSchema).readonly().optional(),
  /** Full configured policy where the selection order is a provider suffix. */
  configuredSources: z.array(ReviewSourceIdSchema).readonly().optional(),
  maxPasses: ReviewPassSchema,
  verifiedTerminalSignal: InternalVerifiedTerminalReviewSignalSchema.optional(),
  nextPassContext: ReviewNextPassContextSchema.optional(),
  chosenCoverage: z.enum(["complete", "incremental"]).optional(),
  localCodeReaderUnavailable: z.literal(true).optional(),
  laterReadSource: ReviewSourceIdSchema.optional(),
  /** Repository-proven settlement of the terminal findings response; never a command input. */
  terminalResponseSettled: z.literal(true).optional(),
  /** Backend context supplied by the owning composition; never a command input. */
  stateOffBranch: z.literal(true).optional(),
  /** Repository-proven: the invoking checkout is the subject's own Errand; never a command input. */
  errandVehicle: z.literal(true).optional(),
  /** An outstanding additional pass read from the owning change's review decisions. */
  heldAdditionalPass: z.literal(true).optional(),
  /** attempt identities derived from the owning review inventory */
  passNumbers: z.strictObject({
    next: ReviewPassSchema,
    current: ReviewPassSchema.optional(),
    terminal: ReviewPassSchema.optional(),
  }).optional(),
}).superRefine((request, context) => {
  validatePolicyCommandInput(request, context);
  validateVerifiedTerminalSignal(request, context);
  validateReviewNextPassContext(request, context);
  validateTerminalResponseSettlement(request, context);
  if (request.terminus?.schemaVersion === 2 && request.stateOffBranch !== true) {
    context.addIssue({
      code: "custom",
      message: "native terminus requires trusted state-off-branch context; resolve it on its owning backend",
      path: ["terminus"],
    });
  }
  const previousSourceIndex = validateConfiguredAttempts(request, context);
  if (request.sources.length > 0 && request.invocation?.mode === "force") {
    const selectedSourceId = request.invocation.sourceId;
    const selectedSourceIndex = request.sources.indexOf(selectedSourceId);
    if (selectedSourceIndex < 0) {
      context.addIssue({
        code: "custom",
        message: "explicit selection must name a configured standard-review source",
        path: ["invocation", "sourceId"], params: { reviewPolicySourceSelection: "unconfigured" },
      });
    } else if (request.heldAdditionalPass !== true && selectedSourceIndex < previousSourceIndex
      && !request.attempts.some((attempt) => attempt.sourceId === selectedSourceId)) {
      context.addIssue({
        code: "custom",
        message: "explicit standard-review source cannot precede recorded source progress",
        path: ["invocation", "sourceId"], params: { reviewPolicySourceSelection: "precedes-progress" },
      });
    }
  }
}).readonly();
export type ReviewPolicyRequest = z.infer<typeof ReviewPolicyRequestSchema>;

const ReviewResolveHeaderShape = {
  schemaVersion: z.literal(1),
  mode: z.literal("review-resolve"),
  laterRead: LaterReviewSourceSchema.optional(),
  laneOffer: ReviewLaneOfferSchema.optional(),
  diagnostics: z.array(z.strictObject({
    code: z.string().min(1),
    message: z.string().min(1),
  })),
};

export const ReviewResolveEnvelopeSchema = z.discriminatedUnion("state", [
  z.strictObject({
    ...ReviewResolveHeaderShape,
    state: z.literal("stale-target"),
    nextAction: z.literal("select-scope"),
    payload: z.strictObject({
      lane: z.literal("standard"),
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
      lane: z.literal("standard"),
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
      lane: z.literal("standard"),
      scope: ReviewScopeModeSchema,
      consumedPass: z.literal(false),
      attemptedSources: z.array(ReviewAttemptSchema).readonly(),
      consequence: z.strictObject({
        target: ReviewPolicyTargetSchema,
        lane: z.literal("standard"),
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
      lane: z.literal("standard"),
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
      lane: z.literal("standard"),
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
      lane: z.literal("standard"),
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
      lane: z.literal("standard"),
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
      lane: z.literal("standard"),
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
      lane: z.literal("standard"),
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
    nextAction: z.enum(["local-prepare", "hosted-request"]),
    /** The submit-ready hosted request for an Errand's first pass, whose every input this request holds. */
    action: HostedRequestActionSchema.optional(),
    payload: z.strictObject({
      lane: z.literal("standard"),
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
export type ReviewResolveEnvelope = z.infer<typeof ReviewResolveEnvelopeSchema>;

type ReviewDiagnostic = ReviewResolveEnvelope["diagnostics"][number];

function projectTerminalSignal(signal: NonNullable<ReviewPolicyRequest["verifiedTerminalSignal"]>): VerifiedTerminalReviewSignal {
  const { reviewOperationId, confirmedFindingCount, maxConfirmedSeverity, materialFix, coverageAdequate } = signal;
  return { reviewOperationId, confirmedFindingCount, maxConfirmedSeverity, materialFix, coverageAdequate };
}

function resolveEnvelope(
  body: Omit<ReviewResolveEnvelope, "schemaVersion" | "mode" | "diagnostics">,
  diagnostics: readonly ReviewDiagnostic[] = [],
): ReviewResolveEnvelope {
  return ReviewResolveEnvelopeSchema.parse({
    schemaVersion: 1,
    mode: "review-resolve",
    diagnostics,
    ...body,
  });
}

function sourceSelectionRefusal(
  request: ReviewPolicyRequest,
  scope: z.infer<typeof ReviewScopeModeSchema>,
  diagnostic: ReviewDiagnostic,
): ReviewResolveEnvelope {
  return resolveEnvelope({
    state: "unavailable", nextAction: "stop",
    payload: {
      lane: request.lane, scope, consumedPass: false,
      attemptedSources: request.attempts, ineligibleSources: request.sources,
    },
  }, [diagnostic]);
}

function ownerAcceptedEnvelope(
  request: ReviewPolicyRequest,
  scope: z.infer<typeof ReviewScopeModeSchema>,
): ReviewResolveEnvelope {
  return resolveEnvelope({
    state: "owner-accepted",
    nextAction: "none",
    payload: {
      lane: "standard",
      scope,
      completedPasses: request.completedPasses,
      consumedPass: false,
      attemptedSources: request.attempts,
      terminus: request.terminus,
    },
  });
}

/**
 * Resolve the next allowed action for one review lane without executing a source or persisting state.
 *
 * @param input - Exact target, selected lane, configured sources, and caller-owned progress.
 * @returns A strict transition envelope naming the next allowed action.
 */
export function resolveReviewPolicy(input: unknown): ReviewResolveEnvelope {
  const parsed = ReviewPolicyRequestSchema.parse(input);
  const request: ReviewPolicyRequest = parsed.heldAdditionalPass !== true ? parsed : { ...parsed, chosenCoverage: "complete",
    ...(parsed.nextPassContext === undefined ? {} : { nextPassContext: { ...parsed.nextPassContext, incremental: null } }) };
  const scope = request.scopeSelection?.mode ?? "whole-target";
  const lastAttempt = lastEligibleAttempt(request);
  const result = reviewPolicyGuard(request, scope, lastAttempt)
    ?? projectReviewAttemptPolicy(request, scope, lastAttempt)
    ?? (request.terminus === undefined || request.heldAdditionalPass === true
      ? resolveNextReviewPass(request, scope) : ownerAcceptedEnvelope(request, scope));
  if (request.heldAdditionalPass === true || result.state === "owner-accepted" || result.state === "no-op") return result;
  const offer = terminalLaneOffer(request, result.state) ?? request.nextPassContext?.successorOffer;
  return offer === undefined ? result : { ...result, laneOffer: offer };
}

function terminalLaneOffer(request: ReviewPolicyRequest, state: ReviewResolveEnvelope["state"]) {
  const signal = request.verifiedTerminalSignal;
  if (signal === undefined || state === "invalid-override" || request.nextPassContext?.endsOnResponse === true) return undefined;
  const { critical, major } = request.nextPassContext?.codeBar ?? signal.materialFindings ?? {
    critical: signal.maxConfirmedSeverity === "critical" ? 1 : 0, major: signal.maxConfirmedSeverity === "major" ? 1 : 0,
  };
  const sources = request.nextPassContext?.completePassSources ?? (request.configuredSources ?? request.sources)
    .filter(source => sourceDiagnostic(source, "standard", "whole-target", request.target.pullRequest) === null);
  const route = request.nextPassContext?.laterRead === undefined ? undefined : selectReviewSources(request).laterRead;
  const localFixRead = request.nextPassContext?.codeBar?.localFixReads === true
    || (request.nextPassContext?.laterRead === "fix" && route?.kind === "local");
  return projectReviewLaneOffer({ critical, major, sources, localFixRead, retrigger: request.standardReview.retrigger,
    atCeiling: ceilingPassCount(request) >= request.maxPasses,
    requiredHostedRead: request.nextPassContext?.laterRead === "fix" && route?.kind === "hosted",
    refusedCompletion: route?.kind === "local" && request.heldAdditionalPass !== true ? undefined : signal.refusedCompletion });
}

type PolicyScope = z.infer<typeof ReviewScopeModeSchema>;

function reviewPolicyGuard(request: ReviewPolicyRequest, scope: PolicyScope, lastAttempt: ReviewAttempt | undefined):
ReviewResolveEnvelope | undefined {
  if (request.scopeSelection !== undefined
    && !sameTarget(request.scopeSelection.target, request.target)) {
    return resolveEnvelope({
      state: "stale-target",
      nextAction: "select-scope",
      payload: {
        lane: request.lane,
        consumedPass: false,
        selectedTarget: request.scopeSelection.target,
        currentTarget: request.target,
      },
    }, [{
      code: "stale-scope-target",
      message: "The selected review scope does not belong to the current target.",
    }]);
  }
  const headBoundStop = hasHeadBoundStop(request);
  if ((request.sources.length === 0 && !headBoundStop) || request.standardReview.obligation === "exempt") {
    return resolveEnvelope({
      state: "no-op",
      nextAction: "none",
      payload: {
        lane: "standard",
        scope,
        consumedPass: false,
        attemptedSources: request.attempts,
      },
    });
  }
  const invalidOverrideReason = resolveInvalidOverrideReason(request)
    ?? (request.heldAdditionalPass === true ? null : invalidAdditionalPassReason({
      target: request.target,
      completedPasses: request.completedPasses,
      authorization: request.additionalPassAuthorization,
      nextLogicalPass: request.passNumbers?.next,
      terminal: lastAttempt,
      signal: request.verifiedTerminalSignal,
      carriedPredecessor: request.nextPassContext?.carriedPredecessor,
      successor: request,
    }));
  if (invalidOverrideReason !== null) {
    return resolveEnvelope({
      state: "invalid-override",
      nextAction: "stop",
      payload: {
        lane: request.lane,
        scope,
        consumedPass: false,
        attemptedSources: request.attempts,
        reason: invalidOverrideReason,
      },
    }, [{
      code: `ceiling-override-${invalidOverrideReason}`,
      message: `The review ceiling override is invalid: ${invalidOverrideReason}.`,
    }]);
  }
  return undefined;
}

function projectReviewAttemptPolicy(request: ReviewPolicyRequest, scope: PolicyScope, lastAttempt: ReviewAttempt | undefined):
ReviewResolveEnvelope | undefined {
  const headBoundStop = hasHeadBoundStop(request);
  if (lastAttempt?.outcome === "partial" && scope === "chunked") {
    return resolveEnvelope({
      state: "chunk-pending",
      nextAction: "continue-chunks",
      payload: {
        lane: request.lane,
        scope,
        sourceId: lastAttempt.sourceId,
        pass: request.passNumbers?.current ?? request.completedPasses + 1,
        completedPasses: request.completedPasses,
        consumedPass: false,
        attemptedSources: request.attempts,
      },
    });
  }
  if (lastAttempt !== undefined && isBlockingReviewOutcome(lastAttempt.outcome)
    && !(headBoundStop && lastAttempt.outcome === "terminal-failure"
      && REVIEW_SOURCE_CAPABILITIES[lastAttempt.sourceId]?.requiresPullRequest === true)) {
    return resolveEnvelope({
      state: "blocked",
      nextAction: "stop",
      payload: {
        lane: request.lane,
        scope,
        sourceId: lastAttempt.sourceId,
        outcome: lastAttempt.outcome,
        consumedPass: false,
        attemptedSources: request.attempts,
      },
    }, [{
      code: `source-outcome-${lastAttempt.outcome}`,
      message: `Review source '${lastAttempt.sourceId}' returned ${lastAttempt.outcome}.`,
    }]);
  }
  if (lastAttempt?.outcome === "clean" || lastAttempt?.outcome === "findings") {
    return projectConcludedAttempt(request, scope, lastAttempt, headBoundStop);
  }
  return undefined;
}

function projectConcludedAttempt(request: ReviewPolicyRequest, scope: PolicyScope,
  lastAttempt: Extract<ReviewAttempt, { reviewOperationId: string }>, headBoundStop: boolean): ReviewResolveEnvelope | undefined {
  const signal = request.verifiedTerminalSignal;
  if (signal === undefined) throw new Error("terminal attempt requires a verified terminal signal");
  if (request.heldAdditionalPass === true) return undefined;
  const responseDue = request.nextPassContext?.responseDue ?? lastAttempt.outcome === "findings";
  if (!signal.coverageAdequate && request.terminus !== undefined && request.nextPassContext?.responseDue === false) {
    return ownerAcceptedEnvelope(request, scope);
  }
  const freshRead = signal.refusedCompletion === true || request.nextPassContext?.laterRead !== undefined;
  if (freshRead && (!responseDue || request.terminalResponseSettled)) return undefined;
  const payload = { lane: request.lane, scope, sourceId: lastAttempt.sourceId, consumedPass: true as const,
    pass: request.passNumbers?.terminal ?? request.completedPasses, completedPasses: request.completedPasses,
    attemptedSources: request.attempts, verifiedTerminalSignal: projectTerminalSignal(signal) };
  if (needsCoverageSelection(request, signal)) return resolveEnvelope({
    state: "coverage-required", nextAction: "select-coverage", payload: { ...payload, responseRequired: responseDue },
  });
  const missedBar = missesFullFinalBar(request, signal);
  if (responseBlocksSuccessor(request, lastAttempt, signal, missedBar, responseDue)) return resolveEnvelope({
    state: "findings", nextAction: "respond", payload: { ...payload, postResponseAction: "resolve-next-pass" },
  });
  if (missedBar || signal.materialFix || request.additionalPassAuthorization !== undefined) return undefined;
  return headBoundStop ? ownerAcceptedEnvelope(request, scope)
    : resolveEnvelope({ state: "pass-complete", nextAction: "none", payload });
}

function needsCoverageSelection(request: ReviewPolicyRequest, signal: NonNullable<ReviewPolicyRequest["verifiedTerminalSignal"]>) {
  return !signal.coverageAdequate && signal.refusedCompletion !== true
    && !(request.additionalPassAuthorization !== undefined && isConvergedFixCheckCompleteSuccessor(request));
}

function missesFullFinalBar(request: ReviewPolicyRequest, signal: NonNullable<ReviewPolicyRequest["verifiedTerminalSignal"]>) {
  const { codeBar: bar, endsOnResponse } = request.nextPassContext ?? {};
  return request.standardReview.retrigger === "full-final" && endsOnResponse !== true
    && (bar === undefined ? isMaterialSeverity(signal.maxConfirmedSeverity) : bar.critical + bar.major > 0);
}

function responseBlocksSuccessor(request: ReviewPolicyRequest, attempt: ReviewAttempt,
  signal: NonNullable<ReviewPolicyRequest["verifiedTerminalSignal"]>, missedBar: boolean, responseDue: boolean) {
  return attempt.outcome === "findings" && !request.terminalResponseSettled
    && (signal.materialFix || (responseDue && (missedBar || signal.refusedCompletion === true)));
}

function resolveNextReviewPass(request: ReviewPolicyRequest, scope: PolicyScope): ReviewResolveEnvelope {
  const selection = selectReviewSources(request.nextPassContext?.laterRead === undefined
    ? withCeilingFixCheck(request, ceilingPassCount(request) >= request.maxPasses) : request);
  const selected = selection.laterRead?.kind === "hosted" || request.verifiedTerminalSignal?.refusedCompletion === true
    ? { ...request, chosenCoverage: selection.laterRead?.kind === "local" ? "incremental" as const : "complete" as const }
    : selection.laterRead?.kind === "local" && request.chosenCoverage === undefined
      ? { ...request, chosenCoverage: "incremental" as const } : request;
  const result = resolveSelectedReviewPass(selected, scope, selection);
  return selection.laterRead === undefined ? result : { ...result, laterRead: selection.laterRead };
}

function resolveSelectedReviewPass(request: ReviewPolicyRequest, scope: PolicyScope,
  selection: ReturnType<typeof selectReviewSources>): ReviewResolveEnvelope {
  const ceilingOverrideApplied = !incrementalNextPass(request) && (request.ceilingOverride !== undefined
    || ((request.additionalPassAuthorization !== undefined || request.heldAdditionalPass === true)
      && ceilingPassCount(request) >= request.maxPasses));
  if (selection.refusal !== null) return sourceSelectionRefusal(request, scope, selection.refusal);
  if (ceilingPassCount(request) >= request.maxPasses
    && !incrementalNextPass(request) && !ceilingOverrideApplied) {
    return resolveEnvelope({
      state: "approval-required",
      nextAction: "obtain-ceiling-override",
      payload: {
        lane: request.lane,
        scope,
        consumedPass: false,
        attemptedSources: request.attempts,
        consequence: {
          target: request.target,
          lane: request.lane,
          exhaustedPassCount: request.completedPasses,
          nextPass: nextLookPass(request),
        },
      },
    }, [{
      code: "review-pass-ceiling-exhausted",
      message: `The ${request.lane} lane has exhausted its configured pass ceiling.`,
    }]);
  }
  return resolveSelectedReviewSource(request, scope, selection, ceilingOverrideApplied);
}

function resolveSelectedReviewSource(request: ReviewPolicyRequest, scope: PolicyScope,
  selection: ReturnType<typeof selectReviewSources>, ceilingOverrideApplied: boolean): ReviewResolveEnvelope {
  const selectedSourceId = request.invocation?.mode === "force" ? request.invocation.sourceId : undefined;
  const refused = forcedSourceRefusal(request, scope, selectedSourceId);
  if (refused !== undefined) return refused;
  const effectiveSources = selection.sources;
  const sourceDiagnostics = new Map(effectiveSources.map((sourceId) => [
    sourceId,
    sourceDiagnostic(sourceId, request.lane, scope, request.target.pullRequest),
  ]));
  const ineligibleSources = effectiveSources.filter((sourceId) => sourceDiagnostics.get(sourceId) !== null);
  const diagnostics = [...sourceDiagnostics.values(), selection.reason ?? null].filter(
    (diagnostic): diagnostic is ReviewDiagnostic => diagnostic !== null,
  );
  const safelyAttempted = new Set(request.attempts
    .filter((attempt) => isSafeUnavailable(attempt.outcome))
    .map((attempt) => attempt.sourceId));
  const reservedHostedSource = sourceAwaitingPullRequest({ sources: effectiveSources, passedOver: safelyAttempted,
    lane: request.lane, scope, pullRequest: request.target.pullRequest });
  if (reservedHostedSource !== undefined) {
    return resolveEnvelope({
      state: "awaiting-change-request",
      nextAction: "open-change-request",
      payload: {
        lane: "standard",
        scope: "whole-target",
        consumedPass: false,
        attemptedSources: request.attempts,
        waitingSources: [reservedHostedSource],
      },
    }, changeRequestContinuation(diagnostics, sourceDiagnostics.get(reservedHostedSource),
      { headSha: request.target.headSha, sourceId: reservedHostedSource }));
  }
  if (ineligibleSources.length === effectiveSources.length) {
    return resolveEnvelope({
      state: "unavailable",
      nextAction: "stop",
      payload: {
        lane: request.lane,
        scope,
        consumedPass: false,
        attemptedSources: request.attempts,
        ineligibleSources,
      },
    }, [
      ...diagnostics,
      { code: "no-eligible-source", message: "No configured review source can satisfy the selected lane and scope." },
    ]);
  }
  const sourceId = effectiveSources.find((candidate) =>
    !ineligibleSources.includes(candidate) && !safelyAttempted.has(candidate));
  if (sourceId === undefined) {
    return resolveEnvelope({
      state: "unavailable",
      nextAction: "stop",
      payload: {
        lane: request.lane,
        scope,
        consumedPass: false,
        attemptedSources: request.attempts,
        ineligibleSources,
      },
    }, [
      ...diagnostics,
      { code: "safe-fallback-exhausted", message: "Every eligible review source was safely unavailable." },
    ]);
  }
  const selectedCapability = REVIEW_SOURCE_CAPABILITIES[sourceId];
  if (selectedCapability === undefined) {
    throw new Error(`eligible review source '${sourceId}' has no registered capability`);
  }
  const action = selectedCapability.nextAction === "hosted-request"
    ? errandFirstPassHostedRequest(request, scope, sourceId)
    : null;
  const coverage = nextLookCoverage(request);
  return resolveEnvelope({
    state: "ready",
    nextAction: selectedCapability.nextAction,
    ...(action === null ? {} : { action }),
    payload: {
      lane: request.lane,
      scope,
      sourceId,
      pass: nextLookPass(request),
      maxPasses: request.maxPasses,
      ...(coverage === null ? {} : { coverage }),
      consumedPass: false,
      ceilingOverrideApplied,
      attemptedSources: request.attempts,
      ineligibleSources,
    },
  }, diagnostics);
}

function forcedSourceRefusal(request: ReviewPolicyRequest, scope: PolicyScope, sourceId: string | undefined) {
  if (sourceId === undefined) return undefined;
  const diagnostic = sourceDiagnostic(sourceId, request.lane, scope, request.target.pullRequest);
  if (diagnostic === null || diagnostic.code === "source-awaits-change-request") return undefined;
  return resolveEnvelope({
    state: "unavailable", nextAction: "stop",
    payload: { lane: request.lane, scope, consumedPass: false, attemptedSources: request.attempts, ineligibleSources: [sourceId] },
  }, [diagnostic, { code: "selected-source-ineligible",
    message: `Explicitly selected review source '${sourceId}' cannot satisfy this review request.` }]);
}

function ceilingPassCount(request: ReviewPolicyRequest): number {
  return request.nextPassContext?.completePasses ?? 0;
}

function nextLookPass(request: ReviewPolicyRequest): number {
  return request.passNumbers?.next ?? request.completedPasses + 1;
}

function resolveInvalidOverrideReason(
  request: ReviewPolicyRequest,
): InvalidOverrideReason | null {
  const override = request.ceilingOverride;
  if (override === undefined) return null;
  if (!sameTarget(override.target, request.target)) return "target-mismatch";
  if (override.lane !== request.lane) return "lane-mismatch";
  if (request.chosenCoverage === "incremental") return "incremental-coverage";
  const lastAttempt = lastEligibleAttempt(request);
  const scope = request.scopeSelection?.mode ?? "whole-target";
  const terminalPassRecorded = lastAttempt !== undefined
    && (lastAttempt.outcome === "clean" || lastAttempt.outcome === "findings")
    && (scope !== "chunked" || lastAttempt.chunkSeriesComplete === true);
  // a grant given after the recorded pass is for the next one, and an earlier grant was spent on the recorded pass
  const spent = terminalPassRecorded && override.exhaustedPassCount < request.completedPasses;
  if (override.exhaustedPassCount !== request.completedPasses - (spent ? 1 : 0)) return "pass-count-mismatch";
  if (override.nextPass !== projectedCeilingPass({ completedPasses: request.completedPasses, nextLogicalPass: request.passNumbers?.next,
    terminalLogicalPass: request.passNumbers?.terminal }, override.exhaustedPassCount)) return "next-pass-mismatch";
  const terminalComplete = spent
    && (request.verifiedTerminalSignal?.effectiveCoverage === "complete" || request.verifiedTerminalSignal?.refusedCompletion === true);
  if (ceilingPassCount(request) - (terminalComplete ? 1 : 0) < request.maxPasses) return "ceiling-not-exhausted";
  return null;
}

function sameTarget(
  left: z.infer<typeof ReviewPolicyTargetSchema>,
  right: z.infer<typeof ReviewPolicyTargetSchema>,
): boolean {
  return left.repository === right.repository
    && left.pullRequest === right.pullRequest
    && left.headSha === right.headSha;
}

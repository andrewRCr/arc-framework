/** Next-pass context and the next look's coverage it settles, shared by evidence composition and the policy reducer. */
import { z } from "zod";
import { IncrementalReviewScopeSchema } from "../core/incremental-review-scope.js";
import { GitObjectIdSchema, ReviewIdentifierSchema } from "../core/gate-contract-v2-schema.js";
import { CodeBarSchema, ReviewLaneOfferSchema } from "../core/review-convergence.js";
import { ReviewPassSchema } from "../core/review-pass.js";

/** Internal facts derived from immutable results and approved responses, never command inputs. */
export const ReviewNextPassContextSchema = z.strictObject({
  completePasses: z.number().int().nonnegative(),
  convergence: z.enum(["none", "converged", "pending", "unconverged"]),
  responseDue: z.boolean(),
  /** a stack's lane ends once its response is performed, whatever grade that response deferred or rejected */
  endsOnResponse: z.literal(true).optional(),
  codeBar: CodeBarSchema.optional(),
  successorOffer: ReviewLaneOfferSchema.optional(),
  completePassSources: z.array(ReviewIdentifierSchema).readonly().optional(),
  laterRead: z.enum(["fix", "difference"]).optional(),
  carriedPredecessor: z.strictObject({
    producerId: ReviewIdentifierSchema, headSha: GitObjectIdSchema, logicalPass: ReviewPassSchema,
  }).optional(),
  incremental: z.strictObject({ basis: z.enum(["fix-check", "delta-check", "ordered-read"]), scope: IncrementalReviewScopeSchema }).nullable(),
}).readonly();
export type ReviewNextPassContext = z.infer<typeof ReviewNextPassContextSchema>;

/** the context of a complete pass of its own, which no earlier look's convergence, response or offered fix check narrows */
export function completePassContext(completePasses: number): ReviewNextPassContext {
  return { completePasses, convergence: "none", responseDue: false, incremental: null };
}


/** Require next-pass facts when standard review can run. */
export function validateReviewNextPassContext(
  request: {
    readonly sources: readonly string[];
    readonly standardReview: { readonly obligation: string };
    readonly nextPassContext?: ReviewNextPassContext;
  },
  context: z.RefinementCtx,
): void {
  if (request.sources.length > 0
    && request.standardReview.obligation !== "exempt" && request.nextPassContext === undefined) {
    context.addIssue({ code: "custom", path: ["nextPassContext"],
      message: "standard review requires repository-derived next-pass context" });
  }
}

type NextLookRequest = {
  readonly nextPassContext?: ReviewNextPassContext;
  readonly chosenCoverage?: "complete" | "incremental";
};

/** Whether the next standard look is an incremental one, which runs outside the complete-pass ceiling. */
export function incrementalNextPass(request: NextLookRequest): boolean {
  return request.chosenCoverage !== "complete" && (request.nextPassContext?.incremental != null
    || (request.chosenCoverage === "incremental" && request.nextPassContext?.laterRead !== undefined));
}

/**
 * At the ceiling a converged `full-final` look's offered fix check is the only look admitted without an override, so
 * unchosen coverage selects it. A forced hosted source or an Owner grant asks for a complete pass instead.
 */
export function withCeilingFixCheck<Request extends NextLookRequest & {
  readonly invocation?: { readonly mode: string; readonly sourceId?: string };
  readonly standardReview?: { readonly retrigger: string };
  readonly ceilingOverride?: unknown;
  readonly additionalPassAuthorization?: unknown;
}>(request: Request, atCeiling: boolean): Request {
  const forcedHosted = request.invocation?.mode === "force" && request.invocation.sourceId !== "delegated-agent";
  const granted = request.ceilingOverride !== undefined || request.additionalPassAuthorization !== undefined;
  return atCeiling && !forcedHosted && !granted && request.chosenCoverage === undefined
    && request.standardReview?.retrigger === "full-final" && request.nextPassContext?.convergence === "converged"
    ? { ...request, chosenCoverage: "incremental" } : request;
}

/** Settle the next standard look's coverage as the ceiling counts it, or null while preparation offers the choice. */
export function nextLookCoverage(request: NextLookRequest): "complete" | "incremental" | null {
  if (!incrementalNextPass(request)) return "complete";
  return request.chosenCoverage === "incremental" || request.nextPassContext?.incremental?.basis === "delta-check"
    || request.nextPassContext?.laterRead === "fix"
    ? "incremental" : null;
}

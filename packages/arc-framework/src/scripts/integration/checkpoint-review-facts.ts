/**
 * the review facts a design unit's checkpoint read, stated on its result: closure, the comparison's verdict, any held
 * pass, the host's own review and the fixes after publication that change the landing. A fact an earlier exit left
 * unread says so rather than reading as settled.
 *
 * @module
 */
import { z } from "zod";
import { ReviewCanonicalDigestSchema } from "../review-gate/core/gate-contract-v2-schema.js";
import { HostReviewStatusSchema, type HostReviewStatus } from "../review-gate/host-review.js";
import type { ReviewClosure } from "../review-gate/review-closure-schema.js";
import type { LandingFix } from "../review-gate/readiness-artifact-facts.js";
import type { IntegrationCheckpointResult } from "./checkpoint.js";

const UnevaluatedSchema = z.strictObject({ state: z.literal("unevaluated"), detail: z.string().min(1) });
const LandingFixSchema = z.strictObject({
  fixId: z.string().min(1), shippedOutcomeChanged: z.boolean(), addsDeferral: z.boolean(),
});
type ComparisonVerdict = NonNullable<ReviewClosure["comparison"]>["kind"];
const VERDICTS = ["none", "carries", "difference", "conflicted-reapplication", "reconcile-first", "could-not-run"] as const satisfies readonly ComparisonVerdict[];

export const CheckpointReviewFactsSchema = z.strictObject({
  closure: z.union([
    z.strictObject({ state: z.literal("closed") }),
    z.strictObject({ state: z.literal("open"), blockers: z.array(z.string().min(1)).min(1) }),
    UnevaluatedSchema,
  ]),
  /** the comparison's verdict, or `not-compared` where closure ran no comparison */
  comparison: z.union([
    z.strictObject({ state: z.literal("read"), verdict: z.enum(VERDICTS) }),
    z.strictObject({ state: z.literal("not-compared") }),
    UnevaluatedSchema,
  ]),
  heldPass: z.union([
    z.strictObject({ state: z.literal("none") }),
    z.strictObject({ state: z.literal("held"), decisionKey: ReviewCanonicalDigestSchema, owed: z.enum(["now", "on-pull-request"]) }),
    UnevaluatedSchema,
  ]),
  /** the host's own review, a separate observation from the hosted review ARC reserved */
  hostReview: z.union([HostReviewStatusSchema, UnevaluatedSchema]),
  /** each fix after publication whose answers change a shipped outcome or add a deferral */
  landingFixes: z.union([z.strictObject({ state: z.literal("read"), fixes: z.array(LandingFixSchema) }), UnevaluatedSchema]),
});
export type CheckpointReviewFacts = z.infer<typeof CheckpointReviewFactsSchema>;
export type CheckpointReviewObservations = { closure?: ReviewClosure; hostReview?: HostReviewStatus };

const unread = (fact: string) => ({ state: "unevaluated" as const, detail: `The checkpoint returned before it could state ${fact} for a head that can merge.` });
const notRead = (fact: string) => ({ state: "unevaluated" as const, detail: `This checkpoint's path reads no ${fact}.` });

function closureFacts(closure: ReviewClosure | undefined): Pick<CheckpointReviewFacts, "closure" | "comparison" | "heldPass"> {
  if (closure === undefined) {
    const none = notRead("review closure");
    return { closure: none, comparison: none, heldPass: none };
  }
  const blockers = [...new Set(closure.blockers.map(({ kind }) => kind))];
  const [first, ...rest] = blockers;
  const held = closure.blockers.find(blocker => blocker.kind === "additional-pass-owed");
  const owed = closure.owedOnPullRequest;
  return {
    closure: first === undefined ? { state: "closed" } : { state: "open", blockers: [first, ...rest] },
    comparison: closure.comparison === undefined ? { state: "not-compared" } : { state: "read", verdict: closure.comparison.kind },
    heldPass: held?.kind === "additional-pass-owed" ? { state: "held", decisionKey: held.decisionKey, owed: "now" }
      : owed !== undefined && "decisionKey" in owed ? { state: "held", decisionKey: owed.decisionKey, owed: "on-pull-request" }
        : { state: "none" },
  };
}

/** where the result shows it read closure, the closure it read */
function readClosureOf(result: IntegrationCheckpointResult): { closure: ReviewClosure | undefined } | null {
  if (result.state === "ready") return { closure: result.payload.closure };
  return result.state === "blocked" && result.reason === "review-closure-open" ? { closure: result.payload.closure } : null;
}

/**
 * state the review facts on a checkpoint's result, each from what the result shows the checkpoint read
 *
 * @param input - observed review facts and, for a ready singleton, any fixes that change the landing
 */
export function stateReviewFacts(result: IntegrationCheckpointResult, input: {
  observed?: CheckpointReviewObservations; landingFixes?: readonly LandingFix[] | null;
} = {}):
IntegrationCheckpointResult {
  if (result.workUnit === null) return result;
  const { observed, landingFixes } = input;
  const read = observed !== undefined && "closure" in observed ? { closure: observed.closure } : readClosureOf(result);
  const hostReview = observed?.hostReview ?? (result.state === "ready" ? result.payload.statusSummary.hostReview : undefined);
  const facts = result.reviewFacts ?? {
    ...(read === null ? { closure: unread("review closure"), comparison: unread("the comparison"), heldPass: unread("a held pass") }
      : closureFacts(read.closure)),
    hostReview: hostReview ?? (result.state === "ready" || (observed !== undefined && "hostReview" in observed)
      ? notRead("host review") : unread("the host's review")),
  };
  const reviewFacts: CheckpointReviewFacts = { ...facts,
    landingFixes: landingFixes == null
      ? result.state === "ready" ? notRead("fixes after publication") : unread("the fixes after publication")
      : { state: "read", fixes: landingFixes.map(({ fixId, shippedOutcomeChanged, addsDeferral }) =>
        ({ fixId, shippedOutcomeChanged, addsDeferral })) },
  };
  return { ...result, reviewFacts: CheckpointReviewFactsSchema.parse(reviewFacts) };
}

/**
 * the obligation level a review status states where it says review is owed.
 *
 * the level is the one the review terms the status read for that head set: a reservation's terms, or the terms a
 * recorded attempt or result was admitted under. Where the status read no terms, as before an entry request binds
 * them, the level says so rather than guessing one.
 *
 * @module
 */
import { z } from "zod";
import type { ReviewObligation } from "./policy/routing-schema.js";

/** the level of the review a status says is owed */
export const ReviewStatusObligationLevelSchema = z.enum(["required", "recommended", "unbound"])
  .describe("The level the review terms set for the owed review; unbound where no terms are bound at this head yet");
export type ReviewStatusObligationLevel = z.infer<typeof ReviewStatusObligationLevelSchema>;

/** a level the review terms set; exempt terms owe no review, so they set none */
export type BoundObligationLevel = Exclude<ReviewObligation, "exempt">;

const OWED_STATES: ReadonlySet<string> = new Set(["review-required", "approval-required", "coverage-required"]);

/** whether a status result says review is owed */
export function owesReview(result: { readonly state: string }): boolean {
  return OWED_STATES.has(result.state);
}

/** the level a set of terms gives an owed review, where the terms owe one */
export function boundObligationLevel(obligation: ReviewObligation | undefined): BoundObligationLevel | undefined {
  return obligation === "required" || obligation === "recommended" ? obligation : undefined;
}

/** what a route calls with the level the terms it read set */
export type ObligationLevelBind = (level: BoundObligationLevel | undefined) => void;

/** collect the level a route's terms set while the route is read, starting from one already read */
export function captureObligationLevel(initial?: BoundObligationLevel) {
  let level = initial;
  return {
    bind: ((bound: BoundObligationLevel | undefined) => { level = bound; }) satisfies ObligationLevelBind,
    /** the observation member stating the captured level, or none where no terms bound one */
    member: (): { obligationLevel?: BoundObligationLevel } => level === undefined ? {} : { obligationLevel: level },
  };
}

/** the level of the newest recorded attempt admitted under named terms, which only a hosted attempt records */
export function attemptsObligationLevel(attempts: readonly { readonly hosted?: { readonly requirement: {
  readonly obligation: ReviewObligation } } }[]): BoundObligationLevel | undefined {
  const named = attempts.filter(attempt => attempt.hosted !== undefined).at(-1);
  return boundObligationLevel(named?.hosted?.requirement.obligation);
}

/** state the level on a status that says review is owed; one that owes nothing states none */
export function stateObligationLevel<Result extends { readonly state: string }>(result: Result,
  level: BoundObligationLevel | undefined): Result {
  if (!owesReview(result)) return result;
  return { ...result, obligationLevel: level ?? "unbound" };
}

/** require the level on every status that says review is owed, and refuse it on one that owes nothing */
export function refineObligationLevel(result: { readonly state: string; readonly obligationLevel?: unknown },
  context: z.RefinementCtx): void {
  const stated = result.obligationLevel !== undefined;
  if (stated === owesReview(result)) return;
  context.addIssue({ code: "custom", path: ["obligationLevel"], message: stated
    ? "a status that owes no review states no obligation level"
    : "a status that says review is owed states its obligation level" });
}

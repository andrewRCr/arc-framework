/** the offer an accepted stop starts from, and the Owner's acceptance an offered one names next */
import type { z } from "zod";
import { spineRemedy } from "../../integration/spine-refusal.js";
import { continueResult, continuedResultSchema, reviewContinuation } from "./review-continuation.js";
import { ReviewStopEnvelopeSchema } from "./review-stop-command-schema.js";
import { STOP_OFFER_LIFETIME } from "./review-stop-offer-reference.js";

type StopResult = z.infer<typeof ReviewStopEnvelopeSchema>;

/** a code fix whose read the stop would cover */
export interface StoppedCodeFix { dispositionSetId: string; findingIds: readonly string[] }

/** offer the Owner an accepted stop at this head, naming each fix it leaves unread and the held pass it would release */
export function stopOfferRemedy(detail: string, { fixes = [], heldPass }: { fixes?: readonly StoppedCodeFix[]; heldPass?: string } = {}) {
  const terms = fixes.length === 0 && heldPass === undefined ? {} : { terms: { withdrawals: [],
    fixes: fixes.map(({ dispositionSetId, findingIds }) => ({ kind: "code", dispositionSetId, findingIds })),
    ...(heldPass === undefined ? {} : { heldPass }) } };
  return spineRemedy(detail, heldPass === undefined ? "Offer the Owner an accepted stop at this head"
    : `Offer the Owner an accepted stop naming the held pass ${heldPass}`, ["arc", "review", "stop", "-"],
  { schemaVersion: 1, action: "offer", ...terms });
}

/** the Owner's acceptance of an offered stop, answering the offer by its reference */
export function stopAcceptance(offerReference: string, unaskedFixes: readonly string[] = [], fixTerms?: string) {
  const offered = "The stop is offered for the Owner's acceptance.";
  return reviewContinuation({ invariant: fixTerms === undefined ? offered : `${offered} ${fixTerms}`,
    correction: "Record the Owner's acceptance", argv: ["arc", "review", "stop", "-"],
    stdin: { schemaVersion: 1, action: "accept", offerReference, judgment: { mode: "owner-accepted" } },
    supply: [
      { path: ["judgment", "covers"], detail: "What the Owner accepts the stop as covering, in the Owner's words." },
      { path: ["judgment", "reason"], detail: "Why the Owner accepts it, in the Owner's words." },
      ...(unaskedFixes.length === 0 ? [] : [{ path: ["judgment", "postPublicationFixes"], detail: "The Owner's two answers for "
        + `${unaskedFixes.join(", ")}: whether it changed a shipped outcome, and whether it adds a deferral. Repeat the answers a `
        + "launch already recorded." }]),
    ],
    reference: { value: offerReference, lifetime: STOP_OFFER_LIFETIME }, awaits: "owner-decision" });
}

function nameAfterStop(_request: unknown, result: StopResult) {
  return result.state === "offered" ? stopAcceptance(result.payload.offerReference, result.payload.offer.unaskedFixes,
    result.disclosure.fixTerms)
    : undefined;
}

export const ReviewStopCommandEnvelopeSchema = continuedResultSchema(ReviewStopEnvelopeSchema);
export const continueAfterStop = continueResult(ReviewStopEnvelopeSchema, nameAfterStop);

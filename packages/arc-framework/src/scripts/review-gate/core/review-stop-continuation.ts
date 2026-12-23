/** the Owner's acceptance an offered review stop names next */
import type { z } from "zod";
import { continueResult, continuedResultSchema, reviewContinuation } from "./review-continuation.js";
import { ReviewStopEnvelopeSchema } from "./review-stop-command-schema.js";
import { STOP_OFFER_LIFETIME } from "./review-stop-offer-reference.js";

type StopResult = z.infer<typeof ReviewStopEnvelopeSchema>;

/** the Owner's acceptance of an offered stop, answering the offer by its reference */
export function stopAcceptance(offerReference: string) {
  return reviewContinuation({ invariant: "The stop is offered for the Owner's acceptance.",
    correction: "Record the Owner's acceptance", argv: ["arc", "review", "stop", "-"],
    stdin: { schemaVersion: 1, action: "accept", offerReference, judgment: { mode: "owner-accepted" } },
    supply: [
      { path: ["judgment", "covers"], detail: "What the Owner accepts the stop as covering, in the Owner's words." },
      { path: ["judgment", "reason"], detail: "Why the Owner accepts it, in the Owner's words." },
    ],
    reference: { value: offerReference, lifetime: STOP_OFFER_LIFETIME }, awaits: "owner-decision" });
}

function nameAfterStop(_request: unknown, result: StopResult) {
  return result.state === "offered" ? stopAcceptance(result.payload.offerReference) : undefined;
}

export const ReviewStopCommandEnvelopeSchema = continuedResultSchema(ReviewStopEnvelopeSchema);
export const continueAfterStop = continueResult(ReviewStopEnvelopeSchema, nameAfterStop);

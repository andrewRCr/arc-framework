/** the Owner's acceptance an offered review stop names next */
import type { z } from "zod";
import { continueResult, continuedResultSchema, reviewContinuation } from "./review-continuation.js";
import { ReviewStopEnvelopeSchema } from "./review-stop-command-schema.js";

type StopResult = z.infer<typeof ReviewStopEnvelopeSchema>;

function nameAfterStop(_request: unknown, result: StopResult) {
  if (result.state !== "offered") return undefined;
  const { offer, offerId } = result.payload;
  return reviewContinuation({ invariant: "The stop is offered for the Owner's acceptance.",
    correction: "Record the Owner's acceptance", argv: ["arc", "review", "stop", "-"],
    stdin: { schemaVersion: 1, action: "accept", offer, offerId, judgment: { mode: "owner-accepted" } },
    supply: [
      { path: ["judgment", "covers"], detail: "What the Owner accepts the stop as covering, in the Owner's words." },
      { path: ["judgment", "reason"], detail: "Why the Owner accepts it, in the Owner's words." },
    ] });
}

export const ReviewStopCommandEnvelopeSchema = continuedResultSchema(ReviewStopEnvelopeSchema);
export const continueAfterStop = continueResult(ReviewStopEnvelopeSchema, nameAfterStop);

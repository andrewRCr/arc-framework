/** read what `arc review respond` prints for a code read, typed as the envelope it carries */
import { RespondEnvelopeSchema } from "../../src/scripts/review-gate/core/review-command-envelope.js";
import { ReviewRespondPrintedEnvelopeSchema } from "../../src/scripts/review-gate/review-respond-continuations.js";

/** check the printed result, continuation included, then return the code-read envelope without it */
export function printedRespond(value: unknown) {
  const { continuation, ...envelope } = ReviewRespondPrintedEnvelopeSchema.parse(value) as Record<string, unknown>;
  void continuation;
  return RespondEnvelopeSchema.parse(envelope);
}

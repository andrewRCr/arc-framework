/**
 * the reference an offered review stop prints, which the Owner's acceptance answers.
 *
 * no record holds an offer's terms before the stop is accepted, so the reference carries the offer it names; the
 * accept rebuilds the offer from it, compares it with the offer the checkout gives now, and refuses one that no longer
 * names it, with the offer for the same terms as the remedy.
 *
 * @module
 */
import { AcceptedStopOfferSchema, type AcceptedStopOffer, type AcceptedStopTerms } from
  "../../../lib/store/kinds/review/decision/accepted-stop-schema.js";
import { SpineRemedySchema, type SpineRemedy } from "../../integration/spine-refusal.js";
import type { OfferedReviewStop, ResponseStopPreview } from "./review-stop-command-schema.js";

const PREFIX = "arc-review-stop-offer:v1:";

/** what ends an offer's reference */
export const STOP_OFFER_LIFETIME = "It names this offer while the branch, head, base ref, review progress and terms stay "
  + "as offered; once one moves, the accept refuses it and names the offer for the same terms. Accepting it again "
  + "returns the recorded stop.";

const STOP_ARGV = ["arc", "review", "stop", "-"] as const;

/** a stop offer's reference that cannot be accepted, with what was seen and the offer that recovers */
export class ReviewStopOfferError extends Error {
  readonly code = "invalid-input" as const;
  constructor(message: string, readonly remedy: SpineRemedy) {
    super(message);
    this.name = "ReviewStopOfferError";
  }
}

/** encode the offer an acceptance answers */
export function bindReviewStopOfferReference(offer: AcceptedStopOffer): string {
  return `${PREFIX}${encodeURIComponent(JSON.stringify(AcceptedStopOfferSchema.parse(offer)))}`;
}

/** read the carried offer before comparing it with the current presentation */
export function decodeReviewStopOfferReference(reference: string): AcceptedStopOffer | undefined {
  if (!reference.startsWith(PREFIX)) return undefined;
  try {
    const parsed = AcceptedStopOfferSchema.safeParse(JSON.parse(decodeURIComponent(reference.slice(PREFIX.length))));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/** name the stop presented with a response, including one whose criteria fixes are still proposed */
export function responseStopOfferReference({ stopOffer, stopPreview }: {
  stopOffer?: OfferedReviewStop; stopPreview?: ResponseStopPreview;
}): string | undefined {
  return stopOffer?.payload.offerReference
    ?? (stopPreview === undefined ? undefined : bindReviewStopOfferReference(stopPreview.offer));
}

/** the offer command for the given terms, as the remedy of a reference the accept cannot use */
export function offerStopAgain(invariant: string, terms?: AcceptedStopTerms): SpineRemedy {
  const stdin = { schemaVersion: 1, action: "offer",
    ...(terms === undefined ? {} : { terms: { fixes: terms.fixes, withdrawals: terms.withdrawals,
      ...(terms.heldPass === undefined ? {} : { heldPass: terms.heldPass }),
      ...(terms.unaskedFixes === undefined ? {} : { unaskedFixes: terms.unaskedFixes }) } }) };
  return SpineRemedySchema.parse({ invariant, text: "Offer the stop again, then obtain the Owner's acceptance of the new offer "
    + "with its offerReference.", argv: [...STOP_ARGV], stdin });
}

/** decode an offer's reference without trusting the checkout, owner or progress it names */
export function parseReviewStopOfferReference(reference: string): AcceptedStopOffer {
  const offer = decodeReviewStopOfferReference(reference);
  if (offer !== undefined) return offer;
  const seen = `The value ${JSON.stringify(reference.slice(0, 48))} is not a stop offer reference.`;
  throw new ReviewStopOfferError(seen, offerStopAgain(seen));
}

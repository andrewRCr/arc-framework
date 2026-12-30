/** execute-bound queue selection for startup and sibling continuation */

import type { ErrandOffer } from "../inbox/offer-reference.js";
import type { QueueOfferProblem } from "../inbox/offer.js";
import { listExecuteBoundInboxEntries } from "./inbox-writer.js";

export type ExecutionNextOffer = ErrandOffer | null;

export type ExecutionOfferResolution =
  | { readonly kind: "resolved"; readonly nextOffer: ExecutionNextOffer; readonly leftOut?: QueueOfferProblem[]; readonly skipped?: QueueOfferProblem[] }
  | { readonly kind: "refused"; readonly reason: string; readonly remedy?: string; readonly code?: string; readonly foundVersion?: string };

export type ExecutionStartupOfferResolution = ExecutionOfferResolution;

/**
 * select the first readable execute-bound capture for cold startup
 *
 * @param options - current inbox bytes and optional warm parent checkout
 * @returns the first offer, or an actionable refusal while any queue entry is malformed
 */
export function resolveExecutionStartupOffer(options: {
  readonly content: string;
  readonly parentCheckoutPath: string | null;
}): ExecutionStartupOfferResolution {
  const listing = listExecuteBoundInboxEntries(options.content);
  if (listing.diagnostics.length > 0) {
    return {
      kind: "refused",
      reason: `Malformed Errand queue. ${listing.diagnostics.join(" ")}`,
    };
  }
  const next = listing.entries[0];
  if (next !== undefined) {
    return {
      kind: "resolved",
      nextOffer: {
        kind: "errand",
        key: next.title,
        parentCheckoutPath: options.parentCheckoutPath,
      },
    };
  }
  return { kind: "resolved", nextOffer: null };
}

/**
 * select the first marked capture after one execute-bound concern completes
 *
 * @param options - current inbox bytes, completed title, and optional warm parent checkout
 * @returns the next sibling offer, or a refusal when the queue cannot be proven safe
 */
export function resolveExecutionNextOffer(options: {
  readonly content: string;
  readonly completedTitle: string | null;
  readonly parentCheckoutPath: string | null;
}): ExecutionOfferResolution {
  const listing = listExecuteBoundInboxEntries(options.content);
  // fails closed where the init guidance path degrades gracefully: this path must prove the
  // completed capture is no longer execute-bound, and a capture that could not be read cannot be
  // excluded from that set
  const unreadable = listing.diagnostics[0];
  if (unreadable !== undefined) return { kind: "refused", reason: unreadable };
  const entries = listing.entries;
  const completedTitle = options.completedTitle?.trim() ?? null;
  if (completedTitle !== null && entries.some((entry) => entry.title === completedTitle)) {
    return { kind: "refused", reason: `Completed capture '${completedTitle}' is still queued.` };
  }
  const next = entries[0];
  return {
    kind: "resolved",
    nextOffer: next === undefined ? null : {
      kind: "errand",
      key: next.title,
      parentCheckoutPath: options.parentCheckoutPath,
    },
  };
}

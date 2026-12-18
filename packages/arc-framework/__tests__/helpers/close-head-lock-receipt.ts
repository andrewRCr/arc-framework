/** close lock receipts as an interrupted close under an earlier build leaves them in a checkout's HEAD.lock */

/**
 * render one receipt's exact bytes
 *
 * @param receipt - Errand slug and claim, the checkout it locked, and an optional lock generation
 * @returns the receipt as a close wrote it
 */
export function closeHeadLockReceipt(receipt: {
  slug: string;
  claimId: string;
  checkoutPath: string;
  generation?: string;
}): string {
  return `${JSON.stringify({
    version: 1,
    kind: "arc-errand-close-head-lock",
    slug: receipt.slug,
    claimId: receipt.claimId,
    checkoutPath: receipt.checkoutPath,
    generation: receipt.generation ?? "interrupted",
  })}\n`;
}

/** Ref-store transactions log state moves, stop on a rolled-back record, and classify native lock failures. */

import { updateRefTransaction, type RefChange, type RefTransactionOptions, type RefTransactionOutcome } from "../../git/ref-transaction.js";
import { isCompletedGitFailure, isGitProcessError } from "../../git/process-error.js";
import { resolve } from "node:path";
import type { RefBackendContext } from "./context.js";
import { isStateRef } from "./state-refs.js";
import { lostSavesRef } from "./rollback-refs.js";
import { rollbackRefusal } from "./rollback-refusal.js";
import { readHoldingTips, releaseSettledSaves } from "./rollback-settle.js";
import { StoreRefusalError } from "../refusal-error.js";
import { findRefGitLock, RefGitLockError } from "./git-lock.js";

interface StoreRefTransactionOptions extends Omit<RefTransactionOptions, "refUpdateSession" | "absent" | "log"> {
  oneShot?: true;
}

/**
 * Run every state transaction through its bound ports and preserve cancellation and lost races.
 *
 * Git logs each move of a state ref, and refuses the transaction while saves that one of them lost are unsettled. Saves
 * restored or set aside since are let go first; the rest stop the write as the store's refusal, whichever checkout
 * noticed the loss.
 */
export async function updateStoreRefTransaction(context: RefBackendContext, changes: readonly RefChange[],
  { oneShot, ...options }: StoreRefTransactionOptions = {}): Promise<Exclude<RefTransactionOutcome, { status: "held" }>> {
  const repository = context.repository?.gitDir ?? context.repository?.commonDir ?? resolve(options.cwd ?? context.checkoutRoot);
  const absent = [...new Set(changes.flatMap(({ ref }) => isStateRef(ref) ? [lostSavesRef(ref)] : []))];
  const refUpdateSession = oneShot ? undefined : context.operationScope?.refUpdateSession(repository, absent.length > 0);
  let outcome: RefTransactionOutcome;
  try {
    outcome = await updateRefTransaction(context, changes, { ...options, refUpdateSession,
      ...absent.length > 0 && { absent, log: "arc: update" } });
  } catch (error) {
    // Failed read-back and version probes carry their own command; neither established unchanged expected refs.
    if (!isGitProcessError(error) || !isCompletedGitFailure(error) || !error.args.includes("update-ref")) throw error;
    const lock = await findRefGitLock(context, [...changes.map(({ ref }) => ref), ...absent], changes.some(change => "delete" in change));
    if (lock) throw new RefGitLockError(lock.lock, lock.ageMs, error);
    throw error;
  }
  if (outcome.status !== "held") return outcome;
  const lost = await releaseSettledSaves(context, new Map(outcome.refs.map(({ ref, actual }) => [ref, actual])), await readHoldingTips(context));
  if (lost.size > 0) throw new StoreRefusalError(await rollbackRefusal(context, lost), true);
  return updateStoreRefTransaction(context, changes, { ...oneShot && { oneShot }, ...options });
}

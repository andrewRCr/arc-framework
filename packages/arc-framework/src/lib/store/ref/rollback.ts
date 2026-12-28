/** Notice saves that state refs lost outside ARC, and hold on to them until someone restores or sets them aside. */

import type { StoreResult } from "../refusal.js";
import type { RollbackInput, RollbackReport } from "../rollback.js";
import type { RefBackendContext } from "./context.js";
import type { RefChange } from "../../git/ref-transaction.js";
import { readRefTips } from "./batch-read.js";
import { readRefManifest } from "./manifest-read.js";
import { updateStoreRefTransaction } from "./ref-transaction.js";
import { restartOnVanishedStore } from "./repository.js";
import { KEPT_SAVES_ROOT, LOST_SAVES_ROOT, lostSavesRef, rolledBackRef } from "./rollback-refs.js";
import { rollbackRefusal } from "./rollback-refusal.js";
import { losesSaves, readHoldingTips, releaseSettledSaves } from "./rollback-settle.js";
import type { StateVersion } from "../identity.js";
import { readSyncRefs } from "./sync-graph.js";

/** The state version a backend last gave and the refs it listed for it, so that state's check needs no listing of its own. */
export interface RollbackWatch { listed?: { version: StateVersion; tips: ReadonlyMap<string, string> } }

const unchanged: RollbackReport = { compared: false, refusal: null };

/**
 * Report each record that lost saves outside ARC. A save is lost when the caller's earlier state held it and no state
 * ref, nor any version set aside, holds it now. ARC's own ends, reopens, archives and merges keep every save in some
 * ref, so they report nothing.
 *
 * The first checkout to notice a loss holds the lost saves in a ref that every checkout's writes check. With nothing
 * held and an unmoved state this starts no process. Otherwise one graph read covers every moved ref, and only a loss
 * reads retained history.
 */
export async function reportRollbacks(context: RefBackendContext, input: RollbackInput, watch: RollbackWatch): Promise<StoreResult<RollbackReport>> {
  return { status: "ok", result: await restartOnVanishedStore(context, async (bound) => {
    const seen = watch.listed?.version === input.to ? watch.listed.tips : await readRefTips(bound, { setAside: true });
    const recorded = await movedRefs(bound, input, seen), pins = tipsUnder(seen, LOST_SAVES_ROOT);
    if (recorded.size === 0 && pins.size === 0) return unchanged;
    const lost = await losesSaves(bound, [...recorded.values(), ...pins.values()],
      [...[...recorded.keys(), ...[...pins.keys()].map(rolledBackRef)].map((ref) => ownTip(seen, ref)), ...tipsUnder(seen, KEPT_SAVES_ROOT).values()]);
    if (lost || pins.size > 0) return holdLostSaves(bound, recorded);
    return unchanged;
  }) };
}

/** Compare the earlier state's refs with the current ones; a state whose manifest is gone proves nothing. */
async function movedRefs(context: RefBackendContext, { from, to }: RollbackInput, seen: ReadonlyMap<string, string>): Promise<Map<string, string>> {
  if (from === null || from === to) return new Map();
  return new Map([...await readRefManifest(context, from) ?? []].filter(([ref, tip]) => seen.get(ref) !== tip));
}

/** Name where a record is now; an ended one has left the live refs for its retained history, which Git resolves if it exists. */
function ownTip(seen: ReadonlyMap<string, string>, ref: string): string {
  return seen.get(ref) ?? ref.replace("refs/arc/", "refs/arc/history/");
}

/** Decide each record against every ref that keeps saves, then hold what is lost and release what is settled. */
async function holdLostSaves(context: RefBackendContext, recorded: ReadonlyMap<string, string>): Promise<RollbackReport> {
  const pins = await readSyncRefs(context, LOST_SAVES_ROOT), holding = await readHoldingTips(context);
  const lost = await releaseSettledSaves(context, pins, holding), changes: RefChange[] = [];
  let compared = false;
  for (const [ref, tip] of recorded) {
    if (!await losesSaves(context, [tip], holding)) continue;
    compared = true;
    const pin = lostSavesRef(ref), held = lost.get(pin);
    // an unrelated loss waits for the held one to settle; this checkout still remembers it
    if (held !== undefined && (held === tip || await losesSaves(context, [held], [tip]))) continue;
    lost.set(pin, tip);
    changes.push({ ref: pin, next: tip, expected: held ?? null });
  }
  // losing the race to another checkout's pin is safe: this checkout compares again at its next command
  for (const change of changes) await updateStoreRefTransaction(context, [change], { cwd: context.checkoutRoot });
  return { compared, refusal: lost.size === 0 ? null : await rollbackRefusal(context, lost) };
}

function tipsUnder(tips: ReadonlyMap<string, string>, root: string): Map<string, string> {
  return new Map([...tips].filter(([ref]) => ref.startsWith(root)));
}

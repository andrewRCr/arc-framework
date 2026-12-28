/** Notice saves that state refs lost outside ARC, and hold on to them until someone restores or sets them aside. */

import type { StoreRefusal, StoreResult } from "../refusal.js";
import { AdvisoryLockTimeoutError } from "../../advisory-lock.js";
import { readRecordedStates } from "../projection/recorded-states.js";
import { commitRefStep } from "./commit-step.js";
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
 * The first checkout to notice a loss holds the lost saves in a ref that every checkout's writes check, after waiting for
 * a running move as a write does. With nothing held and an unmoved state this starts no process. Otherwise one graph
 * read covers every moved ref, and only a loss reads retained history.
 */
export async function reportRollbacks(context: RefBackendContext, input: RollbackInput, watch: RollbackWatch): Promise<StoreResult<RollbackReport>> {
  const from = input.from === input.to ? null : input.from;
  try {
    for (let source = context, listed = watch.listed; ; listed = undefined) {
      const report = await restartOnVanishedStore(source, async (bound) => {
        const recorded = await possibleLosses(bound, from, listed?.version === input.to ? listed.tips : await readRefTips(bound, { setAside: true }));
        if (recorded === null) return unchanged;
        const held = await commitRefStep(bound, (physical) => holdLostSaves(physical, recorded));
        return held.status === "completed" ? held.result : null;
      });
      if (report) return { status: "ok", result: report };
      // a move ended meanwhile, so look at the store it left
      source = source.repository?.source ?? source;
      await source.operationScope?.refresh();
    }
  } catch (error) {
    if (!(error instanceof AdvisoryLockTimeoutError) || error.phase !== "acquire") throw error;
    return { status: "refused", refusal: { code: "lock-held", class: "recoverable", lock: error.lockPath,
      condition: `The lock remained held for ${error.waitedMs}ms.`,
      remedy: { text: "Wait for the holder to finish or release its lock, then retry the command." } } };
  }
}

/**
 * look for losses on behalf of every checkout of this clone, since a move deletes the store it leaves. the caller holds
 * the layout lock, so until its move ends no checkout can notice or settle another one.
 */
export async function findUnsettledSaves(source: RefBackendContext): Promise<StoreRefusal | null> {
  const common = source.repository?.commonDir;
  if (!common) throw new Error("No physical repository selected");
  let refusal: StoreRefusal | null = null;
  for (const from of [null, ...await readRecordedStates(common)]) {
    const recorded = await possibleLosses(source, from, await readRefTips(source, { setAside: true }));
    refusal = recorded === null ? null : (await holdLostSaves(source, recorded)).refusal;
  }
  return refusal;
}

/** return the refs that moved since an earlier state, or null when no save of theirs is missing and none is held */
async function possibleLosses(context: RefBackendContext, from: StateVersion | null, seen: ReadonlyMap<string, string>): Promise<ReadonlyMap<string, string> | null> {
  const recorded = await movedRefs(context, from, seen), pins = tipsUnder(seen, LOST_SAVES_ROOT);
  if (recorded.size === 0 && pins.size === 0) return null;
  const lost = await losesSaves(context, [...recorded.values(), ...pins.values()],
    [...[...recorded.keys(), ...[...pins.keys()].map(rolledBackRef)].map((ref) => ownTip(seen, ref)), ...tipsUnder(seen, KEPT_SAVES_ROOT).values()]);
  return lost || pins.size > 0 ? recorded : null;
}

/** Compare the earlier state's refs with the current ones; a state whose manifest is gone proves nothing. */
async function movedRefs(context: RefBackendContext, from: StateVersion | null, seen: ReadonlyMap<string, string>): Promise<ReadonlyMap<string, string>> {
  if (from === null) return new Map();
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

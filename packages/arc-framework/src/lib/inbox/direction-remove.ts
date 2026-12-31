/** the removal of arc entry remove for an item of a direction document, and which entry may be named as the one that stays */
import { LAST, OUTCOMES } from "../store/concurrency/outcome-document.js";
import type { Mutation } from "../store/write.js";
import type { LeftEntry } from "./decision.js";
import { finishDraft, openDraft, putAt, takeOut, type DirectionDraft } from "./direction-draft.js";
import { DIRECTION_NAMES, namesDirection } from "./direction-name.js";
import { groupOf } from "./direction-order.js";
import { keptDirection, keptPrivate, type EntryName, type EntryVerdict, type LeftVerdict } from "./left-entry.js";
import type { ResolvedDirection } from "./lists.js";

/** what a plan writes, how many entries each removed outcome left behind, null for an entry, and the items that it left */
export interface PlannedItemRemovals<Entry> { readonly writes: Mutation[]; readonly removed: ReadonlyMap<Entry, number | null>; readonly left: LeftEntry<Entry>[] }

/** plan the removals of one document as one write. an outcome's entries go to the end of the last list in the order they had.
 * the request's entries leave before its outcomes do, so that what an outcome leaves behind is what stays.
 * @param passed - the items to remove
 * @param list - their document
 */
export function planItemRemovals<Entry extends EntryName>(passed: readonly Entry[], list: ResolvedDirection): PlannedItemRemovals<Entry> {
  const left: LeftEntry<Entry>[] = [], removed = new Map<Entry, number | null>();
  let draft = openDraft(list), writes: Mutation[] = [];
  const { order } = draft, isOutcome = ({ id }: Entry): boolean => groupOf(order, id) === OUTCOMES;
  for (const entry of [...passed.filter(item => !isOutcome(item)), ...passed.filter(isOutcome)]) {
    const behind = draft.order.get(entry.id) ?? [], next = removeItem(draft, entry.id, behind);
    if (next.status === "refused") { left.push({ entry, refusal: next.refusal }); continue; }
    draft = next.result.draft;
    writes = [next.result.write];
    removed.set(entry, isOutcome(entry) ? behind.length : null);
  }
  return { writes, removed, left };
}

function removeItem(draft: DirectionDraft, id: string, behind: readonly string[]): EntryVerdict<{ draft: DirectionDraft; write: Mutation }> {
  const next = behind.reduce((moved, entry) => putAt(moved, entry, { group: LAST, before: null }), takeOut(draft, id)), write = finishDraft(next, id);
  return write.status === "refused" ? write : { status: "ok", result: { draft: next, write: write.result } };
}

/** refuse an entry that a removal may not name as the one that stays: one that those who read the list cannot see, and an item
 * of a direction document from any other list. a person's own order may name whatever its owner sees. the names alone say so,
 * before a list is read.
 * @param entry - the entry to remove, at the version its decider saw
 * @param kept - the entry that is to stay
 * @returns the refusal, or null when the removal may name it
 */
export function refuseKept(entry: EntryName & { expectedVersion: string }, kept: EntryName & { expectedVersion: string }): LeftVerdict | null {
  if (namesDirection(kept.list) && !namesDirection(entry.list)) return keptDirection(entry, kept);
  const isPrivate = kept.list === "personal" || kept.list === DIRECTION_NAMES.personal;
  if (!isPrivate || entry.list === "personal" || entry.list === DIRECTION_NAMES.personal) return null;
  return keptPrivate(kept, namesDirection(entry.list) ? entry : undefined);
}

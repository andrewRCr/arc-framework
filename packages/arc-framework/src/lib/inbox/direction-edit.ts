/** the edit of arc entry edit for an item of a direction document: what it says, and where it stands */
import type { Mutation } from "../store/write.js";
import type { LeftEntry } from "./decision.js";
import { finishDraft, openDraft, putAt, rewriteItem, type DirectionDraft } from "./direction-draft.js";
import { changeItem, readFieldChanges, readItemAlone, type DirectionFields, type ItemChanges } from "./direction-fields.js";
import { readPlace, workOutPlace, type AskedPlace, type ItemToPlace, type PlaceOptions } from "./direction-place.js";
import { refuseEntryOptions, type EntryOptions } from "./entry-options.js";
import { judgeInPlace, type EntryInPlace, type InPlaceRecords } from "./in-place.js";
import type { EntryVerdict } from "./left-entry.js";
import { isDirection, type NamedList, type ResolvedDirection } from "./lists.js";
import { failure } from "./refusals.js";
import type { InboxContext, InboxOutcome } from "./types.js";

/** an item with what a request asks of it. the options of other lists are among them, so that they can be refused. */
export interface AskedItemEdit extends EntryInPlace { edit: EntryOptions & DirectionFields & PlaceOptions & { clear?: readonly string[]; text?: string } }
/** an edit that passed: the item's new bytes, and the place it asks for, which only the plan can work out */
export interface ReadyItemEdit<Entry> extends ItemToPlace { readonly entry: Entry; readonly id: string; readonly list: ResolvedDirection; readonly raw: string; readonly place: AskedPlace | null }
/** what a plan writes, what became of each item in it, and the items that it left */
export interface PlannedItemEdits<Entry> { readonly writes: Mutation[]; readonly edited: ReadonlyMap<Entry, { outcome: "edited" | "unchanged"; version: string }>; readonly left: LeftEntry<Entry>[] }

/** judge an item's edit by what it asks for and by the item as it stands. its place is left to the plan.
 * @param entry - the item as the request names it, and the changes
 * @param records - what `readInPlace` read
 * @param context - store and identity
 */
export async function judgeItemEdit<Entry extends AskedItemEdit>(entry: Entry, records: InPlaceRecords<NamedList>, context: InboxContext): Promise<EntryVerdict<ReadyItemEdit<Entry>>> {
  const asked = readItemEdit(entry);
  if (asked.status === "refused") return asked;
  const found = await judgeInPlace(entry, records, context);
  if (found.status === "refused") return found;
  const { row, list } = found.result, { place, ...changes } = asked.result;
  if (!isDirection(list)) throw new Error(`${entry.list} is no direction document`);
  const changed = changeItem(row, changes, list);
  return changed.status === "refused" ? changed : { status: "ok", result: { entry, id: row.id, list, place, ...changed.result } };
}

/** read what an edit asks for, before the document is */
function readItemEdit({ list, id, edit }: AskedItemEdit): InboxOutcome<ItemChanges & { place: AskedPlace | null }> {
  const others = refuseEntryOptions(list, edit), fields = others ?? readFieldChanges({ list, id }, edit);
  if (fields.status === "refused") return fields;
  const place = readPlace(list, edit), { text } = edit;
  if (place.status === "refused") return place;
  if (Object.keys(fields.result).length === 0 && text === undefined && place.result === null) return failure("invalid-input", "The edit names no change.",
    "Give a field to set or clear, a new text or a place, or leave the item out of the request.");
  return { status: "ok", result: { fields: fields.result, place: place.result, ...text === undefined ? {} : { text } } };
}

/** plan the edits of each document as one write. those of one document apply in the order given, so each place is worked out in
 * the order that those before it leave; one that cannot be written leaves only its own item, whole.
 * @param passed - the edits that passed
 */
export function planItemEdits<Entry>(passed: readonly ReadyItemEdit<Entry>[]): PlannedItemEdits<Entry> {
  const documents = [...new Set(passed.map(({ list }) => list.selector))].map(name => planDocument(passed.filter(({ list }) => list.selector === name)));
  return { writes: documents.flatMap(({ writes }) => writes), edited: new Map(documents.flatMap(({ edited }) => [...edited])), left: documents.flatMap(({ left }) => left) };
}

function planDocument<Entry>(passed: readonly ReadyItemEdit<Entry>[]): PlannedItemEdits<Entry> {
  const [first] = passed, left: LeftEntry<Entry>[] = [], landed = new Map<ReadyItemEdit<Entry>, boolean>();
  if (first === undefined) return { writes: [], edited: new Map(), left };
  let draft = openDraft(first.list), write: Mutation | null = null;
  for (const item of passed) {
    const next = applyEdit(draft, item);
    if (next.status === "refused") { left.push({ entry: item.entry, refusal: next.refusal }); continue; }
    landed.set(item, next.result.draft !== draft);
    draft = next.result.draft;
    write = next.result.write ?? write;
  }
  // moves of one request can undo each other
  const isWritten = write?.action === "put" && write.content !== first.list.saved?.content;
  return { writes: write !== null && isWritten ? [write] : [], left,
    edited: new Map([...landed].map(([{ entry, raw, list }, isChanged]) => [entry, { outcome: isWritten && isChanged ? "edited" : "unchanged", version: readItemAlone(raw, list)?.version ?? "" }])) };
}

function applyEdit(draft: DirectionDraft, { id, role, raw, place, list }: ReadyItemEdit<unknown>): EntryVerdict<{ draft: DirectionDraft; write: Mutation | null }> {
  let next = rewriteItem(draft, id, raw);
  if (place !== null) {
    const at = workOutPlace(place, { role, id }, draft.order, list.selector);
    if (at.status === "refused") return at;
    next = putAt(next, id, at.result);
  }
  if (next === draft) return { status: "ok", result: { draft, write: null } };
  const write = finishDraft(next, id);
  return write.status === "refused" ? write : { status: "ok", result: { draft: next, write: write.result } };
}

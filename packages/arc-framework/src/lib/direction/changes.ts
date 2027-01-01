/** what one version of a direction document changed, worked out from two texts of it alone */
import { BLANK_END, ENTRY_ID_FIELD, itemFields, maskComments } from "../store/concurrency/entries.js";
import { entryIdProblem } from "../store/concurrency/entry-ids.js";
import { surelyUnmovedItems } from "../store/concurrency/item-order.js";
import { withoutHeading } from "../store/concurrency/last-list.js";
import { itemKey, LAST, OUTCOMES, readOutcomeDocument, TOP } from "../store/concurrency/outcome-document.js";
import { DIRECTION_CONFIG } from "../store/kinds/entry-configs.js";
import { fieldLines } from "../store/kinds/entry-fields.js";
import { parseListText, type ParsedListEntry } from "../store/kinds/entry-list.js";
import type { ChangedItem, DirectionChange, ItemPlace } from "./history-schema.js";

/** an item of one text: how it is known, where it stands, and what it says */
interface ReadItem {
  readonly named: ChangedItem;
  /** the group it stands in, and that place as a history says it */
  readonly group: string;
  readonly place: ItemPlace;
  readonly bytes: string;
  readonly fields: ReadonlyMap<string, string>;
  /** what it says beside its title and its fields */
  readonly prose: string;
  /** comments that share a heading or field line */
  readonly notes: string;
}
interface ReadText { readonly items: ReadonlyMap<string, ReadItem>; readonly own: string }

/** say why a text cannot be read as a direction document in which each item is known by its ID
 * @returns the reason, or undefined for a text that can be read. one without any item can be.
 */
export function describeUnreadable(content: string): string | undefined {
  const parsed = parseListText(content, DIRECTION_CONFIG);
  if (!parsed.success) return parsed.error;
  const problem = entryIdProblem(content, DIRECTION_CONFIG);
  if (problem === undefined) return undefined;
  return problem.kind === "duplicate" ? `Two items have the ID ${problem.id}.` : "An item has no ID.";
}

/** list what changed between two texts of a direction document
 * @param before - the text before the change, or an empty one for a document that nobody had written
 * @param after - the text after it. both can be read, as `describeUnreadable` tells.
 * @returns each change once: those of the items that the later text holds in its order, then what left, then the document's
 *   own text. an item that moved and changed has one for each. blank lines between items are no change.
 */
export function compareDirections(before: string, after: string): DirectionChange[] {
  if (before === after) return [];
  const old = readText(before), next = readText(after), unmoved = surelyUnmoved(old, next);
  const kept = [...next.items].flatMap(([key, item]): DirectionChange[] => {
    const held = old.items.get(key), { named } = item;
    if (held === undefined) return [{ kind: "added", item: named, to: item.place, after: item.bytes }];
    return [...unmoved.has(key) ? [] : [{ kind: "moved" as const, item: named, from: held.place, to: item.place }], ...compareItem(held, item)];
  });
  const left = [...old.items].filter(([key]) => !next.items.has(key))
    .map(([, { named, place, bytes }]): DirectionChange => ({ kind: "removed", item: named, from: place, before: bytes, removal: null }));
  return [...kept, ...left, ...old.own === next.own ? [] : [{ kind: "document" as const, before: old.own, after: next.own }]];
}

/** find the items that surely stand where they stood, one group at a time as a merge orders them. an entry that is now under
 * another outcome shares no group with its old place, so it moved. */
function surelyUnmoved(old: ReadText, next: ReadText): Set<string> {
  const inGroup = ({ items }: ReadText, group: string): string[] => [...items].flatMap(([key, item]) => item.group === group ? [key] : []);
  const groups = new Set([...old.items.values()].map(({ group }) => group));
  return new Set([...groups].flatMap(group => [...surelyUnmovedItems(inGroup(old, group), inGroup(next, group))]));
}

function compareItem(old: ReadItem, next: ReadItem): DirectionChange[] {
  if (old.bytes === next.bytes) return [];
  const item = next.named, changes: DirectionChange[] = [];
  if (old.named.title !== item.title) changes.push({ kind: "title", item, before: old.named.title, after: item.title });
  for (const field of new Set([...old.fields.keys(), ...next.fields.keys()])) {
    const before = old.fields.get(field) ?? null, after = next.fields.get(field) ?? null;
    if (before !== after) changes.push({ kind: "field", item, field, before, after });
  }
  const proseChanged = withoutBlankLines(old.prose) !== withoutBlankLines(next.prose), notesChanged = withoutBlankLines(old.notes) !== withoutBlankLines(next.notes);
  if (proseChanged || (notesChanged && changes.length > 0)) {
    const changed = ({ prose, notes }: ReadItem): string => [proseChanged ? prose : "", notesChanged ? notes : ""].filter(Boolean).join("\n\n");
    changes.push({ kind: "text", item, before: changed(old), after: changed(next) });
  }
  return changes.length > 0 || (!notesChanged && withoutIdentity(old.bytes) === withoutIdentity(next.bytes)) ? changes
    : [{ kind: "text", item, before: old.bytes, after: next.bytes }];
}

function readText(content: string): ReadText {
  const document = readOutcomeDocument(content, DIRECTION_CONFIG), parsed = parseListText(content, DIRECTION_CONFIG);
  if (!parsed.success) throw new Error(parsed.error);
  const entries = new Map(parsed.data.entries.map(entry => [itemKey(entry.item?.role ?? "entry", entry.id ?? ""), entry]));
  const items = new Map<string, ReadItem>(), numbers = { outcome: 0, entry: 0 }, last = new Map<string, ChangedItem>();
  for (const [key, { place: group }] of document.items) {
    const entry = entries.get(key), role = entry?.item?.role;
    if (entry?.id === undefined || role === undefined) throw new Error(`The document lost the item ${key} while it was read`);
    const named = { role, id: entry.id, title: entry.title };
    const place = { number: numbers[role] += 1, ...standing(group, items), follows: nameOf(last.get(group)) };
    items.set(key, { named, group, place, bytes: entry.bytes, fields: fieldsOf(entry), ...textOf(entry.bytes) });
    last.set(group, named);
  }
  // the last list's heading is part of the format, and comes and goes with its entries
  const texts = [document.texts.get(TOP) ?? "", withoutHeading(document.texts.get(LAST) ?? `## ${DIRECTION_CONFIG.lastList}`, DIRECTION_CONFIG.lastList)];
  return { items, own: texts.filter(text => text !== "").join("\n\n") };
}

function standing(group: string, items: ReadonlyMap<string, ReadItem>): Pick<ItemPlace, "group" | "outcome"> {
  if (group === OUTCOMES) return { group: "outcomes", outcome: null };
  if (group === TOP || group === LAST) return { group: group === TOP ? "above-outcomes" : "last-list", outcome: null };
  return { group: "under-outcome", outcome: nameOf(items.get(group)?.named) };
}

function nameOf(item: ChangedItem | undefined): ItemPlace["follows"] { return item === undefined ? null : { id: item.id, title: item.title }; }

/** an item's fields with what each says, one that belongs to the other sort of item included */
function fieldsOf({ fields, misplaced = [] }: ParsedListEntry): Map<string, string> {
  const all = new Map(Object.entries(fields).filter(([field]) => field !== "Id"));
  for (const { field, value } of misplaced) all.set(field, [...all.has(field) ? [all.get(field)] : [], value].join("; "));
  return all;
}

/** separate the prose and the full comments that overlap a title or a field */
function textOf(bytes: string): Pick<ReadItem, "prose" | "notes"> {
  const visible = maskComments(bytes), heading = visible.indexOf("\n");
  const structural = [{ start: 0, end: heading < 0 ? bytes.length : heading }, ...fieldLines(visible, itemFields(DIRECTION_CONFIG))];
  const comments = [...bytes.matchAll(/<!--[\s\S]*?(?:-->|$)/gu)], notes: string[] = [];
  let prose = "", from = 0;
  for (const { start, end } of structural) {
    if (start < from) continue;
    prose += bytes.slice(from, start);
    from = end + 1;
    for (const comment of comments) {
      if (comment.index >= end) break;
      if (comment.index < start) continue;
      notes.push(comment[0]);
      from = Math.max(from, comment.index + comment[0].length);
    }
  }
  return { notes: notes.join("\n"), prose: (prose + bytes.slice(from)).replace(/^(?:[ \t]*\r?\n)+/u, "").replace(BLANK_END, "").replace(/(\r?\n)(?:[ \t]*\r?\n)+/gu, "$1$1") };
}

function withoutBlankLines(text: string): string {
  return text.split(/\r?\n/u).filter(line => line.trim() !== "").join("\n");
}

function withoutIdentity(bytes: string): string {
  const id = ENTRY_ID_FIELD.exec(maskComments(bytes));
  const text = id === null ? bytes : bytes.slice(0, id.index) + bytes.slice(id.index + id[0].length);
  return withoutBlankLines(text);
}

/** a direction document between its reading and its one write: what each item says, where it stands, and the text that says so */
import { BLANK_END, splitEntryList } from "../store/concurrency/entries.js";
import { itemKey, LAST, OUTCOMES, readOutcomeDocument, TOP, type OutcomeDocument } from "../store/concurrency/outcome-document.js";
import { ENTRY_CONFIGS } from "../store/kinds/entry-configs.js";
import type { Mutation } from "../store/write.js";
import { groupOfItem, itemsInOrder, placeItem, standsAt, takeItem, type DirectionOrder, type ItemPlace } from "./direction-order.js";
import type { EntryVerdict } from "./left-entry.js";
import { refuseHidden } from "./list-readback.js";
import type { ResolvedDirection } from "./lists.js";

/** what each document starts with when a command writes its first item */
const FIRST_TEXTS: Readonly<Record<ResolvedDirection["kind"], string>> = {
  "project-vector/direction": `# Direction: the project's order

_What this project wants, in order, each with the reason for its place. ARC shows where the work stands, so don't write
that here._
`,
  "user-vector/direction": `# Direction: my order

_Once ARC publishes this, anyone who can read the place it publishes to can read it, earlier versions included._
`,
};

/** a document as a request is changing it. each change gives a new draft, so one that would not read back is dropped whole. */
export interface DirectionDraft {
  readonly list: ResolvedDirection;
  /** the document as it was read, its last list last */
  readonly source: OutcomeDocument;
  readonly order: DirectionOrder;
  /** each item's bytes by its ID */
  readonly texts: ReadonlyMap<string, string>;
  /** the items that were added or moved, which get one blank line on each side. everything else keeps those it had. */
  readonly moved: ReadonlySet<string>;
}

/** start from a document as it was read
 * @param list - the document, whose items were found to have an ID each
 */
export function openDraft(list: ResolvedDirection): DirectionDraft {
  const content = list.saved?.content ?? "", source = readOutcomeDocument(content.trim() === "" ? FIRST_TEXTS[list.kind] : content, ENTRY_CONFIGS[list.kind]);
  const items = [...source.items.values()].map(({ entry }) => ({ id: entry.id ?? "", bytes: entry.bytes, group: groupOfItem(entry) }));
  const order = new Map([TOP, OUTCOMES, LAST, ...items.map(({ group }) => group)].map(group => [group, items.filter(item => item.group === group).map(({ id }) => id)]));
  return { list, source, order, texts: new Map(items.map(({ id, bytes }) => [id, bytes])), moved: new Set() };
}

/** give an item new bytes where it stands
 * @param draft - the document
 * @param id - the item
 * @param raw - its bytes, which can be those it has
 * @returns the document, the same one when nothing changes
 */
export function rewriteItem(draft: DirectionDraft, id: string, raw: string): DirectionDraft {
  return draft.texts.get(id) === raw ? draft : { ...draft, texts: new Map([...draft.texts, [id, raw]]) };
}

/** put an item in its place: one that is there already moves with everything under it, and any other is added
 * @param draft - the document
 * @param id - the item
 * @param place - its place in the draft's own order
 * @param raw - a new item's bytes
 * @returns the document, the same one when the item stands there already
 */
export function putAt(draft: DirectionDraft, id: string, place: ItemPlace, raw?: string): DirectionDraft {
  if (standsAt(draft.order, id, place)) return draft;
  return { ...draft, order: placeItem(draft.order, id, place), moved: new Set([...draft.moved, id]), ...raw === undefined ? {} : { texts: new Map([...draft.texts, [id, raw]]) } };
}

/** take an item out. an outcome's entries have no place then, so each needs one before the document is written.
 * @param draft - the document
 * @param id - the item
 */
export function takeOut(draft: DirectionDraft, id: string): DirectionDraft {
  return { ...draft, order: takeItem(draft.order, id), texts: new Map([...draft.texts].filter(([other]) => other !== id)) };
}

/** write the document out and read it back whole before it is sent: every item at the place that the changes made one after
 * another give it, each with its own bytes, and the texts around them as they were
 * @param draft - the document with every change
 * @param id - the item changed last, for the refusal
 * @returns the write over the version read, or an `invalid-text` refusal that names what hides the rest
 */
export function finishDraft(draft: DirectionDraft, id: string): EntryVerdict<Mutation> {
  const { list } = draft, content = writeDraft(draft);
  return readsBack(content, draft) ? { status: "ok", result: { action: "put", reference: list.reference, content, expected: list.saved?.version ?? null } } : refuseHidden(id, list);
}

/** one stretch of the written document: an item, or one of the texts around them, with the blank lines it had below it */
interface Block { readonly id: string; readonly group: string; readonly text: string; readonly gap: string | undefined }

function writeDraft(draft: DirectionDraft): string {
  const { source, moved } = draft, newline = source.newline ?? "\n", blocks = blocksOf(draft);
  const isSetApart = (block: Block, next: Block): boolean => moved.has(block.id) || moved.has(next.id) || (moved.has(block.group) && next.group !== block.group);
  return blocks.map((block, index) => {
    const next = blocks[index + 1];
    if (next === undefined) return block.text + source.end;
    const kept = isSetApart(block, next) ? undefined : block.gap;
    // only a text above the first item that says nothing goes without a line end
    return block.text + (kept !== undefined && (block.text === "" || kept.includes("\n")) ? kept : block.text === "" ? "" : `${newline}${newline}`);
  }).join("");
}

function blocksOf({ source, order, texts, list }: DirectionDraft): Block[] {
  const items = itemsInOrder(order).map(({ id, group }): Block => ({ id, group, text: texts.get(id) ?? "", gap: source.gaps.get(itemKey(group === OUTCOMES ? "outcome" : "entry", id)) }));
  const around = (key: string, text: string): Block => ({ id: key, group: key, text, gap: source.gaps.get(key) }), last = lastListText({ source, order, list });
  const at = items.findIndex(({ group }) => group === LAST), before = at < 0 ? items : items.slice(0, at);
  return [around(TOP, source.texts.get(TOP) ?? ""), ...before, ...last === undefined ? [] : [around(LAST, last)], ...items.slice(before.length)];
}

/** the last list's heading with its own text. a document gets the heading with the first entry that needs it, and keeps it. */
function lastListText({ source, order, list }: Pick<DirectionDraft, "source" | "order" | "list">): string | undefined {
  return source.texts.get(LAST) ?? (order.get(LAST)?.length ? `## ${ENTRY_CONFIGS[list.kind].lastList}` : undefined);
}

function readsBack(content: string, draft: DirectionDraft): boolean {
  const { parts } = splitEntryList(content, ENTRY_CONFIGS[draft.list.kind]), items = parts.filter(part => part.kind === "entry"), expected = itemsInOrder(draft.order);
  // an item that was given no place would otherwise be lost without a sign
  const inPlace = items.length === expected.length && expected.length === draft.texts.size && expected.every(({ id, group }, index) => {
    const item = items[index];
    return item !== undefined && item.id === id && groupOfItem(item) === group && item.bytes === draft.texts.get(id);
  });
  const around = parts.flatMap(part => part.kind === "entry" ? [] : part.bytes.replace(BLANK_END, "") || []);
  const texts = [draft.source.texts.get(TOP), lastListText(draft)].flatMap(text => text || []);
  return inPlace && around.length === texts.length && around.every((text, index) => text === texts[index]);
}

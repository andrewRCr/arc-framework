/** one outcome list taken apart for a merge: its items with where each stands, its other text, and the blank lines between */
import { BLANK_END, outcomeBlocks, splitEntryList, type ListEntry, type OutcomeListConfig } from "./entries.js";
import { withLastListLast } from "./last-list.js";

/** the text above the first item, and the place of the entries that stand there */
export const TOP = "top";
/** the last list's heading with its own text, and the place of its entries */
export const LAST = "last";
/** the place of every outcome */
export const OUTCOMES = "outcomes";

/** where an item stands: `TOP`, `LAST` or the key of the outcome above it, and `OUTCOMES` for an outcome */
export interface PlacedItem { readonly place: string }
/** an item as one document holds it */
export interface HeldItem extends PlacedItem { readonly entry: ListEntry }

/** a document in blocks, each known by a key: `TOP`, `LAST` or an item's own */
export interface OutcomeDocument {
  /** the document's text, its last list last */
  readonly content: string;
  /** the line end it is written with, or undefined when it has none */
  readonly newline: "\n" | "\r\n" | undefined;
  /** each item by its key, in order */
  readonly items: ReadonlyMap<string, HeldItem>;
  /** the text above the first item, empty or not, and the last list's heading with its text when there is one, both without
   * the blank lines below */
  readonly texts: ReadonlyMap<string, string>;
  /** the line end and the blank lines after each block but the last, which `end` has */
  readonly gaps: ReadonlyMap<string, string>;
  readonly end: string;
}

/** name an item so that an outcome and an entry with one ID stay two items
 * @param role - what the item is
 * @param id - its ID
 * @returns its key
 */
export function itemKey(role: "outcome" | "entry", id: string): string { return `${role}:${id}`; }

/** take a document apart, its last list last wherever its heading stands
 * @param written - the document as it is stored or saved
 * @param config - its grammar
 * @returns its blocks
 * @throws when an item has no ID, or two of one kind share one
 */
export function readOutcomeDocument(written: string, config: OutcomeListConfig): OutcomeDocument {
  const content = withLastListLast(written, config), newline = content.includes("\r\n") ? "\r\n" : content.includes("\n") ? "\n" : undefined;
  const entries = splitEntryList(content, config).parts.filter(part => part.kind === "entry");
  const items = new Map<string, HeldItem>(), texts = new Map<string, string>(), gaps = new Map<string, string>();
  let last = TOP, end = "";
  for (const block of outcomeBlocks(content, config)) {
    if (block.kind !== "top") gaps.set(last, end);
    if (block.kind === "outcome" || block.kind === "entry") {
      const entry = entries[items.size], key = itemKey(block.kind, entry?.id ?? "");
      if (entry?.id === undefined || items.has(key)) throw new Error("Entries need distinct managed IDs before merge");
      items.set(key, { entry, place: placeOf(entry) });
      [last, end] = [key, entry.separator];
      continue;
    }
    const text = content.slice(block.start, block.end), blank = BLANK_END.exec(text)?.[0] ?? "";
    [last, end] = [block.kind === "top" ? TOP : LAST, blank];
    // only a document that hides the rest of itself in an open comment still has the last list twice
    texts.set(last, [...block.kind === "top" ? [] : [texts.get(LAST)].filter(held => held !== undefined), text.slice(0, text.length - blank.length)].join(`${newline}${newline}`));
  }
  return { content, newline, items, texts, gaps, end };
}

/** list a document's items in order, each with where it stands, its last list last
 * @param content - the document's text
 * @param config - its grammar
 * @returns for each item its key and place on one line, or undefined while it has no ID
 */
export function itemPlaces(content: string, config: OutcomeListConfig): (string | undefined)[] {
  return splitEntryList(withLastListLast(content, config), config).parts.flatMap(part => part.kind !== "entry" ? []
    : [part.id === undefined ? undefined : `${itemKey(part.item?.role ?? "entry", part.id)} ${placeOf(part)}`]);
}

function placeOf({ item }: ListEntry): string {
  if (item?.role !== "entry") return OUTCOMES;
  return item.place === "under-outcome" ? itemKey("outcome", item.outcome ?? "") : item.place === "last-list" ? LAST : TOP;
}

/** what a check sees of a document: its items in the order a reader takes them, where each one stands, and the text around them */
import { outcomeBlocks, splitEntryList, type ListEntry } from "../../../../src/lib/store/concurrency/entries.js";
import { DIRECTION_CONFIG } from "../../../../src/lib/store/kinds/entry-configs.js";
import { readOrderConfirmed, writeOrderConfirmed } from "../../../../src/lib/store/kinds/order-confirmed.js";

/** the list that the outcomes themselves stand in */
export const OUTCOMES = "the outcomes";
/** the entries above the first outcome */
export const ABOVE = "above every outcome";
/** the entries of the last list */
export const LAST = "the last list";

/** one item, and the list it stands in: one of the three above, or the ID of the outcome that an entry stands under */
export interface ReadItem { readonly id: string; readonly list: string; readonly text: string }
/** a document as the checks compare it */
export interface ReadDocument {
  readonly content: string;
  readonly items: readonly ReadItem[];
  readonly byId: ReadonlyMap<string, ReadItem>;
  readonly lists: ReadonlyMap<string, readonly string[]>;
  readonly line: string | undefined;
  /** the text above the first item but for `Order confirmed`, and the last list's own, undefined without that list. both are
   * without the blank lines around them. */
  readonly top: string;
  readonly last: string | undefined;
}

function listOf({ item, section }: ListEntry): string {
  if (item === undefined) throw new Error("The document was not read as a list of outcomes");
  if (item.role === "outcome") return OUTCOMES;
  return item.place === "under-outcome" ? item.outcome ?? `an outcome without an ID (${section})` : item.place === "last-list" ? LAST : ABOVE;
}

function withoutBlankEnds(text: string): string { return text.replace(/^(?:[ \t]*\r?\n)+/u, "").trimEnd(); }

/** read a document for the checks
 * @param content - its text
 * @returns its items, those of the last list last wherever its heading stands, and its other text
 */
export function readDocument(content: string): ReadDocument {
  const parts = splitEntryList(content, DIRECTION_CONFIG).parts.filter(part => part.kind === "entry");
  const read = parts.map(part => ({ id: part.id ?? `an item without an ID (${part.bytes.split("\n")[0] ?? ""})`, list: listOf(part), text: part.bytes }));
  const items = [...read.filter(({ list }) => list !== LAST), ...read.filter(({ list }) => list === LAST)], lists = new Map<string, string[]>();
  for (const { id, list } of items) lists.set(list, [...lists.get(list) ?? [], id]);
  const other = writeOrderConfirmed(content, undefined, DIRECTION_CONFIG), blocks = outcomeBlocks(other, DIRECTION_CONFIG);
  const own = (kind: string): string[] => blocks.filter(block => block.kind === kind).map(({ start, end }) => other.slice(start, end));
  // a document takes one last list, and what a merge let out as a second one shows in the check of that heading
  const [last] = own("last-list").map(text => withoutBlankEnds(text.slice(text.search(/\r?\n|$/u))));
  return { content, items, byId: new Map(items.map(item => [item.id, item])), lists, line: readOrderConfirmed(content, DIRECTION_CONFIG), top: withoutBlankEnds(own("top").join("")), last };
}

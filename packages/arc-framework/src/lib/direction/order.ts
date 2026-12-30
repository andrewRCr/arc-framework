/** the order that a direction document gives its items: which outcome each entry stands under, and the place of each */
import type { ParsedEntryList, ParsedListEntry } from "../store/kinds/entry-list.js";

/** an item with its place, from 1: an outcome's among the outcomes, an entry's among all the entries of the document */
export interface PlacedItem { readonly item: ParsedListEntry; readonly place: number }
/** an outcome and the entries beneath it, or, without one, entries that serve none */
export interface OrderGroup { readonly outcome: PlacedItem | null; readonly entries: readonly PlacedItem[] }

/** read the order of a document's items
 * @param document - a document parsed by the grammar of direction documents
 * @returns the entries above the first outcome, each outcome with its entries, and the last list, wherever its heading
 *   stands. a group of entries that serve none is left out when it is empty.
 */
export function readOrder({ entries }: Pick<ParsedEntryList, "entries">): readonly OrderGroup[] {
  const groups: { outcome: ParsedListEntry | null; entries: ParsedListEntry[] }[] = [{ outcome: null, entries: [] }], last: ParsedListEntry[] = [];
  for (const entry of entries) {
    if (entry.item?.role === "outcome") groups.push({ outcome: entry, entries: [] });
    else (entry.item?.place === "last-list" ? last : groups.at(-1)?.entries)?.push(entry);
  }
  let outcomes = 0, placed = 0;
  return [...groups, { outcome: null, entries: last }].filter(group => group.outcome !== null || group.entries.length > 0)
    .map(group => ({ outcome: group.outcome === null ? null : { item: group.outcome, place: ++outcomes },
      entries: group.entries.map(item => ({ item, place: ++placed })) }));
}

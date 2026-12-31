/** the order of a direction document apart from what its items say: which item stands where, and what a change makes of it */
import type { ListEntry } from "../store/concurrency/entries.js";
import { LAST, OUTCOMES, TOP } from "../store/concurrency/outcome-document.js";

/** the items of each group in order, by their IDs. the groups are `OUTCOMES`, the entries above every outcome (`TOP`), those
 * in the last list (`LAST`), and each outcome's own entries under its ID. */
export type DirectionOrder = ReadonlyMap<string, readonly string[]>;
/** a place in an order: in this group, in front of the item named or at its end */
export interface ItemPlace { readonly group: string; readonly before: string | null }
/** an item as its order has it */
export interface PlacedItem { readonly id: string; readonly group: string }

/** find the group that an item of a document stands in
 * @param item - the item as the document was split
 */
export function groupOfItem({ item }: Pick<ListEntry, "item">): string {
  if (item?.role !== "entry") return OUTCOMES;
  return item.place === "under-outcome" ? item.outcome ?? "" : item.place === "last-list" ? LAST : TOP;
}

/** find the group that an ID stands in
 * @param order - the document's order
 * @param id - an item's ID
 * @returns the group, or undefined when no item has the ID
 */
export function groupOf(order: DirectionOrder, id: string): string | undefined {
  return [...order].find(([, ids]) => ids.includes(id))?.[0];
}

/** whether an item has a place already */
export function standsAt(order: DirectionOrder, id: string, { group, before }: ItemPlace): boolean {
  const ids = order.get(group) ?? [], at = ids.indexOf(id);
  return at >= 0 && (ids[at + 1] ?? null) === before;
}

/** put an item in its place, out of the one it had if it had any. an outcome's entries go where it goes, since they are known
 * by it. */
export function placeItem(order: DirectionOrder, id: string, { group, before }: ItemPlace): DirectionOrder {
  const rest = takeItem(order, id), ids = rest.get(group) ?? [], at = before === null ? ids.length : ids.indexOf(before);
  if (at < 0) throw new Error(`${before ?? ""} does not stand in the group that a place names it in`);
  return new Map([...rest, [group, [...ids.slice(0, at), id, ...ids.slice(at)]]]);
}

/** take an item out. an outcome's entries are left without a place until each is given one. */
export function takeItem(order: DirectionOrder, id: string): DirectionOrder {
  return new Map([...order].map(([group, ids]) => [group, ids.filter(other => other !== id)]));
}

/** list every item as the document has them from its top to its end */
export function itemsInOrder(order: DirectionOrder): PlacedItem[] {
  const inGroup = (group: string): PlacedItem[] => (order.get(group) ?? []).map(id => ({ id, group }));
  return [...inGroup(TOP), ...inGroup(OUTCOMES).flatMap(outcome => [outcome, ...inGroup(outcome.id)]), ...inGroup(LAST)];
}

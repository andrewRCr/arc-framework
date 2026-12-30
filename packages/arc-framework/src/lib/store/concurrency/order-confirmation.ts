/** what a merged outcome list says of when a person last stood behind its order. the rules see items by ID, kind, order and
 * outcome, and never by their text. */
import type { TakenConfirmation } from "./entries.js";
import type { OutcomeDocument, PlacedItem } from "./outcome-document.js";
import type { Copies } from "./three-way.js";

const UNCONFIRMED = "unconfirmed";

/** choose the line of a merged document. the first of these that applies decides:
 * - both copies changed the order, and not in the same way: a person has to look again
 * - an item that one copy took out came back: a person has to look again
 * - a copy's line turned to say so since the base: that question still stands
 * - one copy changed the order: its line, since a confirmation in the other copy was for another order
 * - otherwise the line that a copy changed, and the later date when both did
 * @param documents - the base and the two copies
 * @param lines - the line that each of them has
 * @param merged - every item of the merged document, by its key
 * @returns the line to take over, or `unconfirmed`
 */
export function chooseConfirmation({ base, current, incoming }: Copies<Pick<OutcomeDocument, "items">>, lines: Copies<TakenConfirmation>,
  merged: ReadonlyMap<string, PlacedItem>): TakenConfirmation | typeof UNCONFIRMED {
  const changed = [current, incoming].map(({ items }) => changesOrder(base.items, items));
  const alike = orderAmong(current.items, merged) === orderAmong(incoming.items, merged);
  const cameBack = [...merged.keys()].some(key => base.items.has(key) && !(current.items.has(key) && incoming.items.has(key)));
  const turned = lines.base.value !== UNCONFIRMED && [lines.current, lines.incoming].some(({ value }) => value === UNCONFIRMED);
  if ((changed.every(Boolean) && !alike) || cameBack || turned) return UNCONFIRMED;
  if (changed.some(Boolean) && !changed.every(Boolean)) return changed[0] ? lines.current : lines.incoming;
  if (lines.current.written === lines.base.written) return lines.incoming;
  if (lines.incoming.written === lines.base.written) return lines.current;
  return isLater(lines.current, lines.incoming) ? lines.current : lines.incoming;
}

/** a copy changed the order when it has an item the base lacks, or has those they share in another order or place. taking
 * one out is no change. */
function changesOrder(base: ReadonlyMap<string, PlacedItem>, copy: ReadonlyMap<string, PlacedItem>): boolean {
  return [...copy.keys()].some(key => !base.has(key)) || orderAmong(copy, base) !== orderAmong(base, copy);
}

/** write a document's order down, of the items that another one has too */
function orderAmong(items: ReadonlyMap<string, PlacedItem>, others: ReadonlyMap<string, unknown>): string {
  return [...items].flatMap(([key, { place }]) => others.has(key) ? [`${key} ${place}`] : []).join("\n");
}

/** of two lines that both copies changed, a date counts before none, and what is written tells two alike apart */
function isLater(one: TakenConfirmation, other: TakenConfirmation): boolean {
  return (one.value ?? "") === (other.value ?? "") ? one.written > other.written : (one.value ?? "") > (other.value ?? "");
}

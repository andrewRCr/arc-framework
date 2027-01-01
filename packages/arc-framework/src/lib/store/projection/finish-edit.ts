/** what a save adds to an edited list by itself, once the entries have back the IDs that the edit took out */
import { localCalendarDate } from "../../local-calendar-date.js";
import type { EntryListConfig } from "../concurrency/entries.js";
import { withLastListLast } from "../concurrency/last-list.js";
import { confirmEditedOrder, orderConfirmationProblem } from "../kinds/order-confirmed.js";

/**
 * put the last list of a list whose headings are its items at the end, and the day on its order where the edit added,
 * moved or removed an item. Every other list stays as it was typed.
 * @param content - the edited text
 * @param before - the text the file came from, or an empty one for a first file
 * @param grammar - the kind's entry grammar, if it has one
 * @param today - the day of the save
 * @returns the text to write
 */
export function finishEdit(content: string, before: string, grammar: EntryListConfig | undefined, today: string): string {
  if (grammar?.shape !== "outcomes" || orderConfirmationProblem(content, grammar) !== undefined) return content;
  return confirmEditedOrder(withLastListLast(content, grammar), before, today, grammar);
}

/** give the day of a save: the one it was prepared under where the store replays it, else the machine's own */
export function saveDay(context: { readonly today?: string; readonly now?: () => Date }): string {
  return context.today ?? localCalendarDate(context.now?.() ?? new Date());
}

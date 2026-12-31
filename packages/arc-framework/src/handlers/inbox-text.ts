/** the words that readers of an inbox share: where an entry went, why it is set apart or was removed before, and what could not be read */
import type { z } from "zod";
import type { EntryHome } from "../lib/inbox/entry-readings.js";
import type { PastRemovalSchema } from "../lib/inbox/past-removals.js";
import type { SetApartReason } from "../lib/inbox/set-apart.js";
import type { InboxWarning } from "../lib/inbox/types.js";
import { localCalendarDate } from "../lib/local-calendar-date.js";
import { describeMalformedEntry, MALFORMED_ENTRY_REMEDY, type MalformedListEntry } from "../lib/store/kinds/entry-list.js";

/** say why an entry is set apart, in a clause without a final period
 * @param reason - one of its reasons
 */
export function describeSetApart(reason: SetApartReason): string {
  switch (reason.kind) {
    case "in-flight": return `in flight in partial Errand ${reason.errand}`;
    case "survivor": return `edited after it moved to ${describeHome(reason.home)}`;
    case "conflict": return `in conflict. ${reason.reason}`;
    case "malformed": return `malformed. ${reason.reason}`;
  }
}

/** name the place an entry went to
 * @param home - the place, with whether a design unit or an Errand is still open
 */
export function describeHome({ list, identity, name, type, state }: EntryHome): string {
  if (list === "project") return "the project inbox";
  if (list === "personal") return `the personal inbox of ${identity ?? "another person"}`;
  if (name !== undefined) return `${type === "errand" ? "Errand" : "design unit"} ${name}`;
  return `${list}, ${state === "ended" ? "which has ended" : "whose record cannot be read"}`;
}

/** say how, when and by whom an entry was removed before, and why
 * @param removal - one recorded removal of it
 */
export function describeRemoval({ kind, removedAt, removedBy, from, reason }: z.infer<typeof PastRemovalSchema>): string {
  return `${kind} on ${localCalendarDate(new Date(removedAt))} by ${removedBy}, from ${from.list}: ${reason}`;
}

/** write what a read could not take in, one line for each
 * @param warnings - the result's warnings, if it has any
 */
export function warningText(warnings: readonly InboxWarning[] = []): string {
  return warnings.map(({ code, reason }) => `Warning [${code}]: ${reason}\n`).join("");
}

/** name each entry that its list's grammar refuses, with how to repair them
 * @param malformed - those entries, if the listing has any
 */
export function malformedText(malformed: readonly Pick<MalformedListEntry, "id" | "section" | "title" | "reason">[] = []): string {
  if (malformed.length === 0) return "";
  return `${warningText(malformed.map(entry => ({ code: "record-malformed", reason: `${describeMalformedEntry(entry)}: ${entry.reason}` })))}${MALFORMED_ENTRY_REMEDY}\n`;
}

/** what an open partial Errand in this clone means for a command that writes an entry */
import { readPartialErrand, type PartialErrandRead } from "./in-flight-entry.js";
import { entryInFlight, type EntryName, type LeftVerdict } from "./left-entry.js";
import { legacyOriginCandidates } from "./partial-origin.js";
import type { InboxContext, InboxRow, InboxWarning } from "./types.js";

/** read the clone's open partial Errand from its primary checkout's marker, just before a write that it may hold back
 * @param context - names the worktree the command runs in
 * @returns the reading; a context that names no worktree finds none open
 */
export function readInFlight({ checkout }: InboxContext): Promise<PartialErrandRead> {
  return checkout === undefined ? Promise.resolve({ kind: "none" }) : readPartialErrand({ checkoutRoot: checkout.root, exec: checkout.exec, primary: checkout.primary });
}

/** decide whether an entry is in flight: a partial Errand works on it where it lies, so only that Errand's close writes it
 * @param entry - the entry as the request names it
 * @param found - its row, for an Errand that recorded only a title, and the inbox it is in, null for any other list
 * @param read - the clone's partial Errand
 * @returns why the entry is left, or null when no Errand that could be read holds it
 */
export function leaveInFlight(entry: EntryName, found: { row: InboxRow; inbox: "personal" | "project" | null }, read: PartialErrandRead): LeftVerdict | null {
  const errand = errandInFlight(found.row, found.inbox, read);
  return errand === null ? null : entryInFlight(entry, errand);
}

/** name the partial Errand that works on an entry where it lies
 * @param row - the entry's row, for an Errand that recorded only a title
 * @param inbox - the inbox it is in, null for any other list
 * @param read - the clone's partial Errand
 * @returns the Errand's name, or null when no Errand that could be read holds the entry
 */
export function errandInFlight(row: InboxRow, inbox: "personal" | "project" | null, read: PartialErrandRead): string | null {
  if (read.kind !== "open" || read.entry === null) return null;
  const holds = read.entry.kind === "id" ? read.entry.list === inbox && read.entry.id === row.id
    : inbox === "personal" && legacyOriginCandidates([row], read.entry.title).length > 0;
  return holds ? read.errand : null;
}

/** report a partial Errand that could not be looked for. it stops nothing: at worst a finished entry stays listed.
 * @param read - the clone's partial Errand
 * @returns the report for a write's result, or null when the reading was complete
 */
export function unreadInFlight(read: PartialErrandRead): InboxWarning | null {
  return read.kind !== "unreadable" ? null : { code: "partial-errand-unread",
    reason: `${read.reason}. A partial Errand open in this clone may hold an entry that was written.` };
}

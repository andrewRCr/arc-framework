/** what every write that takes an entry out of its list checks and records about it */
import type { RemovalRecord } from "../store/removal-record.js";
import { openCommentAt } from "./entry-text.js";
import type { LeftVerdict } from "./left-entry.js";
import type { ResolvedEntryList } from "./lists.js";
import { failure } from "./refusals.js";
import type { InboxRow } from "./types.js";

/** say what a write records about an entry it takes out of a list
 * @param list - the list the entry leaves
 * @param row - the entry as listed there
 * @param why - the kind and reason of its removal, and the entry that stays in its place if there is one
 * @param removedBy - the remover's identity
 */
export function removalRecord(list: ResolvedEntryList, row: InboxRow, why: Pick<RemovalRecord, "kind" | "reason" | "kept">, removedBy: string): RemovalRecord {
  const capturedBy = row.fields["Captured by"];
  return { list: list.reference, id: row.id, title: row.title, ...why, ...(capturedBy ? { capturedBy } : {}), removedBy };
}

/** leave an entry that would take others along: a comment it never closes hides what follows it, which its list then
 * reads as this entry's own text
 * @param list - the list whose text the entry is to leave, whole or for a new text of its own
 * @param row - the entry as listed there
 * @param change - what is to be done to the entry, as the reason says it
 * @returns why the entry is left, or null when it goes alone
 */
export function leaveHiding({ selector }: Pick<ResolvedEntryList, "selector">, row: Pick<InboxRow, "id" | "raw">, change: "removing" | "replacing" = "removing"): LeftVerdict | null {
  return openCommentAt(row.raw) === null ? null : failure("invalid-text", `Entry ${selector}:${row.id} opens a comment and never closes it, so ${change} it would also remove whatever that comment hides.`,
    "Close that comment in the projected list and run arc save, then list the entry again and retry.");
}

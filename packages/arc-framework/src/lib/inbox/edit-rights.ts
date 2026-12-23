/** who may change an entry where it is: whoever may edit its list's file */
import type { Slug } from "../kernel/index.js";
import { readProjectionEditRights } from "../store/projection/rights.js";
import { mayRemoveEntry } from "./admission.js";
import type { EntryName, LeftVerdict } from "./left-entry.js";
import type { ResolvedEntryList } from "./lists.js";
import { failure, withProvenance } from "./refusals.js";
import type { InboxContext, InboxOutcome } from "./types.js";

/** whether the caller may edit a list's file, and otherwise whose it is, where that is known */
export type ListEditRights = { kind: "editable" } | { kind: "protected"; owner: string | null };

/** read the caller's right to edit a list's file
 * @param list - the list, as resolved
 * @param identity - the caller
 * @param context - store and worktree
 */
export async function readListEditRights(list: ResolvedEntryList, identity: Slug, context: InboxContext): Promise<InboxOutcome<ListEditRights>> {
  const rights = await readProjectionEditRights({ store: context.store, reference: list.reference, identity, checkout: context.checkout?.root ?? "." });
  if (rights.status === "refused") return { status: "refused", refusal: withProvenance(rights.refusal) };
  return { status: "ok", result: rights.result.kind === "editable" ? { kind: "editable" } : { kind: "protected", owner: rights.result.owner } };
}

/** leave an entry whose list only someone else may edit
 * @param entry - the entry as the request names it, at its version there
 * @param list - that list
 * @param owner - who may edit it, when that is known
 * @param identity - the caller, who may still be allowed to move the entry out
 */
export function leaveForOwner(entry: EntryName & { version: string }, list: ResolvedEntryList, owner: string | null, identity: string): LeftVerdict {
  const ask = `Ask ${owner ?? "its owner"} to change it`, movable = mayRemoveEntry(list, identity).status === "ok";
  return failure("owner-required", `${entry.list} belongs to ${owner ?? "someone else"}, who alone changes an entry on it.`, movable
    ? `${ask}, or move it out first with \`arc route ${entry.id} --from ${entry.list} --expected-version ${entry.version} --to <destination>\` and change it there.`
    : `${ask}.`);
}

/** what tests of a removal need around it: its request as listed now, and what a search finds of it afterwards */
import { findEntryRemovals } from "../../src/lib/inbox/past-removals.js";
import { removeEntries, type EntryRemovalRequest, type EntryRemoveResult } from "../../src/lib/inbox/remove.js";
import type { InboxContext } from "../../src/lib/inbox/types.js";
import { listedEntry } from "./inbox-route.js";

/** why a removal happens, and the entry that stays; declined for a fixed reason unless told otherwise */
export type AskedRemoval = Partial<Omit<EntryRemovalRequest, "id" | "from" | "expectedVersion">>;

/** the removal of an entry as it is listed now */
export async function removalOf(context: InboxContext, list: string, id: string, asked: AskedRemoval = {}): Promise<EntryRemovalRequest> {
  return { id, from: list, expectedVersion: (await listedEntry(context, list, id)).version, as: "declined", reason: "Not worth it", ...asked };
}

/** what names an entry as the one that stays, at the version it is listed at now */
export async function keeping(context: InboxContext, list: string, id: string): Promise<Required<Pick<EntryRemovalRequest, "kept" | "keptVersion">>> {
  return { kept: `${list}:${id}`, keptVersion: (await listedEntry(context, list, id)).version };
}

/** remove one entry as it is listed now */
export async function removeListed(context: InboxContext, list: string, id: string, asked: AskedRemoval = {}): Promise<EntryRemoveResult> {
  return removeEntries([await removalOf(context, list, id, asked)], context);
}

/** what the store recorded about the removals of these IDs, newest first */
export async function recordedRemovals(context: InboxContext, ...ids: string[]) {
  const found = await findEntryRemovals({ ids }, context);
  if (found.state === "refused") throw new Error(found.reason);
  return found.removals;
}

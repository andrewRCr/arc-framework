/** version-bound removals preserve edits racing their observed source mutation, and record why an entry went */
import { z } from "zod";
import type { RemovalRecord } from "../store/removal-record.js";
import { resolveEntryList, failure, withProvenance, type ResolvedEntryList } from "./lists.js";
import { rowsInList } from "./listing.js";
import { openCommentAt, withoutEntry } from "./entry-text.js";
import type { LeftVerdict } from "./left-entry.js";
import type { InboxContext, InboxOutcome, InboxRow } from "./types.js";
import { entryConflictRefusal } from "./conflicts.js";

/** the listed ID required for exact removal */
export const InboxRemovalIdSchema = z.string({ error: "Provide --id <id>." }).regex(/^[0-9a-f]{8}$/u);
/** the listed entry version required for exact removal */
export const InboxRemovalVersionSchema = z.string({ error: "Provide --expected-version <version>." }).regex(/^v1:[0-9a-f]{16}$/u);

/** exact source entry's settlement */
export interface EntryRemoval { disposition: "removed" | "retained" | "absent"; foundVersion?: string }
/** remove only the entry bytes at the caller's observed version and read back survivors
 * @param input - inbox identity and entry version listed by the caller
 * @param context - invocation store and identity
 * @returns removed, retained with current version, absent, or refusal
 */
export async function removeInboxEntry(input: { list: "personal" | "project"; id: string; expectedVersion: string }, context: InboxContext): Promise<InboxOutcome<EntryRemoval>> {
  if (!InboxRemovalIdSchema.safeParse(input.id).success || !InboxRemovalVersionSchema.safeParse(input.expectedVersion).success) {
    return failure("invalid-input", "Removal requires an ID and its exact entry version.", "Read arc inbox <list>, then use --id <id> --expected-version <version>.");
  }
  const source = await resolveEntryList(input.list, context);
  if (source.status === "refused") return source;
  const conflict = await entryConflictRefusal(source.result, input.id, context);
  if (conflict !== null) return conflict;
  const rows = rowsInList(source.result);
  if (rows.status === "refused") return rows;
  const entry = rows.result.find(row => row.id === input.id);
  if (entry === undefined) return { status: "ok", result: { disposition: "absent" } };
  if (entry.version !== input.expectedVersion) return { status: "ok", result: { disposition: "retained", foundVersion: entry.version } };
  const written = await context.store.write({ action: "put", reference: source.result.reference, expected: source.result.saved?.version ?? null,
    content: withoutEntry(source.result.saved?.content ?? "", source.result.kind, input.id), provenance: { verb: "inbox-remove", lifecycleAction: "remove" } });
  if (written.status === "refused") return { status: "refused", refusal: withProvenance(written.refusal) };
  const after = await resolveEntryList(input.list, context);
  if (after.status === "refused") return after;
  const afterConflict = await entryConflictRefusal(after.result, input.id, context);
  if (afterConflict !== null) return afterConflict;
  const current = rowsInList(after.result);
  if (current.status === "refused") return current;
  const survivor = current.result.find(row => row.id === input.id);
  return { status: "ok", result: survivor === undefined ? { disposition: "removed" } : { disposition: "retained", foundVersion: survivor.version } };
}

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
 * @param list - the list the entry is to leave
 * @param row - the entry as listed there
 * @returns why the entry is left, or null when it goes alone
 */
export function leaveHiding({ selector }: ResolvedEntryList, row: InboxRow): LeftVerdict | null {
  return openCommentAt(row.raw) === null ? null : failure("invalid-text", `Entry ${selector}:${row.id} opens a comment and never closes it, so removing it would also remove whatever that comment hides.`,
    "Close that comment in the projected list and run arc save, then list the entry again and retry.");
}

/** conflict authority for selected entries and whole-document decisions */
import { ConflictRecordSchema, type ConflictRecord } from "../store/conflict.js";
import type { StoreRecord } from "../store/read.js";
import type { InboxContext, InboxOutcome } from "./types.js";
import { familyOf } from "../store/catalog.js";
import { KindIdSchema, sameReference, type RecordReference } from "../store/identity.js";
import { directionCommand, documentOfKind } from "./direction-name.js";
import type { NamedList } from "./lists.js";

/** inspect entry-specific or document-wide conflicts without hiding an unavailable conflict record
 * @param record - queue or inbox record holding conflict references
 * @param id - selected entry identity; undefined requires the whole document to be settled
 * @param context - store reader
 * @param reference - exact list coordinate used to inspect conflicts when its subject is absent
 * @returns a reason to skip the member, or null for complete conflict-free evidence
 */
async function entryConflictReason(record: StoreRecord | null, id: string | undefined, context: InboxContext, reference?: RecordReference): Promise<string | null> {
  if (record === null && reference !== undefined) return absentConflictReason(reference, id, context);
  const reasons = conflictReasons(await readRecordConflicts(record, context), id);
  return reasons.length === 0 ? null : reasons.join(" ");
}

/** one open conflict of a record: the entry it is about, or null when it is about the whole record or cannot say */
export interface RecordConflict { readonly entry: string | null; readonly reason: string }

/** read every open conflict of a record once, for a caller that asks about several of its entries
 * @param record - the inbox or queue record that holds the conflict references, or null when there is none
 * @param context - store reader
 * @returns each conflict, those that cannot be read included
 */
export async function readRecordConflicts(record: StoreRecord | null, context: InboxContext): Promise<RecordConflict[]> {
  const conflicts: RecordConflict[] = [];
  for (const reference of record?.conflicts ?? []) {
    const saved = await context.store.read({ reference });
    conflicts.push(saved.status === "ok" ? describeSavedConflict(saved.result, parseConflict(saved.result))
      : { entry: null, reason: `Conflict evidence ${JSON.stringify(reference)} is unavailable: ${saved.refusal.condition} ${saved.refusal.remedy.text}` });
  }
  return conflicts;
}

/** select why an entry is in conflict
 * @param conflicts - every open conflict of its list
 * @param id - the entry, or undefined for the whole list
 * @returns the reason each conflict that concerns it gives
 */
export function conflictReasons(conflicts: readonly RecordConflict[], id: string | undefined): string[] {
  return conflicts.filter(({ entry }) => id === undefined || entry === null || entry === id).map(({ reason }) => reason);
}
/** refuse a dependent entry decision while retaining exact conflict references and a repair route */
export async function entryConflictRefusal(list: Pick<NamedList, "reference" | "saved"> | null, id: string | undefined, context: InboxContext): Promise<Extract<InboxOutcome<never>, { status: "refused" }> | null> {
  if (list === null) return null;
  const reason = await entryConflictReason(list.saved, id, context, list.reference);
  const document = list.saved === null ? null : documentOfKind(list.reference.kind);
  return reason === null ? null : { status: "refused", refusal: { code: "entry-conflicted", condition: reason,
    remedy: { text: document !== null ? `\`${directionCommand(document)}\` says beside each conflict how to view both versions and how to settle it in the document's file. Do that, then retry this entry command.`
      : "Resolve the named conflicts or repair their evidence as described in the condition, then retry this entry command." } } };
}
async function absentConflictReason(reference: RecordReference, id: string | undefined, context: InboxContext): Promise<string | null> {
  const family = familyOf(reference.kind);
  const listed = await context.store.list({ family, kind: KindIdSchema.parse(`${family}/conflict-record`),
    ...(reference.kind === "project-inbox/inbox" && reference.owner.type !== "person" && reference.owner.uid === undefined ? {} : { owner: reference.owner }) });
  if (listed.status === "refused") return `${listed.refusal.condition} ${listed.refusal.remedy.text}`;
  if (listed.result.status === "absent") return null;
  if (listed.result.status === "unreadable") return `${listed.result.condition} ${listed.result.remedy.text}`;
  if (listed.result.missed || listed.result.diagnostics.length > 0) return `Conflict listing for ${JSON.stringify(reference)} is incomplete. ${listed.result.diagnostics.map((diagnostic) => `${diagnostic.key}: ${diagnostic.condition} ${diagnostic.remedy.text}`).join(" ")} Repair the listing, then retry.`;
  const reasons = conflictReasons(listed.result.records.flatMap(saved => {
    const conflict = parseConflict(saved);
    return conflict === null || isAbout(conflict, reference) ? [describeSavedConflict(saved, conflict)] : [];
  }), id);
  return reasons.length === 0 ? null : reasons.join(" ");
}
/** read what a conflict record holds, or null when its text is not a conflict */
export function parseConflict(saved: StoreRecord): ConflictRecord | null {
  let candidate: unknown;
  try { candidate = JSON.parse(saved.content); } catch { return null; }
  return ConflictRecordSchema.safeParse(candidate).data ?? null;
}
function describeSavedConflict(saved: StoreRecord, conflict: ConflictRecord | null): RecordConflict {
  const named = JSON.stringify(saved.reference);
  if (conflict === null) return { entry: null, reason: `Conflict evidence ${named} is malformed.` };
  return { entry: conflict.location.kind === "entry" ? conflict.location.id : null, reason: `The entry has an unresolved conflict: ${named}.` };
}
/** the project inbox is a singleton; absence has no record from which to recover its owner generation */
function isAbout({ record }: ConflictRecord, subject: RecordReference): boolean {
  return subject.kind === "project-inbox/inbox" && subject.owner.type !== "person" && subject.owner.uid === undefined
    ? record.kind === subject.kind : sameReference(record, subject);
}

/** a direction document as the store holds it, with the conflicts that are open in it, for every display of the order */
import { parseConflict } from "../inbox/conflicts.js";
import type { Store } from "../store/contract.js";
import { OwnerIdentitySchema, recordReferences, type RecordReference } from "../store/identity.js";
import { MALFORMED_ENTRY_REMEDY, parseEntryList, type ParsedEntryList } from "../store/kinds/entry-list.js";
import type { StoreRecord } from "../store/read.js";
import type { Remedy } from "../store/refusal.js";

/** a document that was read */
export interface ReadableDirection {
  readonly kind: "readable";
  readonly list: ParsedEntryList;
  readonly version: string;
  /** the records of each item's open conflicts, by the item's ID */
  readonly conflicts: ReadonlyMap<string, readonly RecordReference[]>;
  /** the records of the open conflicts that are about no one item, or that cannot say, when there are any */
  readonly documentConflicts?: readonly RecordReference[];
}
/** one document as read: `absent` when nobody has written it, or why it cannot be read and how to repair it */
export type DirectionRead = { readonly kind: "absent" } | { readonly kind: "unreadable"; readonly reason: string; readonly remedy: Remedy } | ReadableDirection;

/** where each direction document is stored */
export const DIRECTION_DOCUMENTS = { project: recordReferences["project-vector/direction"](OwnerIdentitySchema.parse({ type: "project", name: "project" })) };
/** the name of one such document */
export type DirectionDocument = keyof typeof DIRECTION_DOCUMENTS;

/** read a direction document and its open conflicts. it never throws, so that no display stops for how one is stored.
 * @param store - the store to read
 * @param choice - which document
 */
export async function readDirection(store: Pick<Store, "read">, { document }: { readonly document: DirectionDocument }): Promise<DirectionRead> {
  try {
    const read = await store.read({ reference: DIRECTION_DOCUMENTS[document] });
    if (read.status === "ok") return await readRecord(store, read.result);
    if (read.refusal.code === "not-found") return { kind: "absent" };
    return { kind: "unreadable", reason: read.refusal.condition, remedy: read.refusal.remedy };
  } catch (error) {
    return { kind: "unreadable", reason: error instanceof Error ? error.message : String(error),
      remedy: { text: "Run the command again. If it fails the same way, run git fsck in the repository that holds ARC's state." } };
  }
}

async function readRecord(store: Pick<Store, "read">, record: StoreRecord): Promise<DirectionRead> {
  const parsed = parseEntryList(record.content, "project-vector/direction");
  if (!parsed.success) return { kind: "unreadable", reason: parsed.error, remedy: { text: MALFORMED_ENTRY_REMEDY } };
  const conflicts = new Map<string, RecordReference[]>(), apart: RecordReference[] = [];
  const subjects = await Promise.all(record.conflicts.map(async reference => ({ reference, item: await conflictedItem(store, reference) })));
  for (const { reference, item } of subjects) {
    if (item === null) apart.push(reference);
    else conflicts.set(item, [...conflicts.get(item) ?? [], reference]);
  }
  return { kind: "readable", list: parsed.data, version: record.version, conflicts, ...apart.length === 0 ? {} : { documentConflicts: apart } };
}

/** the ID of the item that a conflict is about, or null for the whole document and for a record that cannot say */
async function conflictedItem(store: Pick<Store, "read">, reference: RecordReference): Promise<string | null> {
  const read = await store.read({ reference }).catch(() => null);
  const location = read?.status === "ok" ? parseConflict(read.result)?.location : undefined;
  return location?.kind === "entry" ? location.id : null;
}

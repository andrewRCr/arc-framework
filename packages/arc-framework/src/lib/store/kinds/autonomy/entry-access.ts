/** read, store and take back the grant a person gave for a queue entry, in that person's own records */
import type { Slug } from "../../../kernel/schema/slug.js";
import { ConflictRecordSchema } from "../../conflict.js";
import type { Store } from "../../contract.js";
import { OwnerIdentitySchema, recordReferences, sameReference, type RecordReference, type RecordVersion } from "../../identity.js";
import type { CallerProvenance } from "../../links.js";
import type { StoreRecord } from "../../read.js";
import type { StoreRefusal, StoreResult } from "../../refusal.js";
import type { BatchInput, BatchResult } from "../../write.js";
import { readEntryGrant, writeEntryGrant, type EntryGrantReading } from "./grant-codec.js";
import type { EntryGrant } from "./grant-schema.js";

/**
 * what a person's records hold for an entry. only a usable grant starts anything. one in conflict waits until its entry is
 * approved again, and its version is null where the side that stands has no grant
 */
export type StoredEntryGrant = { status: "none" }
  | { status: "usable"; grant: EntryGrant; version: RecordVersion }
  | (Extract<EntryGrantReading, { status: "unreadable" }> & { version: RecordVersion; conflicts: readonly RecordReference[] })
  | { status: "in-conflict"; version: RecordVersion | null; conflicts: readonly RecordReference[] };

/** what became of a change to an entry's grant. one that lost a race applied nothing and gives what stands now */
export type EntryGrantChange = { status: "written" } | { status: "moved-on"; found: StoredEntryGrant }
  | { status: "refused"; refusal: StoreRefusal };

/** the operations a change to an entry's grant takes */
type EntryGrantStore = Pick<Store, "read" | "list" | "batch">;

/**
 * read the grant a person gave for an entry
 * @param giver - the person whose records are read. the store shows each identity its own alone, so another's give none
 */
export async function readStoredEntryGrant(store: Pick<Store, "read" | "list">, giver: Slug, entry: string): Promise<StoreResult<StoredEntryGrant>> {
  const reference = entryGrantReference(giver, entry), read = await store.read({ reference });
  if (read.status === "refused") return read.refusal.code === "not-found" ? readWithoutGrant(store, reference) : read;
  const { content, version, conflicts } = read.result, reading = readEntryGrant(content, entry);
  if (reading.status === "unreadable") return { status: "ok", result: { ...reading, version, conflicts } };
  return { status: "ok", result: conflicts.length > 0 ? { status: "in-conflict", version, conflicts } : { status: "usable", grant: reading.grant, version } };
}

/**
 * store a person's approval of an entry. the same write settles each conflict that stood when they answered, and it applies
 * nothing where the grant or its conflicts have changed since, so that no answer covers what it was not about
 * @param change - the grant to store, and what the giver's records held for its entry when the person answered
 */
export async function replaceEntryGrant(store: EntryGrantStore, { grant, standing }: { grant: EntryGrant; standing: StoredEntryGrant },
  provenance: CallerProvenance): Promise<EntryGrantChange> {
  const giver = grant.giver.identity, [{ entry }] = grant.source, reference = entryGrantReference(giver, entry), { version, conflicts } = stoodAt(standing);
  return applyChange(store, { giver, entry, standing }, { provenance,
    writes: [{ action: "put", reference, content: writeEntryGrant(grant), expected: version, resolves: conflicts }] });
}

/**
 * take back a person's approval of an entry, and with it each conflict that stood when they asked. it too applies nothing
 * where either has changed since
 * @param change - the giver, the entry, and what the giver's records held for it when the person asked
 */
export async function removeEntryGrant(store: EntryGrantStore, change: { giver: Slug; entry: string; standing: Exclude<StoredEntryGrant, { status: "none" }> },
  provenance: CallerProvenance): Promise<EntryGrantChange> {
  const reference = entryGrantReference(change.giver, change.entry), { version, conflicts } = stoodAt(change.standing);
  if (version !== null) return applyChange(store, change, { provenance, writes: [{ action: "remove", reference, expected: version, resolves: conflicts }] });
  const open = await listConflicts(store, reference);
  if (open.status === "refused") return open;
  if (open.result.length !== conflicts.length || !open.result.every(conflict => conflicts.some(named => sameReference(named, conflict.reference))))
    return movedOn(store, change);
  // with no grant to remove, each conflict is a write of its own, which the store takes under this verb alone
  return applyChange(store, change, { provenance: { ...provenance, verb: "resolve" },
    writes: open.result.map(conflict => ({ action: "remove", reference: conflict.reference, expected: conflict.version, resolves: [conflict.reference] })) });
}

function entryGrantReference(giver: Slug, entry: string): RecordReference {
  return recordReferences["personal/autonomy-grant"](OwnerIdentitySchema.parse({ type: "person", name: giver }), entry);
}

function stoodAt(standing: StoredEntryGrant): { version: RecordVersion | null; conflicts: RecordReference[] } {
  return { version: "version" in standing ? standing.version : null, conflicts: "conflicts" in standing ? [...standing.conflicts] : [] };
}

/** a grant that one clone removed and another changed leaves a conflict with no record beside it, which no read of the record shows */
async function readWithoutGrant(store: Pick<Store, "list">, reference: RecordReference): Promise<StoreResult<StoredEntryGrant>> {
  const open = await listConflicts(store, reference);
  if (open.status === "refused") return open;
  return { status: "ok", result: open.result.length === 0 ? { status: "none" }
    : { status: "in-conflict", version: null, conflicts: open.result.map(conflict => conflict.reference) } };
}

/** a conflict that can't be read is left out: it can release nothing, and the store refuses every read of a record beside it */
async function listConflicts(store: Pick<Store, "list">, reference: RecordReference): Promise<StoreResult<StoreRecord[]>> {
  const listed = await store.list({ family: "personal", kind: "personal/conflict-record", owner: reference.owner });
  if (listed.status === "refused") return listed;
  return { status: "ok", result: listed.result.status !== "complete" ? [] : listed.result.records.filter(({ content }) => {
    const conflict = ConflictRecordSchema.safeParse(JSON.parse(content));
    return conflict.success && sameReference(conflict.data.record, reference);
  }) };
}

interface ChangedEntry { giver: Slug; entry: string; standing: StoredEntryGrant }

/** write only while the grant and its conflicts are what the person saw, and only as the identity the records belong to */
async function applyChange(store: EntryGrantStore, change: ChangedEntry, input: BatchInput): Promise<EntryGrantChange> {
  const { version, conflicts } = stoodAt(change.standing);
  const written: StoreResult<BatchResult> = await store.batch({ ...input,
    observations: [{ reference: entryGrantReference(change.giver, change.entry), expected: version === null ? null : { version, conflicts } }] });
  if (written.status === "ok") return { status: "written" };
  return written.refusal.code === "version-conflict" ? movedOn(store, change) : written;
}

async function movedOn(store: EntryGrantStore, { giver, entry }: Pick<ChangedEntry, "giver" | "entry">): Promise<EntryGrantChange> {
  const found = await readStoredEntryGrant(store, giver, entry);
  return found.status === "refused" ? found : { status: "moved-on", found: found.result };
}

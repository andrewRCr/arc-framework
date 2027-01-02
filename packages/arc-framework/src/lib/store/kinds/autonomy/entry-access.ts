/** read, store and take back the grant a person gave for a queue entry, in that person's own records */
import { canonicalize, sortByCanonicalBytes } from "../../../kernel/canonical/canonical-json.js";
import type { Slug } from "../../../kernel/schema/slug.js";
import type { KindId } from "../../catalog.js";
import { ConflictRecordSchema } from "../../conflict.js";
import type { Store } from "../../contract.js";
import { OwnerIdentitySchema, recordReferences, sameReference, type OwnerIdentity, type RecordReference, type RecordVersion } from "../../identity.js";
import type { CallerProvenance } from "../../links.js";
import type { ListingOutcome, StoreRecord } from "../../read.js";
import type { StoreRefusal, StoreResult } from "../../refusal.js";
import { expandStoredPath } from "../../stored-path.js";
import type { BatchInput, BatchResult, Mutation, RecordObservation } from "../../write.js";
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

/** the records behind one entry's grant, as a batch that changes several has to name them */
export interface EntryGrantRecords {
  readonly entry: string;
  readonly reference: RecordReference;
  /** the grant's own record, or null where none stands */
  readonly saved: StoreRecord | null;
  /** the conflicts that stand with no grant beside them, which no read of the grant's record shows */
  readonly alone: readonly StoreRecord[];
}

/**
 * read the grant a person gave for an entry
 * @param giver - the person whose records are read. the store shows each identity its own alone, so another's give none
 */
export async function readStoredEntryGrant(store: Pick<Store, "read" | "list">, giver: Slug, entry: string): Promise<StoreResult<StoredEntryGrant>> {
  const reference = entryGrantReference(giver, entry), read = await store.read({ reference });
  if (read.status === "ok") return { status: "ok", result: describeEntryGrant({ entry, saved: read.result, alone: [] }) };
  if (read.refusal.code !== "not-found") return read;
  const open = await listConflicts(store, reference);
  return open.status === "refused" ? open : { status: "ok", result: describeEntryGrant({ entry, saved: null, alone: open.result }) };
}

/** say what an entry's records come to */
export function describeEntryGrant({ entry, saved, alone }: Omit<EntryGrantRecords, "reference">): StoredEntryGrant {
  if (saved === null) return alone.length === 0 ? { status: "none" } : { status: "in-conflict", version: null, conflicts: alone.map(({ reference }) => reference) };
  const { content, version, conflicts } = saved, reading = readEntryGrant(content, entry);
  if (reading.status === "unreadable") return { ...reading, version, conflicts };
  return conflicts.length > 0 ? { status: "in-conflict", version, conflicts } : { status: "usable", grant: reading.grant, version };
}

/** whether a person's records hold an approval of their own for an entry, whatever can be made of it. one that can't be read
 * counts, since it is theirs as far as anyone can tell, and one that names another giver does not */
export function holdsApproval(found: EntryGrantRecords | null, person: string): boolean {
  if (found === null) return false;
  const reading = found.saved === null ? null : readEntryGrant(found.saved.content, found.entry);
  return reading?.status === "whole" ? reading.grant.giver.identity === person : reading !== null || found.alone.length > 0;
}

/** whether two readings of one entry's records show the same grant, at the same version, with the same conflicts over it */
export function sameEntryGrant(one: EntryGrantRecords | null, other: EntryGrantRecords | null): boolean {
  const state = (found: EntryGrantRecords | null): string => canonicalize({ version: found?.saved?.version ?? null,
    conflicts: sortByCanonicalBytes([...found?.saved?.conflicts ?? [], ...found?.alone.map(({ reference }) => reference) ?? []]) });
  return state(one) === state(other);
}

/** the kinds of a person's records that hold their grants for entries, and the conflicts over one */
export const ENTRY_GRANT_KINDS = ["personal/autonomy-grant", "personal/conflict-record"] as const satisfies readonly KindId[];

/** read which of these entries of a person have a grant, or a conflict over one, in one listing */
export async function listEntryGrants(store: Pick<Store, "read" | "list">, giver: Slug, entries: readonly string[]): Promise<StoreResult<EntryGrantRecords[]>> {
  const listed = await store.list({ family: "personal", kinds: ENTRY_GRANT_KINDS, owner: personOf(giver) });
  return listed.status === "refused" ? listed : findEntryGrants(store, giver, listed.result, entry => entries.includes(entry));
}

/**
 * find the grants in a listing that its caller made, so that a caller who needs other records of the person reads both at once
 * @param listed - a listing of the person's records that names `ENTRY_GRANT_KINDS`
 * @param wanted - which entries to look for. a grant that the listing could not decode takes a read of its own, and only for these
 */
export async function findEntryGrants(store: Pick<Store, "read">, giver: Slug, listed: ListingOutcome,
  wanted: (entry: string) => boolean): Promise<StoreResult<EntryGrantRecords[]>> {
  if (listed.status === "absent") return { status: "ok", result: [] };
  if (listed.status === "unreadable") return { status: "refused", refusal: { code: "state-unresolvable", class: "recoverable", historyRefs: [], condition: listed.condition, remedy: listed.remedy } };
  const grants = new Map(groupByEntry(listed.records, ({ reference }) => reference, giver, wanted).map(([entry, [saved]]) => [entry, saved]));
  for (const entry of undecodedEntries(listed, giver).filter(wanted)) {
    const read = await store.read({ reference: entryGrantReference(giver, entry) });
    if (read.status === "ok") grants.set(entry, read.result);
    else if (read.refusal.code !== "not-found") return read;
  }
  const alone = new Map(groupByEntry(listed.records, conflictSubject, giver, entry => wanted(entry) && !grants.has(entry)));
  return { status: "ok", result: [...grants.keys(), ...alone.keys()].map(entry =>
    ({ entry, reference: entryGrantReference(giver, entry), saved: grants.get(entry) ?? null, alone: alone.get(entry) ?? [] })) };
}

/** group records by the entry whose grant each is, or is about, leaving out those of anything else */
function groupByEntry(records: readonly StoreRecord[], about: (saved: StoreRecord) => RecordReference | null, giver: Slug,
  wanted: (entry: string) => boolean): [entry: string, records: [StoreRecord, ...StoreRecord[]]][] {
  const groups = new Map<string, [StoreRecord, ...StoreRecord[]]>();
  for (const saved of records) {
    const reference = about(saved), entry = reference === null ? null : entryOf(reference, giver);
    if (entry !== null && wanted(entry)) groups.set(entry, [...groups.get(entry) ?? [], saved] as [StoreRecord, ...StoreRecord[]]);
  }
  return [...groups];
}

/** the entries whose grant a listing names only as one it could not decode, as where a newer build wrote it */
export function undecodedEntries({ diagnostics }: Extract<ListingOutcome, { status: "complete" }>, giver: Slug): string[] {
  const place = "<entry>", [before = "", after = ""] = expandStoredPath(entryGrantReference(giver, place)).path.split(place);
  return diagnostics.flatMap(({ key }) => key.startsWith(before) && key.endsWith(after) ? [key.slice(before.length, key.length - after.length)] : []);
}

function entryOf(reference: RecordReference, giver: Slug): string | null {
  return reference.kind === "personal/autonomy-grant" && reference.owner.name === giver && typeof reference.key === "string" ? reference.key : null;
}

/**
 * store a person's approval of an entry. the same write settles each conflict that stood when they answered, and it applies
 * nothing where the grant or its conflicts have changed since, so that no answer covers what it was not about
 * @param change - the grant to store, and what the giver's records held for its entry when the person answered
 */
export async function replaceEntryGrant(store: EntryGrantStore, { grant, standing }: { grant: EntryGrant; standing: StoredEntryGrant },
  provenance: CallerProvenance): Promise<EntryGrantChange> {
  const [{ entry }] = grant.source;
  return applyChange(store, { giver: grant.giver.identity, entry, standing }, { provenance, writes: [planEntryGrantPut(grant, standing)] });
}

/** the write that stores an approval over what stood for its entry, and settles each conflict there. it goes with `observeEntryGrant` */
export function planEntryGrantPut(grant: EntryGrant, standing: StoredEntryGrant): Mutation {
  const { version, conflicts } = stoodAt(standing), [{ entry }] = grant.source;
  return { action: "put", reference: entryGrantReference(grant.giver.identity, entry), content: writeEntryGrant(grant), expected: version, resolves: conflicts };
}

/**
 * hold a batch to what stood for an entry. it is also what stops a write under another identity, which the store would
 * otherwise put in the giver's records
 */
export function observeEntryGrant(giver: Slug, entry: string, standing: StoredEntryGrant): RecordObservation {
  const { version, conflicts } = stoodAt(standing);
  return { reference: entryGrantReference(giver, entry), expected: version === null ? null : { version, conflicts } };
}

/**
 * the writes that take back several grants, each with the conflicts beside it
 * @returns the writes, and the conflicts with no grant beside them. a batch under the caller's own verb can't remove one
 * of those, so another of its writes has to name them in its `resolves`
 */
export function planEntryGrantRemovals(found: readonly EntryGrantRecords[]): { writes: Extract<Mutation, { action: "remove" }>[]; unresolved: RecordReference[] } {
  return { writes: found.flatMap(({ reference, saved }) => saved === null ? [] : [{ action: "remove" as const, reference, expected: saved.version, resolves: [...saved.conflicts] }]),
    unresolved: found.flatMap(({ alone }) => alone.map(({ reference }) => reference)) };
}

/**
 * the one batch that takes back several grants and every conflict over them, under the caller's verb where it can be. a
 * conflict with no grant beside it is then named in the removal of another entry's grant. where there is none to name it,
 * each conflict is removed as a record of its own, which the store takes under the verb `resolve` alone
 */
export function planEntryGrantWithdrawal(found: readonly EntryGrantRecords[], provenance: CallerProvenance): Pick<BatchInput, "writes" | "provenance"> {
  const { writes: [first, ...rest], unresolved } = planEntryGrantRemovals(found);
  if (first === undefined) return { writes: planConflictRemovals(found.flatMap(({ alone }) => alone)), provenance: { ...provenance, verb: "resolve" } };
  return { writes: [{ ...first, resolves: [...first.resolves ?? [], ...unresolved] }, ...rest], provenance };
}

function planConflictRemovals(conflicts: readonly StoreRecord[]): Extract<Mutation, { action: "remove" }>[] {
  return conflicts.map(({ reference, version }) => ({ action: "remove", reference, expected: version, resolves: [reference] }));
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
  // with no grant to remove, each conflict is a write of its own
  return applyChange(store, change, { provenance: { ...provenance, verb: "resolve" }, writes: planConflictRemovals(open.result) });
}

/** where a person's grant for an entry is stored */
export function entryGrantReference(giver: Slug, entry: string): RecordReference { return recordReferences["personal/autonomy-grant"](personOf(giver), entry); }
function personOf(giver: Slug): OwnerIdentity { return OwnerIdentitySchema.parse({ type: "person", name: giver }); }

function stoodAt(standing: StoredEntryGrant): { version: RecordVersion | null; conflicts: RecordReference[] } {
  return { version: "version" in standing ? standing.version : null, conflicts: "conflicts" in standing ? [...standing.conflicts] : [] };
}

/** a conflict that can't be read is left out: it can release nothing, and the store refuses every read of a record beside it */
async function listConflicts(store: Pick<Store, "list">, reference: RecordReference): Promise<StoreResult<StoreRecord[]>> {
  const listed = await store.list({ family: "personal", kind: "personal/conflict-record", owner: reference.owner });
  if (listed.status === "refused") return listed;
  return { status: "ok", result: listed.result.status !== "complete" ? [] : listed.result.records.filter(saved => {
    const about = conflictSubject(saved);
    return about !== null && sameReference(about, reference);
  }) };
}

/** the record that a conflict is about, or null for a record that is no conflict this build can read */
function conflictSubject({ reference, content }: StoreRecord): RecordReference | null {
  if (reference.kind !== "personal/conflict-record") return null;
  let conflict: unknown;
  try { conflict = JSON.parse(content); } catch { return null; }
  return ConflictRecordSchema.safeParse(conflict).data?.record ?? null;
}

interface ChangedEntry { giver: Slug; entry: string; standing: StoredEntryGrant }

/** write only while the grant and its conflicts are what the person saw, and only as the identity the records belong to */
async function applyChange(store: EntryGrantStore, change: ChangedEntry, input: BatchInput): Promise<EntryGrantChange> {
  const written: StoreResult<BatchResult> = await store.batch({ ...input, observations: [observeEntryGrant(change.giver, change.entry, change.standing)] });
  if (written.status === "ok") return { status: "written" };
  return written.refusal.code === "version-conflict" ? movedOn(store, change) : written;
}

async function movedOn(store: EntryGrantStore, { giver, entry }: Pick<ChangedEntry, "giver" | "entry">): Promise<EntryGrantChange> {
  const found = await readStoredEntryGrant(store, giver, entry);
  return found.status === "refused" ? found : { status: "moved-on", found: found.result };
}

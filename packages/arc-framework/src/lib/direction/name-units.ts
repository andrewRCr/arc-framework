/** every design unit the store lists, by the names each has or had, with what a name on a `Work` line means among them */
import type { Slug } from "../kernel/index.js";
import type { WorkItemRef } from "../store/kinds/lineage/index.js";
import { sameOwner, sameReference, type OwnerIdentity, type RecordReference } from "../store/identity.js";
import { indexLifecycleRecords, type LifecycleEntry } from "../store/lifecycle-index.js";
import { selectStandingLifecycleEntries } from "../store/lifecycle-standing.js";
import type { ListingDiagnostic, StoreRecord } from "../store/read.js";
import type { NameHolder } from "./name-schema.js";

/** the name that a record's owner has now, or had last, and its UID where the store keeps one */
export function identityOf(owner: OwnerIdentity): { name: Slug; uid?: string } {
  return { name: owner.name, ...(owner.type === "person" || owner.uid === undefined ? {} : { uid: owner.uid }) };
}

/** whether a record's owner has a name now or gave it up in a rename */
export function carriesName(record: StoreRecord, name: Slug): boolean {
  return record.reference.owner.name === name || record.aliases?.includes(name) === true;
}

/** the design units of one listing. a retired one is not among them, since only its lineage is left. */
export interface UnitDirectory {
  /** the units whose records can be read */
  readonly entries: readonly LifecycleEntry[];
  readonly named: (name: Slug) => readonly StoreRecord[];
  readonly find: (unit: WorkItemRef) => StoreRecord | undefined;
  /** whether a unit's own name on a `Work` line means that unit */
  readonly fits: (reference: RecordReference) => boolean;
  readonly holder: (record: StoreRecord) => NameHolder;
}

/**
 * index the listed units by name
 * @param records - every record of a unit that the listing returned
 * @param diagnostics - what it could not read
 */
export function unitDirectory(records: readonly StoreRecord[], diagnostics: readonly ListingDiagnostic[]): UnitDirectory {
  const { entries, rejected } = readUnits(records);
  const standing = selectStandingLifecycleEntries(entries, [...diagnostics, ...rejected]).entries;
  const fits = (reference: RecordReference): boolean => standing.some(entry => entry.reference.owner.name === reference.owner.name
    && sameOwner(entry.reference.owner, reference.owner));
  return { entries, fits, named: name => records.filter(record => carriesName(record, name)),
    find: ({ uid }) => uid === undefined ? undefined : records.find(record => identityOf(record.reference.owner).uid === uid),
    holder: record => {
      const entry = entries.find(({ reference }) => sameReference(reference, record.reference));
      if (entry) return { is: "unit", ...identityOf(entry.reference.owner), state: entry.location === "completed" ? "shipped" : "open", fits: fits(entry.reference) };
      const failure = readUnits([record]).rejected[0];
      if (failure === undefined) throw new Error("A listed design unit has neither an entry nor a failure");
      return { is: "unreadable-unit", ...identityOf(record.reference.owner), condition: failure.condition, remedy: failure.remedy };
    } };
}

function readUnits(records: readonly StoreRecord[]): { entries: readonly LifecycleEntry[]; rejected: readonly ListingDiagnostic[] } {
  const indexed = indexLifecycleRecords(records);
  if (indexed.status !== "complete") throw new Error("Records already read give a complete index");
  return { entries: indexed.index.entries(), rejected: indexed.diagnostics };
}

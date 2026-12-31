/** the lookup of a name in the stored records: everything that has it or ever had it, and what this clone may lack */
import type { Slug } from "../kernel/index.js";
import { cohortLeaf, cohortParent } from "../active/cohort-path.js";
import type { KindId } from "../store/catalog.js";
import type { Store } from "../store/contract.js";
import { OwnerIdentitySchema, recordReferences, sameReference } from "../store/identity.js";
import type { ListingDiagnostic, StoreRecord } from "../store/read.js";
import type { StoreResult } from "../store/refusal.js";
import { expandStoredPath } from "../store/stored-path.js";
import { findRetired, gapFrom, type FoundHolders } from "./name-retired.js";
import type { NameHolder, NameRecords, RecordGap } from "./name-schema.js";
import { carriesName, identityOf, unitDirectory, type UnitDirectory } from "./name-units.js";

type NameStore = Pick<Store, "list" | "read" | "history">;

/**
 * look a name up in every record that can hold it
 *
 * it reads every design unit, Errand and lineage record, finished ones included, so call it only on request.
 * @param store - the store, best as one read session, so that every part sees the same state
 * @param name - the name as an entry's `Work` line gives it
 * @returns what has the name or ever had it, with what could not be read, or the refusal of a store that cannot be listed or
 *   holds no design unit's record that can be read
 */
export async function readNameRecords(store: NameStore, name: Slug): Promise<StoreResult<NameRecords>> {
  const [metas, errands, lineages] = await Promise.all([listKind(store, "work-item/meta"), listKind(store, "work-item/record"), listKind(store, "lineage/transition")]);
  if (metas.status === "refused") return metas;
  if (errands.status === "refused") return errands;
  if (lineages.status === "refused") return lineages;
  const units = unitDirectory(metas.result.records, metas.result.diagnostics);
  const [unread, retired, cohorts] = await Promise.all([findUnreadable(store, name, metas.result),
    findRetired({ store, units, lineages: lineages.result.records }, name), findCohorts(store, name, units)]);
  const holders = [...units.named(name).map(units.holder), ...unread.holders, ...retired.holders, ...cohorts.holders,
    ...errands.result.records.filter(record => carriesName(record, name)).map((record): NameHolder => ({ is: "errand", ...identityOf(record.reference.owner),
      state: record.placement?.kind === "completed" ? "ended" : "open" }))];
  return { status: "ok", result: { name, holders: distinct(holders), gaps: distinct([...unread.gaps, ...errands.result.gaps, ...lineages.result.gaps,
    ...retired.gaps, ...cohorts.gaps]) } };
}

/** drop what two parts of the search both found: a unit by its own record and by a recorded rename, or one damaged ref by two listings */
function distinct<T>(found: readonly T[]): T[] {
  return [...new Map(found.map(item => [JSON.stringify(item), item])).values()];
}

interface Listed { readonly records: readonly StoreRecord[]; readonly diagnostics: readonly ListingDiagnostic[]; readonly gaps: readonly RecordGap[] }

async function listKind(store: NameStore, kind: Extract<KindId, "work-item/meta" | "work-item/record" | "lineage/transition">): Promise<StoreResult<Listed>> {
  const listed = await store.list({ family: kind === "lineage/transition" ? "lineage" : "work-item", kind });
  if (listed.status === "refused") return listed;
  // any of those units may have the name, so nothing can be said of it
  if (listed.result.status === "unreadable" && kind === "work-item/meta") return { status: "refused", refusal: { code: "namespace-corrupt", class: "terminal",
    namespace: "work-item", ...gapFrom(listed.result) } };
  if (listed.result.status !== "complete") return { status: "ok", result: { records: [], diagnostics: [],
    gaps: listed.result.status === "unreadable" ? [gapFrom(listed.result)] : [] } };
  const { records, diagnostics, missed } = listed.result;
  return { status: "ok", result: { records, diagnostics, gaps: missed && diagnostics.length === 0 ? [{ condition: `The listing of ${kind} records is not complete.`,
    remedy: { text: "Repair the store's records, then retry." } }] : diagnostics.map(gapOf) } };
}

function gapOf({ key, condition, remedy }: ListingDiagnostic): RecordGap { return { condition: `${key}: ${condition}`, remedy }; }

/** a unit whose record the listing could not read is told apart by the name its metadata gives. every other one may have had any name. */
async function findUnreadable(store: NameStore, name: Slug, { records, diagnostics, gaps }: Listed): Promise<FoundHolders> {
  if (diagnostics.length === 0) return { holders: [], gaps };
  const read = await store.read({ reference: recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name })) });
  const reference = read.status === "ok" ? read.result.reference : "reference" in read.refusal ? read.refusal.reference : undefined;
  if (reference?.kind !== "work-item/meta" || identityOf(reference.owner).uid === undefined
    || records.some(record => sameReference(record.reference, reference))) return { holders: [], gaps };
  const path = expandStoredPath(reference).path, failure = diagnostics.find(({ key, storedPath }) => (storedPath ?? key) === path);
  if (failure === undefined) return { holders: [], gaps };
  return { holders: [{ is: "unreadable-unit", ...identityOf(reference.owner), condition: failure.condition, remedy: failure.remedy }],
    gaps: gaps.filter((_gap, at) => diagnostics[at] !== failure) };
}

/** read the cohorts of a name by the store's own rule for names, which finds a former name too */
async function findCohorts(store: NameStore, name: Slug, units: UnitDirectory): Promise<FoundHolders> {
  const read = await store.read({ reference: recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name })) });
  if (read.status === "ok") return { holders: [cohortHolder(read.result, units)], gaps: [] };
  if (read.refusal.code === "not-found") return { holders: [], gaps: [] };
  if (read.refusal.code !== "ambiguous-match") return { holders: [], gaps: [gapFrom(read.refusal)] };
  const tied = await Promise.all(read.refusal.candidates.map(reference => store.read({ reference })));
  return { holders: tied.flatMap(one => one.status === "ok" ? [cohortHolder(one.result, units)] : []),
    gaps: tied.flatMap(one => one.status === "refused" ? [gapFrom(one.refusal)] : []) };
}

function cohortHolder({ reference, placement }: StoreRecord, { entries }: UnitDirectory): NameHolder {
  const cohort = identityOf(reference.owner), open = placement?.kind !== "completed";
  const members = open ? entries.filter(({ location, fields }) => location !== "completed" && fields.cohort !== null
    && [cohortLeaf(fields.cohort), cohortParent(fields.cohort)].includes(cohort.name)) : [];
  return { is: "cohort", ...cohort, state: open ? "open" : "closed", units: members.map(entry => identityOf(entry.reference.owner)) };
}

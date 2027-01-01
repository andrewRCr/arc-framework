/** what became of a design unit that ended without shipping: when it was abandoned, or where a split sent its work */
import { SlugSchema, type Slug } from "../kernel/index.js";
import type { Store } from "../store/contract.js";
import { recordConflictRefusal } from "../store/conflict-diagnostics.js";
import { recordReferences, type OwnerIdentity } from "../store/identity.js";
import { decodeCutMapContent, type StoredCutMap } from "../store/kinds/cut-map/index.js";
import { parseLineageRecord, type LineageRecord, type WorkItemRef } from "../store/kinds/lineage/index.js";
import type { StoreRecord } from "../store/read.js";
import type { StoreRefusal } from "../store/refusal.js";
import { destinationsSentWork } from "../decompose/split-work.js";
import type { NameHolder, RecordGap, SplitDestination } from "./name-schema.js";
import { carriesName, identityOf, type UnitDirectory } from "./name-units.js";

type CutMap = StoredCutMap["map"];

/** what the search for retired units reads: the history, the units still listed and every record of how a unit ended */
export interface RetiredSearch {
  readonly store: Pick<Store, "history">;
  readonly units: UnitDirectory;
  readonly lineages: readonly StoreRecord[];
}
/** what a search found, and what it could not read */
export interface FoundHolders { readonly holders: readonly NameHolder[]; readonly gaps: readonly RecordGap[] }

/** keep what a refusal says about a record that could not be read */
export function gapFrom({ condition, remedy }: Pick<StoreRefusal, "condition" | "remedy">): RecordGap { return { condition, remedy }; }

/** find each retired unit that had a name when it ended or before, and each unit that a recorded rename of it leads to */
export async function findRetired(search: RetiredSearch, name: Slug): Promise<FoundHolders> {
  const found = await Promise.all(search.lineages.filter(record => carriesName(record, name)).map(record => readRetired(search, record)));
  return { holders: found.flatMap(({ holders }) => holders), gaps: found.flatMap(({ gaps }) => gaps) };
}

async function readRetired(search: RetiredSearch, record: StoreRecord): Promise<FoundHolders> {
  const unit = identityOf(record.reference.owner), lineage = parseLineageRecord(record.content), subject = `The record of how design unit ${unit.name} ended`;
  if (lineage === null) return { holders: [], gaps: [{ condition: `${subject} cannot be read.`, remedy: { text: `Repair the lineage record of ${unit.name}, then retry.` } }] };
  const disputed = lineageGaps(record);
  if (lineage.kind === "rename") {
    const { holders, gaps } = followRename(search, record, lineage);
    return { holders, gaps: [...disputed, ...gaps] };
  }
  // a unit that is still listed did not end, whatever this record says
  if (search.units.find(unit) !== undefined) return { holders: [], gaps: [] };
  const { holders, gaps } = await (lineage.kind === "abandon" ? readAbandonment(search, record) : readSplit(search, record, lineage));
  return { holders, gaps: [...disputed, ...gaps] };
}

/** a later version of the record can only add to it, so the unit was abandoned when the first of those that say so was saved */
async function readAbandonment({ store }: RetiredSearch, { reference }: StoreRecord): Promise<FoundHolders> {
  const history = await store.history({ reference, attribution: true });
  const abandoned = (abandonedAt: string | null): NameHolder => ({ is: "abandoned-unit", ...identityOf(reference.owner), abandonedAt });
  if (history.status === "refused") return { holders: [abandoned(null)], gaps: [gapFrom(history.refusal)] };
  const before = history.result.findIndex(({ content }) => content === null || parseLineageRecord(content)?.kind !== "abandon");
  const saying = before === -1 ? history.result : history.result.slice(0, before);
  return { holders: [abandoned(saying.at(-1)?.date ?? null)], gaps: [] };
}

/** the lineage lists the units a split made, by UID. an existing unit that got work is only in the split's map, by its name. */
async function readSplit(search: RetiredSearch, { reference: { owner } }: StoreRecord, lineage: LineageRecord): Promise<FoundHolders> {
  const made = lineage.successors.map((successor): SplitDestination => ({ origin: "made-by-split", ...madeUnit(search, successor) }));
  const map = await readSplitMap(search.store, owner);
  const existing = "gap" in map ? [] : existingUnitsSentWork(map).map((name): SplitDestination => ({ origin: "existing", ...unitByNameAlone(search, name) }));
  return { holders: [{ is: "split-unit", ...identityOf(owner), destinations: [...made, ...existing] }], gaps: "gap" in map ? [map.gap] : [] };
}

/** the split removes its map as it finishes, so the newest version with content is the one it finished with */
async function readSplitMap(store: Pick<Store, "history">, owner: OwnerIdentity): Promise<CutMap | { gap: RecordGap }> {
  const history = await store.history({ reference: recordReferences["work-item/cut-map"](owner) });
  if (history.status === "refused" && history.refusal.code !== "not-found") return { gap: { remedy: history.refusal.remedy,
    condition: `The map of the split that retired design unit ${owner.name} cannot be read. ${history.refusal.condition}` } };
  const content = history.status === "refused" ? null : history.result.find(entry => entry.content !== null)?.content ?? null;
  const decoded = content === null ? null : decodeCutMapContent(content);
  // an earlier split that kept the unit has a map here too, and that one does not say where the rest of the work went
  if (decoded?.success && decoded.data.map.authoring.shape !== "extraction") return decoded.data.map;
  return { gap: { condition: `The history of design unit ${owner.name} holds no readable map of the split that retired it, so an existing `
      + "design unit that got work may be missing here.",
    remedy: { text: `Compare the design units listed with the work that ${owner.name} held, and edit the line by hand.` } } };
}

function existingUnitsSentWork(map: CutMap): Slug[] {
  const sent = destinationsSentWork(map);
  return [...new Set(map.authoring.destinations.flatMap(destination => destination.kind === "existing-home" && destination.target.kind !== "document"
    && sent.has(destination.destinationId) ? [SlugSchema.parse(destination.target.slug)] : []))];
}

type SettledUnit = Omit<SplitDestination, "origin">;

function madeUnit(search: RetiredSearch, successor: WorkItemRef): SettledUnit {
  if (successor.uid === undefined) return unitByNameAlone(search, successor.name);
  const listed = search.units.find(successor);
  return listed === undefined ? { ...successor, fits: false } : { ...identityOf(listed.reference.owner), fits: search.units.fits(listed.reference) };
}

/** a name with no UID beside it means a unit for sure only while no other unit has it or ever had it */
function unitByNameAlone({ units, lineages }: RetiredSearch, name: Slug): SettledUnit {
  const listed = units.named(name), [unit] = listed;
  const alone = listed.length === 1 && !lineages.some(record => carriesName(record, name) && units.find(identityOf(record.reference.owner)) === undefined);
  return unit !== undefined && alone && unit.reference.owner.name === name && units.fits(unit.reference)
    ? { ...identityOf(unit.reference.owner), fits: true } : { name, fits: false };
}

function lineageGaps(record: StoreRecord): RecordGap[] {
  const subject = `The record of how design unit ${record.reference.owner.name} ended`;
  return record.conflicts.length === 0 ? [] : [gapFrom(recordConflictRefusal(record, subject, "lineage.conflict"))];
}

/** follow renames only as far as their records settle which unit came next */
function followRename(search: RetiredSearch, first: StoreRecord, rename: LineageRecord): FoundHolders {
  const from = first.reference.owner.name, passed = new Set([first]);
  for (let next = rename.successors[0]; next !== undefined;) {
    const unit = listedSuccessor(search, next);
    if (unit !== undefined) return { holders: [search.units.holder(unit)], gaps: [] };
    const record = retiredSuccessor(search, next);
    const unresolved: NameHolder = { is: "renamed-unit", name: from, renamedTo: next.name };
    if (record === undefined || passed.has(record)) return { holders: [unresolved], gaps: [] };
    const gaps = lineageGaps(record);
    const lineage = parseLineageRecord(record.content);
    if (gaps.length > 0 || lineage?.kind !== "rename") return { holders: [unresolved], gaps };
    passed.add(record);
    next = lineage.successors[0];
  }
  throw new Error("A validated rename has no successor");
}

function listedSuccessor(search: RetiredSearch, next: WorkItemRef): StoreRecord | undefined {
  if (next.uid !== undefined) return search.units.find(next);
  return unitByNameAlone(search, next.name).fits ? search.units.named(next.name)[0] : undefined;
}

function retiredSuccessor({ units, lineages }: RetiredSearch, { name, uid }: WorkItemRef): StoreRecord | undefined {
  if (units.named(name).length > 0) return undefined;
  const matching = lineages.filter(record => uid === undefined ? carriesName(record, name) : identityOf(record.reference.owner).uid === uid);
  return matching.length === 1 ? matching[0] : undefined;
}

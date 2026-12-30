/** Select active record generations for an explicit in-flight projection view consumer. */
import type { Slug } from "../../kernel/index.js";
import type { ProjectionSource } from "./record-source.js";
import { sameOwner, type OwnerIdentity, type RecordReference, type StateVersion } from "../identity.js";
import type { ProjectionIndex, RefusedMark } from "./index-schema.js";
import { indexLifecycleRecords, listLifecycleIndex, type LifecycleIndexOutcome } from "../lifecycle-index.js";
import { markStoreRefusal } from "./refusal-mark.js";
import { deserializeTransientIdentityRecord } from "../../errand/identity-record.js";
import { readLifecycleMetaFields } from "../lifecycle-write.js";
import type { ListingDiagnostic, StoreRecord } from "../read.js";
import { unreadRecordRemedy } from "../unread-record-remedy.js";

/** Desired view inputs, kept separately from the index's last-projected settings. */
export interface ProjectionViewSelectionInput {
  readonly store: Pick<ProjectionSource, "list" | "version">;
  readonly identity: Slug;
  readonly view: ProjectionIndex["projectedUnder"]["view"];
  readonly own: OwnerIdentity | null;
  /**
   * Primaries already read for the only units being placed. Outside the cohort view their membership is decided from
   * these records alone, without reading the active inventory, so the selection names only these units and no pin
   * outside them is reported missing.
   */
  readonly scope?: readonly StoreRecord[];
}

/** A complete selection, or evidence that prevents treating omitted records as absent. */
export type ProjectionViewSelection =
  | { readonly kind: "selected"; readonly references: readonly RecordReference[]; readonly missingPins: readonly Slug[] }
  | { readonly kind: "unavailable"; readonly diagnostics: readonly RefusedMark[]; readonly references: readonly RecordReference[] };

interface ViewCandidate {
  readonly reference: RecordReference;
  readonly owner: string | null;
  readonly cohort: string | null;
  readonly paused: boolean;
}
type ViewInventory = { readonly kind: "complete"; readonly items: readonly ViewCandidate[] }
  | { readonly kind: "unavailable"; readonly diagnostics: readonly RefusedMark[]; readonly items: readonly ViewCandidate[] };

/** Select a view's in-flight units from the whole active inventory, or outside the cohort view from a given scope. */
export async function selectProjectionView(input: ProjectionViewSelectionInput): Promise<ProjectionViewSelection> {
  // A cohort view needs other units' cohort fields, which only the whole inventory holds.
  const scope = input.view.mode === "cohort" ? undefined : input.scope;
  const inventory = scope === undefined ? await readViewInventory(input.store) : scopedViewInventory(scope);
  const own = input.own;
  const cohort = own === null ? null : inventory.items.find(item => sameOwner(item.reference.owner, own))?.cohort ?? null;
  const pins = new Set(input.view.pins);
  const references = inventory.items.filter(item => matchesView(item, input, cohort, pins))
    .filter(item => own === null || !sameOwner(item.reference.owner, own)).map(item => item.reference)
    .sort((left, right) => left.owner.name.localeCompare(right.owner.name));
  if (inventory.kind === "unavailable") return { kind: "unavailable", diagnostics: inventory.diagnostics, references };
  if (scope !== undefined) return { kind: "selected", references, missingPins: [] };
  const names = new Set(inventory.items.map(item => item.reference.owner.name));
  return { kind: "selected", references, missingPins: input.view.pins.filter(pin => !names.has(pin)) };
}

/**
 * Whether the view leaves a work item out for being paused, read from its primary record alone, so a refresh that
 * places one of its records keeps to the same rule as a full selection.
 */
export function pausedOutOfView(view: ProjectionIndex["projectedUnder"]["view"], primary: StoreRecord): boolean {
  if (view.mode === "all" || view.pins.includes(primary.reference.owner.name)) return false;
  if (primary.reference.kind === "work-item/record") {
    const decoded = deserializeTransientIdentityRecord(primary.content, primary.reference.owner.name);
    return decoded.kind === "valid" && decoded.record.state === "paused";
  }
  const fields = readLifecycleMetaFields(primary);
  return fields.status === "ok" && fields.result.pause !== null;
}

/** `all` and pins select a paused item too; `mine` and `cohort` leave it out. */
function matchesView(item: ViewCandidate, input: ProjectionViewSelectionInput, cohort: string | null, pins: ReadonlySet<string>): boolean {
  if (input.view.mode === "all" || pins.has(item.reference.owner.name)) return true;
  if (item.paused) return false;
  return input.view.mode === "cohort" ? cohort !== null && item.cohort === cohort : item.owner === input.identity;
}

async function readViewInventory(store: Pick<ProjectionSource, "list" | "version">): Promise<ViewInventory> {
  const anchor = await store.version();
  if (anchor.status === "refused") return { kind: "unavailable", diagnostics: [markStoreRefusal(anchor.refusal)], items: [] };
  const reads = await Promise.allSettled([readActiveWorkUnits(store, anchor.result), readActiveErrands(store, anchor.result)]);
  const inventories: ViewInventory[] = [];
  for (const read of reads) {
    if (read.status === "rejected") throw read.reason;
    inventories.push(read.value);
  }
  return combinedInventory(inventories);
}

function scopedViewInventory(records: readonly StoreRecord[]): ViewInventory {
  const active = records.filter(record => record.placement?.kind === "active");
  return combinedInventory([unitInventory(indexLifecycleRecords(active)), errandInventory(active)]);
}

function combinedInventory(inventories: readonly ViewInventory[]): ViewInventory {
  const items: ViewCandidate[] = [], diagnostics: RefusedMark[] = [];
  for (const inventory of inventories) {
    if (inventory.kind === "unavailable") diagnostics.push(...inventory.diagnostics);
    items.push(...inventory.items);
  }
  return diagnostics.length > 0 ? { kind: "unavailable", diagnostics, items } : { kind: "complete", items };
}

async function readActiveWorkUnits(store: Pick<ProjectionSource, "list" | "version">, asOf: StateVersion): Promise<ViewInventory> {
  const listing = await listLifecycleIndex(store, { locations: ["active"], asOf });
  if (listing.status === "refused") return { kind: "unavailable", diagnostics: [markStoreRefusal(listing.refusal)], items: [] };
  return unitInventory(listing.result);
}

function unitInventory(result: LifecycleIndexOutcome): ViewInventory {
  if (result.status === "absent") return { kind: "complete", items: [] };
  if (result.status === "unreadable") return { kind: "unavailable", diagnostics: [{ reason: result.condition, remedy: result.remedy }], items: [] };
  const diagnostics = listingProblems(result);
  const items = result.index.entries().map(entry => ({ reference: entry.reference, owner: entry.fields.owner, cohort: entry.fields.cohort,
    paused: entry.fields.pause !== null }));
  return diagnostics.length > 0 ? { kind: "unavailable", diagnostics, items } : { kind: "complete", items };
}

async function readActiveErrands(store: Pick<ProjectionSource, "list" | "version">, asOf: StateVersion): Promise<ViewInventory> {
  const listing = await store.list({ family: "work-item", kind: "work-item/record", filter: { locations: ["active"] }, asOf });
  if (listing.status === "refused") return { kind: "unavailable", diagnostics: [markStoreRefusal(listing.refusal)], items: [] };
  const result = listing.result;
  if (result.status === "absent") return { kind: "complete", items: [] };
  if (result.status === "unreadable") return { kind: "unavailable", diagnostics: [{ reason: result.condition, remedy: result.remedy }], items: [] };
  return errandInventory(result.records, listingProblems(result));
}

function errandInventory(records: readonly StoreRecord[], problems: readonly RefusedMark[] = []): ViewInventory {
  const diagnostics = [...problems], items: ViewCandidate[] = [];
  for (const record of records) {
    if (record.reference.kind !== "work-item/record") continue;
    const decoded = deserializeTransientIdentityRecord(record.content, record.reference.owner.name);
    if (decoded.kind !== "valid") {
      diagnostics.push({ reason: `Active work-item identity ${record.reference.owner.name} is ${decoded.kind}.`,
        remedy: { text: unreadRecordRemedy() } });
      continue;
    }
    if (decoded.record.kind !== "errand" || decoded.record.purpose !== "errand") continue;
    items.push({ reference: record.reference, owner: decoded.record.owner ?? null, cohort: null, paused: decoded.record.state === "paused" });
  }
  return diagnostics.length > 0 ? { kind: "unavailable", diagnostics, items } : { kind: "complete", items };
}

function listingProblems(result: { readonly diagnostics: readonly ListingDiagnostic[]; readonly missed: boolean }): RefusedMark[] {
  if (result.diagnostics.length > 0) return result.diagnostics.map(entry => ({ reason: entry.condition, remedy: entry.remedy }));
  return result.missed ? [{ reason: "The active work-item inventory is incomplete.",
    remedy: { text: "Restore a complete active work-item inventory, then retry the view selection." } }] : [];
}

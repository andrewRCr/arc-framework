/** Identity-based lifecycle queries over the public storage contract. */
import { MetaPauseSchema, ParsedMetaRecordSchema, type ParsedMetaRecord } from "../active/meta-schema.js";
import { inspectMetaPauseStructure } from "./kinds/meta/line-reading.js";
import { validateCohortPath } from "../active/cohort-path.js";
import { flatWorkUnitMetaPath } from "./lifecycle-write.js";
import { parseMetaRecord } from "../active/meta-reader.js";
import { validateState, validatePriority } from "../kernel/schema/vocabulary.js";
import type { Phase, Location } from "../work-unit/lifecycle-state.js";
import { describeConflictExit } from "./conflict-diagnostics.js";
import type { Store } from "./contract.js";
import type { OwnerIdentity, RecordReference, RecordVersion, StateVersion } from "./identity.js";
import type { ListingOutcome, ListingDiagnostic, StoreRecord } from "./read.js";
import type { Links } from "./links.js";
import type { ReadPlacement } from "./placement.js";
import type { StoreResult } from "./refusal.js";
import type { LookupInput, LookupResult } from "./lookup.js";

/** One selected work unit, retaining parsed fields and exact record identity without a path. */
export interface LifecycleEntry {
  reference: RecordReference;
  version: RecordVersion;
  fields: ParsedMetaRecord;
  placement: ReadPlacement;
  phase: Phase;
  location: Location;
  links?: Links;
  aliases?: StoreRecord["aliases"];
}
/** Identity lookup and iteration over independently selected work units. */
export interface IdentityLifecycleIndex {
  entries(): readonly LifecycleEntry[];
  get(owner: OwnerIdentity): LifecycleEntry | undefined;
}
/** Listing completeness evidence plus diagnostics for records the lifecycle projection rejects. */
export type LifecycleIndexOutcome = Exclude<ListingOutcome, { status: "complete" }> | {
  status: "complete";
  index: IdentityLifecycleIndex;
  diagnostics: ListingDiagnostic[];
  missed: boolean;
  asOf?: StateVersion;
};
/** Optional saved-state anchor shared by selected and held queries. */
export interface LifecycleIndexInput { asOf?: StateVersion; locations?: Location[] }
/** Build selected lifecycle records from the public meta listing.
 * @param store - Contract implementation.
 * @param input - Optional saved-state anchor.
 * @returns Indexed fields and combined listing and projection completeness evidence.
 */
export async function listLifecycleIndex(store: Pick<Store, "list">, input: LifecycleIndexInput = {}): Promise<StoreResult<LifecycleIndexOutcome>> {
  const { locations, ...anchor } = input;
  return indexedListing(await store.list({ family: "work-item", kind: "work-item/meta", ...anchor,
    ...(locations === undefined ? {} : { filter: { locations } }) }));
}
/** Build the interim checkout's own lifecycle records.
 * @param store - Contract implementation.
 * @param input - Optional saved-state anchor.
 * @returns Held records or the store's held-here refusal.
 */
export async function listHeldLifecycleIndex(store: Store, input: LifecycleIndexInput = {}): Promise<StoreResult<LifecycleIndexOutcome>> {
  const { locations, ...anchor } = input;
  return indexedListing(await store.list({ family: "work-item", kind: "work-item/meta", filter: { heldHere: true,
    ...(locations === undefined ? {} : { locations }) }, ...anchor }));
}
/** Compare the selected copy with this checkout's semantically agreeing copy.
 * @param store - Contract implementation.
 * @param input - Work-unit reference and optional saved-state anchor.
 * @returns Agreement, without granting write admission.
 */
export async function isLifecycleSelectedHere(store: Store, input: LifecycleIndexInput & { reference: RecordReference }): Promise<StoreResult<boolean>> {
  const anchor = input.asOf === undefined ? {} : { asOf: input.asOf };
  const held = await listHeldLifecycleIndex(store, anchor);
  if (held.status === "refused") return held;
  const selected = await listLifecycleIndex(store, anchor);
  if (selected.status === "refused") return selected;
  const owner = input.reference.owner;
  const localEntry = held.result.status === "complete" ? held.result.index.get(owner) : undefined;
  const selectedEntry = selected.result.status === "complete" ? selected.result.index.get(owner) : undefined;
  return { status: "ok", result: localEntry !== undefined && selectedEntry !== undefined
    && JSON.stringify(agreement(localEntry)) === JSON.stringify(agreement(selectedEntry)) };
}
/** Resolve transition origins and checkout claims through the contract.
 * @param store - Contract implementation.
 * @param input - Origin or checkout claim.
 * @returns The store's exact resolution or refusal.
 */
export function lookupLifecycle(store: Store, input: Extract<LookupInput, { kind: "lineage" | "claim" }>): Promise<StoreResult<LookupResult>> {
  return store.lookup(input);
}

function indexedListing(result: StoreResult<ListingOutcome>): StoreResult<LifecycleIndexOutcome> {
  if (result.status === "refused") return result;
  if (result.result.status !== "complete") return { status: "ok", result: result.result };
  return { status: "ok", result: indexCompleteListing(result.result) };
}
/** Index metas a caller already holds, as a complete listing of exactly those records would.
 * @param records - Records of any kind; only metas enter the index.
 * @returns The complete lifecycle outcome over those records.
 */
export function indexLifecycleRecords(records: readonly StoreRecord[]): LifecycleIndexOutcome {
  return indexCompleteListing({ status: "complete", records: [...records], diagnostics: [], missed: false });
}
function indexCompleteListing(listing: Extract<ListingOutcome, { status: "complete" }>): LifecycleIndexOutcome {
  const { records, ...evidence } = listing;
  const entries: LifecycleEntry[] = [];
  const diagnostics = [...evidence.diagnostics];
  for (const record of records) {
    const entry = lifecycleEntry(record);
    if (entry === undefined) continue;
    if ("reference" in entry) entries.push(entry);
    else diagnostics.push(entry);
  }
  const byIdentity = new Map(entries.map((entry) => [identityKey(entry.reference.owner), entry]));
  const index: IdentityLifecycleIndex = {
    entries: () => [...byIdentity.values()],
    get: (owner) => byIdentity.get(identityKey(owner)),
  };
  return { ...evidence, index, diagnostics, missed: evidence.missed || diagnostics.length > evidence.diagnostics.length };
}
/** Stable grouping key shared by lifecycle entries and their identity-owned companion records. */
export function identityKey(owner: OwnerIdentity): string {
  return JSON.stringify([owner.type, owner.type !== "person" && owner.uid !== undefined ? ["uid", owner.uid] : ["name", owner.name]]);
}
function lifecycleEntry(record: StoreRecord): LifecycleEntry | ListingDiagnostic | undefined {
  if (record.reference.kind !== "work-item/meta" || record.placement === undefined) return undefined;
  if (record.conflicts.length > 0) return {
    ...malformedMeta(record, `Primary record has unresolved conflicts: ${record.conflicts.map(reference => JSON.stringify(reference)).join(", ")}.`),
    remedy: { text: `Resolve the named conflict records, then retry the lifecycle inventory. ${describeConflictExit(record)}`.trimEnd() },
  };
  try {
    const decoded = ParsedMetaRecordSchema.safeParse(record.fields);
    const fields = decoded.success ? decoded.data : parseMetaRecord(record.content);
    const pauseDefects = inspectMetaPauseStructure(record.content);
    if (pauseDefects.length > 0) return malformedMeta(record, pauseDefects.join("; "));
    if (fields.pause !== null && !MetaPauseSchema.safeParse(fields.pause).success) {
      return malformedMeta(record, "Pause holds invalid durable scalar values.");
    }
    const phase = validateState(fields.state);
    if (phase === "unknown") return malformedMeta(record, `Unrecognized State ${JSON.stringify(fields.state)}.`);
    const cohortDefect = validateCohortPath(fields.cohort ?? "");
    if (cohortDefect !== null) return malformedMeta(record, cohortDefect);
    const placement = record.placement;
    flatWorkUnitMetaPath({ ...record, fields });
    const location = placement.kind === "backlog" ? placement.commitment : placement.kind;
    return { reference: record.reference, version: record.version, fields, placement, phase, location,
      ...(record.links === undefined ? {} : { links: record.links }),
      ...(record.aliases === undefined || record.aliases.length === 0 ? {} : { aliases: record.aliases }) };
  } catch (error) {
    return malformedMeta(record, `Metadata could not be parsed: ${error instanceof Error ? error.message : String(error)}`);
  }
}
function malformedMeta(record: StoreRecord, condition: string): ListingDiagnostic {
  const name = record.reference.owner.name;
  return { kind: "malformed", key: `work-item/meta:${name}`, condition: `Meta ${name}: ${condition}`,
    remedy: { text: `Repair meta ${name}, then retry the lifecycle inventory.` } };
}
function agreement(entry: LifecycleEntry): object {
  const fields = entry.fields;
  return {
    slug: entry.reference.owner.name,
    state: entry.phase,
    owner: fields.owner,
    priority: validatePriority(fields.priority),
    cohort: fields.cohort,
    dependsOn: [...new Set(fields.dependsOn)].sort(),
    placement: entry.placement,
  };
}

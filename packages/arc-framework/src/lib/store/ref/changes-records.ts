/** Decode logical record events without treating copied archive entries as new writes. */
import { withCreationReceipt } from "./history-receipts.js";
import type { HistoryEntry } from "../contract.js";
import type { OwnerIdentity, RecordReference, RecordVersion } from "../identity.js";
import type { StoreResult } from "../refusal.js";
import { expandStoredPath } from "../stored-path.js";
import { parseStoreCommitProvenance } from "../commit-provenance.js";
import type { RefBackendContext } from "./context.js";
import type { CapturedChangeWindow } from "./changes-graph.js";
import { changeCommitMessage } from "./changes-graph.js";
import { viewRefFamily } from "./view-state.js";
import { rootFamily, refOwner, decodeReference } from "./codec.js";
import { refPrototype } from "./read.js";
import { historicalMetadataFailure } from "./metadata.js";
import { HistoricalReadMemo, historicalState, type HistoricalState } from "./history-snapshots.js";
import type { ReadPlacement } from "../placement.js";
import type { FamilyId } from "../catalog.js";
import type { RefMetadata } from "./metadata.js";
import type { RefTreeEntry } from "./batch-read.js";
import { fixedStoredPathKind } from "./path-decode.js";
import { refObjectFault } from "./object-fault.js";
import { missingHistoryRefs } from "./missing-history.js";
import { unreadRecordRemedy } from "../unread-record-remedy.js";

/** Keep the record's location and prior version until cross-ref batch grouping is complete. */
export interface RefChangeEvent { entry: HistoryEntry; before: RecordVersion | null; revision: string; ref: string; order: number }

/** How long a replay may hold the event loop before it lets due timers run. */
const REPLAY_SLICE_MS = 50;

/**
 * Lets due timers run once a replay has held the event loop for a slice. Without it the replay holds the loop for its
 * whole length, and the projection lease, renewed by a timer, lapses partway through a large catch-up. Each replay
 * loop checks `due()` at every step, which costs no promise, and pauses only when a slice has passed.
 */
class ReplaySlice {
  private started = performance.now();

  /** Whether the replay has held the event loop for a slice since timers last ran. */
  due(): boolean {
    return performance.now() - this.started >= REPLAY_SLICE_MS;
  }

  /** Waits on a zero-delay timer, so every timer already due runs before the replay goes on. */
  async pause(): Promise<void> {
    await new Promise<void>(resolve => setTimeout(resolve, 0));
    this.started = performance.now();
  }
}

/** Stable logical identity retains exact key strings and normalizes a UID primary's two roles. */
function changeRecordKey(reference: RecordReference): string {
  const owner = reference.owner;
  const primary = owner.type === "work-item" && owner.uid !== undefined && ["work-item/meta", "work-item/record"].includes(reference.kind);
  return JSON.stringify([owner.type, "uid" in owner ? owner.uid ?? owner.name : owner.name,
    primary ? "work-item/primary" : reference.kind, reference.key ?? null]);
}

/** Enumerate references from every captured state, including records removed by the upper tip. */
export async function changeWindowReferences(context: RefBackendContext, captured: CapturedChangeWindow, projectOwner?: OwnerIdentity,
  memo = new HistoricalReadMemo()): Promise<StoreResult<RecordReference[]>> {
  const liveRef = captured.window.ref.replace("refs/arc/history/", "refs/arc/");
  const family = viewRefFamily(liveRef);
  if (!family) throw new Error("A record window has no registered family");
  const prototype = refPrototype(context, liveRef, rootFamily(family));
  const home = expandStoredPath(prototype, { registry: context.registry });
  const references = new Map<string, RecordReference>();
  const slice = new ReplaySlice();
  for (const entries of captured.trees.values()) {
    const records = entries.filter(({ path }) => path !== home.metadataPath && path !== home.manifestPath.slice(0, -1) && !path.startsWith(home.manifestPath));
    if (!records.length) continue;
    if (slice.due()) await slice.pause();
    const loaded = await changeTreeMetadata(context, captured, entries, home.metadataPath, memo);
    if (loaded.status === "refused") return loaded;
    const metadata = loaded.result;
    const storedOwner = refOwner(liveRef, family, metadata);
    const owner = storedOwner.type === "project" ? projectOwner ?? storedOwner : storedOwner;
    const decoded = await treeReferences(context, captured, owner, family, metadata, records, slice);
    if (decoded.status === "refused") return decoded;
    for (const reference of decoded.result) references.set(changeRecordKey(reference), reference);
  }
  return { status: "ok", result: [...references.values()] };
}

/** Decode one captured tree's record entries, letting due timers run between them. */
async function treeReferences(context: RefBackendContext, captured: CapturedChangeWindow, owner: OwnerIdentity, family: FamilyId,
  metadata: RefMetadata, records: readonly RefTreeEntry[], slice: ReplaySlice): Promise<StoreResult<RecordReference[]>> {
  const references: RecordReference[] = [];
  for (const entry of records) {
    if (slice.due()) await slice.pause();
    const decoded = changeEntryReference(context, captured, owner, family, metadata, entry);
    if (decoded.status === "refused") return decoded;
    references.push(decoded.result);
  }
  return { status: "ok", result: references };
}

async function changeTreeMetadata(context: RefBackendContext, captured: CapturedChangeWindow,
  entries: readonly RefTreeEntry[], metadataPath: string, memo: HistoricalReadMemo): Promise<StoreResult<RefMetadata>> {
  const read = memo.metadataRead(captured.window.ref, memo.entry(entries, metadataPath), captured.objects);
  if (read.kind !== "parsed") return { status: "refused", refusal: refObjectFault(captured.window.ref,
    read.kind === "absent" ? "no-metadata" : read.kind, { saved: true,
      historyRefs: read.kind === "missing" ? await missingHistoryRefs(context, [captured.window.ref]) : undefined,
    }).refusal };
  return { status: "ok", result: read.metadata };
}

function changeEntryReference(context: RefBackendContext, captured: CapturedChangeWindow, owner: OwnerIdentity,
  family: FamilyId, metadata: RefMetadata, entry: RefTreeEntry): StoreResult<RecordReference> {
  const object = captured.objects.get(entry.oid);
  if (object == null && fixedStoredPathKind(context.registry, family, entry.path) === "lineage/conflict-record") {
    return { status: "refused", refusal: refObjectFault(captured.window.ref, "missing", { key: `${captured.window.ref}:${entry.path}` }).refusal };
  }
  const reference = decodeReference(context, owner, family, entry.path, metadata, object);
  if (!reference || !("owner" in reference)) return { status: "refused", refusal: { code: "namespace-corrupt", class: "terminal", namespace: captured.window.ref,
    condition: `The saved path ${entry.path} does not decode as an admitted record.`,
    remedy: reference ? historicalMetadataFailure(captured.window.ref).remedy : { text: unreadRecordRemedy(undefined, "saved") } } };
  return { status: "ok", result: reference };
}

/** Filter each record by its own version, using ordered state for merge commits and each bound's read placement. */
export async function changeWindowEvents(context: RefBackendContext, captured: CapturedChangeWindow, references: readonly RecordReference[],
  placements?: ReadonlyMap<string, ReadPlacement>, memo = new HistoricalReadMemo()): Promise<StoreResult<RefChangeEvent[]>> {
  const events: RefChangeEvent[] = [];
  const slice = new ReplaySlice();
  for (const reference of references) {
    const own = await recordWindowEvents(context, captured, reference, memo, slice, placements);
    if (own.status === "refused") return own;
    events.push(...own.result);
  }
  return { status: "ok", result: events.sort((left, right) => left.order - right.order) };
}

async function recordWindowEvents(context: RefBackendContext, captured: CapturedChangeWindow, reference: RecordReference,
  memo: HistoricalReadMemo, slice: ReplaySlice, placements?: ReadonlyMap<string, ReadPlacement>): Promise<StoreResult<RefChangeEvent[]>> {
  const events: RefChangeEvent[] = [];
  const loaded = await recordWindowStates(context, captured, reference, memo, slice, placements);
  if (loaded.status === "refused") return loaded;
  const states = loaded.result;
  let previous: HistoricalState | undefined;
  for (const [order, row] of captured.rows.entries()) {
    if (slice.due()) await slice.pause();
    const after = states.get(row.revision);
    if (!after) throw new Error("A changed commit has no captured record state");
    const before = stateBefore(captured, states, row, previous);
    if (after.version === (before?.version ?? null)) continue;
    const selected = after.version === null ? before?.reference ?? after.reference : after.reference;
    const creationReceipt = captured.receipts.get(row.revision);
    const entry = withCreationReceipt({ ...after, reference: selected,
      provenance: parseStoreCommitProvenance(changeCommitMessage(captured, row.revision), selected) }, creationReceipt);
    events.push({ entry, before: before?.version ?? null, revision: row.revision, ref: captured.window.ref, order });
    previous = after;
  }
  return { status: "ok", result: events };
}

/** The record's state before a commit: its first parent's, or for a merge the state the walk last reached. */
function stateBefore(captured: CapturedChangeWindow, states: ReadonlyMap<string, HistoricalState>,
  row: CapturedChangeWindow["rows"][number], previous: HistoricalState | undefined): HistoricalState | undefined {
  const parent = row.parents[0] ? states.get(row.parents[0]) : undefined;
  if (row.parents.length <= 1) return parent;
  return previous ?? (captured.window.lower ? states.get(captured.window.lower) : parent);
}

async function recordWindowStates(context: RefBackendContext, captured: CapturedChangeWindow, reference: RecordReference,
  memo: HistoricalReadMemo, slice: ReplaySlice, placements?: ReadonlyMap<string, ReadPlacement>): Promise<StoreResult<Map<string, HistoricalState>>> {
  const home = { ...expandStoredPath(reference, { registry: context.registry }), ref: captured.window.ref };
  const states = new Map<string, HistoricalState>();
  for (const [revision, entries] of captured.trees) {
    if (slice.due()) await slice.pause();
    const state = await historicalState(context, reference, home, entries, captured.objects, placements?.get(revision),
      captured.recordFree.has(revision), undefined, memo);
    if (state.status === "refused") return state;
    states.set(revision, state.result);
  }
  return { status: "ok", result: states };
}

/** Keep one final record result per real batch and omit batches that restore their starting version. */
export function groupChangeBatches(events: readonly RefChangeEvent[]): HistoryEntry[] {
  const grouped = new Map<string, { first: RefChangeEvent; last: RefChangeEvent }>();
  for (const event of events) {
    const provenance = event.entry.provenance;
    const batch = "batchId" in provenance ? provenance.batchId ?? event.revision : event.revision;
    const key = JSON.stringify([changeRecordKey(event.entry.reference), batch]);
    const previous = grouped.get(key);
    grouped.set(key, { first: previous?.first ?? event, last: event });
  }
  return [...grouped.values()].filter(({ first, last }) => first.before !== last.entry.version).map(({ last }) => last.entry);
}

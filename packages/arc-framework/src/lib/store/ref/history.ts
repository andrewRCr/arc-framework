/** Record history follows immutable ref commits and filters unrelated changes. */

import { StoreCreationReceiptReader } from "../commit-creation-receipt.js";
import { checkRefTip } from "./namespace-health.js";
import { restartOnVanishedStore } from "./repository.js";
import type { HistoryEnd, HistoryEntry, HistoryInput, VersionAncestry } from "../contract.js";
import { isHistoryEnd } from "../history-end.js";
import type { RecordReference } from "../identity.js";
import type { StoreRefusal, StoreResult } from "../refusal.js";
import { expandStoredPath, type StoredRecordHome } from "../stored-path.js";
import { parseStoreCommitProvenance } from "../commit-provenance.js";
import type { RefBackendContext } from "./context.js";
import { projectIdentityQueries, projectOwnerFromObjects, admitProjectReference } from "./project-identity.js";
import { readBatchObjects, readRefTips, type BatchObject } from "./batch-read.js";
import { checkRefKey } from "./path-admission.js";
import { resolveReadReference } from "./read.js";
import { resolveArchivedReferences } from "./archive-resolution.js";
import type { ReadPlacement } from "../placement.js";
import { isUnavailableGraphFailure, readHistoricalGraph, unavailableRefHistory } from "./history-graph.js";
import { readHistoryPaths } from "./history-paths.js";
import { retiredHistoryHome } from "./retired-history.js";
import { parseHistoryRows, orderHistoryCommits, type HistoryCommit } from "./history-order.js";
import { readHistorySnapshots, type HistoricalSnapshot } from "./history-snapshots.js";
import { storedCommitLabel } from "./side-labels.js";
import { syncRefMergeBase } from "./sync-graph.js";

/** A landed state paired with the commit that changed it. */
export interface RefHistoryDetail { entry: HistoryEntry; revision: string; commit: BatchObject }

/** what a history read asks for besides the record */
type HistoryRequest = Omit<HistoryInput, "reference">;

/** Resolve a record and read its newest-first landed states from its own ref. */
export async function historyRefRecord(context: RefBackendContext, input: HistoryInput): Promise<StoreResult<HistoryEntry[]>> {
  const key = checkRefKey(input.reference, context.registry, false);
  if (key) return { status: "refused", refusal: key };
  return restartOnVanishedStore(context, async (bound) => readCapturedRefHistory(bound, input.reference, await readRefTips(bound, { includeHistory: true }), input));
}

/** Resolve record history solely against the caller's immutable namespace capture. */
export async function readCapturedRefHistory(context: RefBackendContext, requested: RecordReference,
  tips: ReadonlyMap<string, string>, request: HistoryRequest = {}): Promise<StoreResult<HistoryEntry[]>> {
  const evidence = new StoreCreationReceiptReader();
  const located = await locateRecordHistory(context, requested, tips, evidence);
  if (located.status === "refused") return located;
  const { reference, home, tip } = located.result;
  return tip ? readRefHistory({ ...context, replayObjects: true }, reference, home, tip, evidence, tips, request) : { status: "ok", result: [] };
}

/** where a record's versions are: its resolved reference, and the ref that holds them, live or retained. a ref that does not exist has no tip. */
export interface RecordHistoryLocation { readonly reference: RecordReference; readonly home: StoredRecordHome; readonly tip: string | undefined }

/**
 * find the ref that holds a record's versions, in one capture of the refs
 * @param requested - the record, its owner by name or UID
 * @param tips - the capture, retained history included
 * @param evidence - the reader of creation receipts that the caller's own reads share
 */
export async function locateRecordHistory(context: RefBackendContext, requested: RecordReference,
  tips: ReadonlyMap<string, string>, evidence: StoreCreationReceiptReader): Promise<StoreResult<RecordHistoryLocation>> {
  const key = checkRefKey(requested, context.registry, false);
  if (key) return { status: "refused", refusal: key };
  const resolved = await resolveReadReference(context, requested, tips);
  if (resolved.status === "refused") return resolved;
  let reference = resolved.result;
  if (reference.owner.type === "project") {
    const owner = projectOwnerFromObjects(tips, await readBatchObjects(context, projectIdentityQueries(tips)));
    if (owner.status === "refused") return owner;
    const admitted = admitProjectReference(reference, owner.result);
    if (admitted.status === "refused") return admitted;
    reference = admitted.result;
  }
  const archived = await resolveArchivedReferences(context, [reference], tips, evidence);
  if (archived.status === "refused") return archived;
  const retired = archived.result.length ? { status: "ok" as const, result: null } : await retiredHistoryHome(context, reference, tips);
  if (retired.status === "refused") return retired;
  const home = retired.result ?? expandStoredPath(reference, { registry: context.registry, history: archived.result.length > 0 });
  return { status: "ok", result: { reference, home, tip: tips.get(home.ref) } };
}

/** Read a record log using the immutable metadata landed in every historical commit. */
async function readRefHistory(context: RefBackendContext, reference: RecordReference,
  home: StoredRecordHome, tip: string, evidence = new StoreCreationReceiptReader(), current?: ReadonlyMap<string, string>,
  { through, attribution, ancestry }: HistoryRequest = {}): Promise<StoreResult<HistoryEntry[]>> {
  const history = ancestry ? await readRefAncestry(context, reference, home, tip, evidence, current)
    : await readRefHistoryDetails(context, reference, home, tip, evidence, undefined, current, through ? [through] : []);
  return history.status === "refused" ? history : { status: "ok",
    result: history.result.map(({ entry, commit }) => attribution ? attributedEntry(entry, commit) : entry) };
}

function attributedEntry(entry: HistoryEntry, commit: BatchObject): HistoryEntry {
  const { actor, time } = storedCommitLabel(commit);
  return { ...entry, author: actor, date: time };
}

/**
 * read every commit behind a record's state, newest first and none before one that was made from it, each with the commits
 * it was made from. the walk is not limited to the record's paths: git would then name other parents than a commit has, and
 * the commit where two copies parted may have touched none of them.
 */
async function readRefAncestry(context: RefBackendContext, reference: RecordReference, home: StoredRecordHome, tip: string,
  evidence: StoreCreationReceiptReader, current?: ReadonlyMap<string, string>): Promise<StoreResult<RefHistoryDetail[]>> {
  const unhealthy = await checkRefTip(context, home.ref, tip, home, false, current);
  if (unhealthy) return { status: "refused", refusal: unhealthy };
  const graph = await readHistoricalGraph(context, ["rev-list", "--parents", "--date-order", tip], () => unavailableRefHistory(context, reference, home.ref, current));
  if (graph.status === "refused") return graph;
  const rows = parseHistoryRows(graph.result), paths = await readHistoryPaths(context, reference, home, tip);
  const read = await readHistorySnapshots(context, reference, home, rows.map(({ revision }) => revision), paths, evidence, undefined, tip, current);
  if (read.status === "refused") return read;
  const details: RefHistoryDetail[] = [];
  for (const row of rows) {
    const after = read.result.get(row.revision);
    if (!after) throw new Error("A historical commit has no captured state");
    const ancestry = await readVersionAncestry(context, row, () => unavailableRefHistory(context, reference, home.ref, current));
    if (ancestry.status === "refused") return ancestry;
    const detail = landedDetail(row.revision, after, read.result.get(row.parents[0] ?? "")?.state);
    details.push({ ...detail, entry: { ...detail.entry, ancestry: ancestry.result } });
  }
  return { status: "ok", result: details };
}

/** name what a commit was made from. where two copies parted is asked as the sync that joined them asked it, and a failure to
 * find out is never an answer that they parted from none. */
async function readVersionAncestry(context: RefBackendContext, { revision, parents }: HistoryCommit, unavailable: () => Promise<StoreRefusal>): Promise<StoreResult<VersionAncestry>> {
  const [own, published] = parents, ancestry = { commit: revision, madeFrom: parents };
  if (own === undefined || published === undefined) return { status: "ok", result: ancestry };
  try { return { status: "ok", result: { ...ancestry, partedFrom: await syncRefMergeBase(context, own, published) } }; }
  catch (error) {
    if (!await isUnavailableGraphFailure(context, error)) throw error;
    return { status: "refused", refusal: await unavailable() };
  }
}

/** how many of the newest commits a search for a state reads first, before each further step doubles it */
const FIRST_SEARCH_COMMITS = 8;

/**
 * Retain change-commit identities for merge bases and stored-side labels. Stale-base comparisons may supply the
 * captured endpoint's folder placement for its tip; ordinary history reads use landed metadata throughout.
 * a caller that looks for `wanted` states gets the newest ones down to them, or every state when one is not there.
 */
export async function readRefHistoryDetails(context: RefBackendContext, reference: RecordReference,
  home: StoredRecordHome, tip: string, evidence = new StoreCreationReceiptReader(), ended?: ReadPlacement,
  current?: ReadonlyMap<string, string>, wanted: readonly HistoryEnd[] = []): Promise<StoreResult<RefHistoryDetail[]>> {
  const unhealthy = await checkRefTip(context, home.ref, tip, home, false, current);
  if (unhealthy) return { status: "refused", refusal: unhealthy };
  const paths = await readHistoryPaths(context, reference, home, tip);
  const graph = await readHistoricalGraph(context, ["rev-list", "--full-history", "--parents", "--topo-order", tip, "--",
    ...paths.map((path) => `:(literal)${path}`)], () => unavailableRefHistory(context, reference, home.ref, current));
  if (graph.status === "refused") return graph;
  const rows = orderHistoryCommits(parseHistoryRows(graph.result)), snapshots = new Map<string, HistoricalSnapshot>();
  for (let count = wanted.length ? FIRST_SEARCH_COMMITS : rows.length; ; count *= 2) {
    const newest = rows.slice(0, count), complete = newest.length === rows.length;
    // a partial read compares a merge with the state before it in the list, so what the merge brought together stays unread
    const needed = newest.flatMap((row) => complete || row.parents.length < 2 ? [row.revision, ...row.parents] : [row.revision]);
    const unread = [...new Set(needed)].filter((revision) => !snapshots.has(revision));
    const read = await readHistorySnapshots(context, reference, home, unread, paths, evidence, ended, tip, current);
    if (read.status === "refused") return read;
    for (const [revision, snapshot] of read.result) snapshots.set(revision, snapshot);
    const details = historyDetails(newest, snapshots, complete);
    if (complete || wanted.every((end) => details.some(({ entry }) => isHistoryEnd(entry, end)))) return { status: "ok", result: details };
  }
}

function landedDetail(revision: string, after: HistoricalSnapshot, before: HistoricalSnapshot["state"] | undefined): RefHistoryDetail {
  const reference = after.state.version === null ? before?.reference ?? after.state.reference : after.state.reference;
  return { revision, commit: after.commit, entry: { ...after.state, reference, provenance: parseStoreCommitProvenance(after.message, reference),
    ...(after.creationReceipt ? { creationReceipt: after.creationReceipt } : {}) } };
}

function historyDetails(newestFirst: readonly HistoryCommit[], snapshots: ReadonlyMap<string, HistoricalSnapshot>, complete: boolean): RefHistoryDetail[] {
  const entries: RefHistoryDetail[] = [];
  let last: HistoricalSnapshot["state"] | undefined;
  for (const row of [...newestFirst].reverse()) {
    const merge = row.parents.length > 1;
    const after = snapshots.get(row.revision);
    if (!after) throw new Error("A historical commit has no captured state");
    const parent = row.parents[0] ? snapshots.get(row.parents[0])?.state : undefined;
    const before = merge ? last ?? parent : parent;
    // what a merge changed is unknown while a partial read has no state before it, but the next merge compares with it
    if (merge && !complete && last === undefined) last = after.state;
    else if (after.state.version !== (before?.version ?? null)) {
      const detail = landedDetail(row.revision, after, before);
      entries.push(detail);
      last = detail.entry;
    }
  }
  return entries.reverse();
}

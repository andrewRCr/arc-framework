/** Native metadata capture and a disposable tip-keyed lookup cache. */

import type { StoreResult, StoreRefusal } from "../refusal.js";
import type { RefBackendContext } from "./context.js";
import type { RefLookupTree } from "./lookup.js";
import { isArchiveRef } from "./archive-read.js";
import { archiveStateFromCapture, captureArchivedFolders, selectEndedOwners } from "./ended-owners.js";
import type { RefViewState } from "./view-state.js";
import { expandStoredPath, holdsNoRecord, type StoredRecordHome } from "../stored-path.js";
import { refPrototype } from "./read.js";
import { viewRefFamily } from "./view-state.js";
import { matchesFamilyRef } from "./codec.js";
import { readBatchObjects, readRefTips, readRefTrees } from "./batch-read.js";
import type { BatchObject, RefTreeEntry } from "./batch-read.js";
import { readRefMetadata } from "./metadata.js";
import { revalidateLookupAcquisition, type RefLookupAcquisition } from "./lookup-acquisition.js";
import { refObjectFault } from "./object-fault.js";
import { missingHistoryRefs } from "./missing-history.js";
import { withLookupNameIndex, type LookupNameIndex } from "./lookup-index.js";
import { freezeValueLike } from "./freeze-value.js";

/** Readable scan evidence plus the namespaces omitted from it. */
export interface RefLookupCapture {
  trees: ReadonlyMap<string, RefLookupTree>;
  unreadable: ReadonlyMap<string, StoreRefusal>;
  acquisition?: RefLookupAcquisition;
  nameIndex?: LookupNameIndex;
}

const cache = new Map<string, { signature: string; capture: RefLookupCapture }>();

/** Capture primary, completed, registry, and own-claim metadata without a persisted index. */
export async function readLookupTrees(context: RefBackendContext, identity: string | null): Promise<StoreResult<RefLookupCapture>> {
  return readCapturedLookupTrees(context, await readRefTips(context), identity);
}

/** Resolve exactly the supplied tips without taking a second live namespace snapshot. */
export async function readCapturedLookupTrees(context: RefBackendContext, all: ReadonlyMap<string, string>,
  identity: string | null = null, revalidate = false, saved = false): Promise<StoreResult<RefLookupCapture>> {
  const session = context.readSession;
  if (session && !saved && (all === session.tips || all === session.tipsWithHistory)) {
    return session.lookupCapture ??= captureSessionLookupTrees(context, session);
  }
  const tips = selectLookupTips(all, identity);
  if (session) return captureLookupTrees(context, tips, saved);
  return readProcessLookupTrees(context, tips, identity, revalidate, saved);
}

function selectLookupTips(all: ReadonlyMap<string, string>, identity: string | null): Map<string, string> {
  return new Map([...all].filter(([ref]) => matchesFamilyRef(ref, "work-item") || matchesFamilyRef(ref, "cohort")
    || isArchiveRef(ref) || ref === "refs/arc/project/registry" || identity !== null && ref === `refs/arc/user/${identity}/claims`));
}

async function captureSessionLookupTrees(context: RefBackendContext, session: NonNullable<RefBackendContext["readSession"]>):
Promise<StoreResult<RefLookupCapture>> {
  let complete = false;
  try {
    // a name-only record read can resolve without an identity
    const identity = await context.identity().catch(() => null);
    const tips = selectLookupTips(session.tips, identity);
    const captured = await captureLookupTrees(context, tips, false);
    if (captured.status !== "ok") return captured;
    const acquired = captured.result.acquisition;
    complete = acquired !== undefined && acquired.entries.size === tips.size
      && acquired.objects.every(query => acquired.values.get(query) != null)
      // every later lookup in the session returns these refusals, so the capture keeps them only frozen
      && [...captured.result.unreadable.values()].every(refusal => freezeValueLike(refusal));
    return captured;
  } finally {
    if (!complete) session.lookupCapture = undefined;
  }
}

async function readProcessLookupTrees(context: RefBackendContext, tips: ReadonlyMap<string, string>,
  identity: string | null, revalidate: boolean, saved: boolean): Promise<StoreResult<RefLookupCapture>> {
  const signature = JSON.stringify([identity, saved, [...tips].sort(([left], [right]) => left.localeCompare(right))]);
  const prior = cache.get(context.checkoutRoot);
  if (prior?.signature === signature) {
    const acquisition = prior.capture.acquisition;
    if (!revalidate || !acquisition) return { status: "ok", result: prior.capture };
    const fresh = await revalidateLookupAcquisition(context, acquisition);
    if (fresh.unchanged) return { status: "ok", result: prior.capture };
    return { status: "ok", result: await decodeLookupCapture(context, tips, fresh.entries, fresh.objects, acquisition, saved) };
  }
  const captured = await captureLookupTrees(context, tips, saved);
  const acquisition = captured.status === "ok" ? captured.result.acquisition : undefined;
  if (captured.status === "ok" && captured.result.unreadable.size === 0 && acquisition
    && acquisition.objects.every(query => acquisition.values.get(query))) cache.set(context.checkoutRoot, { signature, capture: captured.result });
  return captured;
}

async function captureLookupTrees(context: RefBackendContext, tips: ReadonlyMap<string, string>, saved: boolean): Promise<StoreResult<RefLookupCapture>> {
  const directories = new Map<string, readonly string[]>();
  const captured = tips.size > 0 ? await readRefTrees(context, tips, undefined, directories) : new Map<string, RefTreeEntry[]>();
  // only a search by claim reads payloads, and a saved state is searched by name alone
  const payloads = saved ? [] : claimPayloadPatterns(context);
  const queries = [...new Set([...captured.values()].flatMap((entries) => entries.filter(({ path }) =>
    /(?:^|\/)metadata-[^/]+\.json$/u.test(path) || payloads.some((pattern) => pattern.test(path))).map(({ oid }) => oid)))];
  const objects = await readBatchObjects(context, queries);
  const acquisition = { tips, entries: captured, directories, objects: queries, values: objects };
  const lookup = await decodeLookupCapture(context, tips, captured, objects, acquisition, saved);
  return { status: "ok", result: withLookupNameIndex(lookup, context.readSession?.id) };
}

async function decodeLookupCapture(context: RefBackendContext, tips: ReadonlyMap<string, string>, captured: ReadonlyMap<string, RefTreeEntry[]>,
  objects: ReadonlyMap<string, BatchObject | null>, acquisition: RefLookupAcquisition, saved: boolean): Promise<RefLookupCapture> {
  const trees = new Map<string, RefLookupTree>();
  const unreadable = new Map<string, StoreRefusal>();
  for (const [ref] of tips) {
    const decoded = await decodeLookupRef(context, { ref, entries: captured.get(ref), objects, saved, current: saved ? undefined : tips });
    if (!decoded) continue;
    if ("code" in decoded) unreadable.set(ref, decoded); else trees.set(ref, decoded);
  }
  appendArchivedLookupTrees(trees, archiveStateFromCapture(tips, captured, objects, saved), unreadable);
  return { trees, unreadable, acquisition };
}

interface LookupRefRead {
  ref: string; entries?: readonly RefTreeEntry[]; objects: ReadonlyMap<string, BatchObject | null>;
  saved: boolean; current?: ReadonlyMap<string, string>;
}

async function decodeLookupRef(context: RefBackendContext, { ref, entries, objects, saved, current }: LookupRefRead):
Promise<RefLookupTree | StoreRefusal | undefined> {
  if (!entries) return refObjectFault(ref, "missing", {
    condition: `The tip or a tree of ${ref} is unavailable locally.`,
    historyRefs: await missingHistoryRefs(context, [ref], current),
  }).refusal;
  if (isArchiveRef(ref)) return;
  const home = lookupRecordHome(context, ref);
  if (holdsNoRecord(home, entries.map(({ path }) => path))) return;
  const entry = entries.find(({ path }) => path === home.metadataPath);
  const read = readRefMetadata(ref, entry, objects);
  if (read.kind !== "parsed") return refObjectFault(ref, read.kind === "absent" ? "no-metadata" : read.kind, {
    saved, historyRefs: read.kind === "missing" ? await missingHistoryRefs(context, [ref], current) : undefined,
  }).refusal;
  return { entries, metadata: read.metadata, objects };
}

function lookupRecordHome(context: RefBackendContext, ref: string): StoredRecordHome {
  const family = viewRefFamily(ref);
  if (!family) throw new Error("The lookup scan contains an unregistered ref family");
  return expandStoredPath(refPrototype(context, ref, family), { registry: context.registry });
}

/** Add each completed owner's latest folder without consulting current refs. */
export function appendArchivedLookupTrees(trees: Map<string, RefLookupTree>, state: RefViewState,
  unreadable?: Map<string, StoreRefusal>): void {
  for (const family of ["work-item", "cohort"] as const) {
    const { folders, diagnostics } = selectEndedOwners(state, captureArchivedFolders(state, family));
    for (const diagnostic of diagnostics) {
      const ref = diagnostic.key.split(":")[0] ?? diagnostic.key;
      unreadable?.set(ref, diagnostic.fault ? refObjectFault(ref, diagnostic.fault, {
        condition: diagnostic.condition, remedy: diagnostic.remedy,
      }).refusal : { code: "namespace-corrupt", class: "terminal", namespace: ref,
        condition: diagnostic.condition, remedy: diagnostic.remedy });
    }
    for (const folder of folders) trees.set(`${folder.ref}:${folder.root}`, {
      entries: folder.entries, metadata: folder.metadata, liveRef: folder.liveRef, objects: state.objects, archived: folder,
    });
  }
}

function claimPayloadPatterns(context: Pick<RefBackendContext, "registry">): RegExp[] {
  return (["work-item/record", "claims/groom", "claims/housekeep"] as const).flatMap((kind) => {
    const path = context.registry[kind].ref?.path;
    if (!path) return [];
    const pattern = path.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&").replace(/<(?:slug|uid|person|key)>/gu, "[^/]+");
    return [new RegExp(`(?:^|/)${pattern}$`, "u")];
  });
}


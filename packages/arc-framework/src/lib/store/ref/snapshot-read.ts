/** Read records and families from immutable manifest tips, confined to this identity. */
import { restartOnVanishedStore } from "./repository.js";
import { checkRefKey } from "./path-admission.js";
import type { StateVersion, RecordReference } from "../identity.js";
import type { ReadInput, ListInput, StoreRecord, ListingOutcome } from "../read.js";
import type { StoreResult } from "../refusal.js";
import type { StoreView } from "../write-check.js";
import type { RefBackendContext } from "./context.js";
import { readRefManifest } from "./manifest-read.js";
import { captureRefPointViewState, captureRefViewState, type RefViewState } from "./view-state.js";
import { capturedRefView } from "./write-views.js";
import { matchesFamilyRef, rootFamily } from "./codec.js";
import { isProjectFamily, isTokenFamily, refOwnerType } from "./path-decode.js";
import { refListingRefusal } from "./read.js";
import { isArchiveRef } from "./archive-read.js";
import { missingHistoryRefs } from "./missing-history.js";
import { refObjectFault } from "./object-fault.js";
import { listingRefMatches } from "./listing-scope.js";
import { resolveRefName } from "./reference-resolution.js";

/** Resolve saved bytes from their manifest, consulting today's tips only to route an object-loss remedy. */
export async function readSnapshotRecord(context: RefBackendContext, input: ReadInput): Promise<StoreResult<StoreRecord>> {
  if (!input.asOf) throw new Error("A snapshot read requires a state version");
  const invalid = checkRefKey(input.reference, context.registry, false);
  if (invalid) return { status: "refused", refusal: invalid };
  if (!isTokenFamily(context.registry[input.reference.kind].family)) return outsideSavedState();
  const asOf = input.asOf;
  return restartOnVanishedStore(context, async (bound) => {
    const tips = await snapshotTips(bound, asOf, { family: bound.registry[input.reference.kind].family, owner: input.reference.owner });
    if (tips.status === "refused") return tips;
    const named = await bindSavedName(bound, input.reference, tips.result);
    if (named.status === "refused") return atSavedVersion(named, asOf);
    const reference = named.result;
    const state = namesOwner(reference) ? await captureRefPointViewState(bound, tips.result, reference)
      : await captureRefViewState(bound, tips.result);
    return atSavedVersion(await savedView(bound, state).read({ ...input, reference }), asOf);
  });
}

/** Retain the requested manifest as the listing's token without writing a new one. */
export async function listSnapshotRecords(context: RefBackendContext, input: ListInput): Promise<StoreResult<ListingOutcome>> {
  if (!input.asOf) throw new Error("A snapshot listing requires a state version");
  const unsupported = refListingRefusal(input);
  if (unsupported) return { status: "refused", refusal: unsupported };
  if (!isTokenFamily(input.family)) return outsideSavedState();
  const asOf = input.asOf;
  return restartOnVanishedStore(context, async (bound) => {
    const loaded = await snapshotView(bound, asOf, input);
    if (loaded.status === "refused") return loaded;
    const listing = await loaded.result.list(input);
    return listing.status === "refused" || listing.result.status === "unreadable" ? listing
      : { status: "ok", result: { ...listing.result, asOf } };
  });
}

/** no token names the ref such a record is on, so none says what the record held then */
function outsideSavedState(): StoreResult<never> {
  return { status: "refused", refusal: { code: "unsupported", class: "recoverable", case: "uncovered-state-version",
    condition: "A saved state does not cover a direction document.", remedy: { text: "Read the document as it stands instead." } } };
}

async function snapshotView(context: RefBackendContext, version: StateVersion, input: ListInput): Promise<StoreResult<StoreView>> {
  const tips = await snapshotTips(context, version, input);
  if (tips.status === "refused") return tips;
  const state = await captureRefViewState(context, tips.result, { identityOnly: isProjectFamily(input.family) && input.family !== "project-registry" });
  const unavailable = [...state.refs].filter(([, group]) => group.entries === undefined).map(([ref]) => ref);
  return unavailable.length ? unavailableSnapshot(context, version, unavailable) : { status: "ok", result: savedView(context, state) };
}

async function snapshotTips(context: RefBackendContext, version: StateVersion, input: ListInput): Promise<StoreResult<ReadonlyMap<string, string>>> {
  const manifest = await readRefManifest(context, version);
  if (!manifest) return { status: "refused", refusal: { code: "state-unresolvable", class: "recoverable", stateVersion: version, historyRefs: [],
    condition: "The saved manifest is not available in this clone.", remedy: { text: "Rebuild the saved state from the current store and retry with its new state version." } } };
  return { status: "ok", result: selectSnapshotTips(manifest, input, await context.identity()) };
}

function savedView(context: RefBackendContext, state: RefViewState): StoreView {
  return capturedRefView(context, () => Promise.resolve({ ...state, saved: true }));
}

function namesOwner({ owner }: RecordReference): boolean {
  return owner.type === "person" || owner.type === "project" || owner.uid !== undefined;
}

/**
 * bind a name-only owner from the saved tips' names alone, so the read that follows opens only that owner's records.
 * a live owner whose current name matches outranks every archived one, so the quarters are opened only when none does.
 * a lineage name binds through the project registry instead, which the captured view reads.
 */
async function bindSavedName(context: RefBackendContext, reference: RecordReference,
  tips: ReadonlyMap<string, string>): Promise<StoreResult<RecordReference>> {
  if (namesOwner(reference) || context.registry[reference.kind].family === "lineage") return { status: "ok", result: reference };
  const live = await resolveRefName(context, reference, new Map([...tips].filter(([ref]) => !isArchiveRef(ref))), true, true);
  if (live.status === "ok" && live.result.owner.name === reference.owner.name) return live;
  return resolveRefName(context, reference, tips, false, true);
}

function atSavedVersion(result: StoreResult<StoreRecord>, version: StateVersion): StoreResult<StoreRecord> {
  if (result.status !== "refused" || result.refusal.code !== "state-unresolvable") return result;
  return { status: "refused", refusal: { ...result.refusal, stateVersion: result.refusal.stateVersion ?? version } };
}

async function unavailableSnapshot(context: RefBackendContext, version: StateVersion, unavailable: readonly string[]): Promise<StoreResult<never>> {
  const historyRefs = await missingHistoryRefs(context, unavailable);
  const { refusal } = refObjectFault(unavailable.join(", "), "missing", {
    historyRefs,
    condition: `Saved state tips or their root trees are unavailable: ${unavailable.join(", ")}`,
    remedy: { text: historyRefs.length ? "Pull the named history refs or restore the missing state objects, then retry this saved-state read."
      : "Restore or fetch the missing state objects in the store repository, then retry this saved-state read." },
  });
  return { status: "refused", refusal: { ...refusal, stateVersion: version } };
}

function selectSnapshotTips(manifest: ReadonlyMap<string, string>, input: ListInput, identity: string | null): Map<string, string> {
  const root = rootFamily(input.family);
  return new Map([...manifest].filter(([ref]) => {
    if (ref.startsWith("refs/arc/user/")) {
      if (ref.split("/")[3] !== identity || input.owner && input.owner.name !== identity) return false;
    }
    if (input.family === "lineage" && input.owner?.type === "work-item" && !input.owner.uid && matchesFamilyRef(ref, "work-item")) return true;
    if (ref === "refs/arc/project/registry" && refOwnerType(input.family) === "project") return true;
    if (["work-item", "cohort"].includes(root) && isArchiveRef(ref)) return listingRefMatches(ref, input, manifest);
    if (!matchesFamilyRef(ref, input.family)) return false;
    return listingRefMatches(ref, input, manifest);
  }));
}

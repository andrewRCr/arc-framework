/** Choose canonical checkout paths from stored records and the target's active coordinates. */
import { deserializeTransientIdentityRecord } from "../../errand/identity-record.js";
import { completedErrandAddress } from "./errand-layout.js";
import { cohortDocumentPath } from "../lifecycle-record-path.js";
import { addCurrentCohortCopies } from "./desired-cohorts.js";
import { SlugSchema, type Slug } from "../../kernel/index.js";
import { ParsedMetaRecordSchema } from "../../active/meta-schema.js";
import { identifyArcFileAddress, resolveArcPath, type ActiveLayoutContext, type WorkUnitPlacement, type WorkUnitArtifactKind } from "../../layout/index.js";
import type { KindId } from "../catalog.js";
import { KIND_REGISTRY, UNLAID_LIST_KINDS } from "../registry.js";
import { isExcludedProjectionPath } from "./discovery-exclusions.js";
import { formerScratchFolders, leavesOutKeptFile } from "./kept-files.js";
import { recordReferences, OwnerIdentitySchema, sameOwner, type RecordReference, type OwnerIdentity } from "../identity.js";
import type { StoreRecord } from "../read.js";
import { WorkUnitReadPlacementSchema, ErrandReadPlacementSchema } from "../placement.js";
import { projectionProcessState, type ProjectionRootState } from "./process-state.js";
import type { ProjectionInventory } from "./inventory.js";
import { selectProjectionView, type ProjectionViewSelection } from "./view-selection.js";
import { clashRepair } from "../clash-repair.js";
import type { ProjectionIndex, RefusedMark } from "./index-schema.js";
import { holdProjectionPaths, pathClashMark, type PathClash, type PlacedRecord } from "./path-holders.js";

const artifacts: Partial<Record<KindId, WorkUnitArtifactKind>> = {
  "work-item/meta": "meta", "work-item/task-list": "tasks", "work-item/draft": "draft", "work-item/spec": "spec", "work-item/notes": "notes",
};
/** Positive files selected from a materialization's inventory. */
export interface DesiredProjection {
  readonly files: ReadonlyMap<string, StoreRecord>;
  readonly own: OwnerIdentity | null;
  readonly unresolved: boolean;
  readonly placementKnown: (path: string, reference: RecordReference, active?: ActiveLayoutContext) => boolean;
  /** The other active units the in-flight view selects, as the active inventory reported them. */
  readonly selection: ProjectionViewSelection;
}

/** The checkout's claim: its slug, with the marker's UID wherever the marker records one. */
export interface ProjectionClaim { readonly claim: string | null; readonly claimUid?: string }

/** whether the claim could name an owner, by its slug and by the UID a design unit's marker holds, whatever the owner's kind */
export function isClaimedProjectionOwner(claim: ProjectionClaim, owner: OwnerIdentity): boolean {
  if (owner.type !== "work-item" || claim.claim === null || owner.name !== claim.claim) return false;
  return claim.claimUid === undefined || owner.uid === undefined || owner.uid === claim.claimUid;
}

/**
 * whether a primary is the checkout's own. an Errand's marker holds no UID, so only its kind tells it from a design unit
 * with its slug. a partial Errand keeps no stored record, so none is its own.
 */
export function isClaimedPrimary(root: Pick<ProjectionRootState, "claim" | "claimUid" | "claimKind">, reference: RecordReference): boolean {
  return root.claimKind === (reference.kind === "work-item/meta" ? "work-unit" : "errand") && isClaimedProjectionOwner(root, reference.owner);
}

/**
 * project visible records through the same semantic layout addresses commands use. of several live owners sharing a
 * slug, one is laid whole and the others are reported.
 * @param entries - the checkout's indexed files, which say which such owner it already shows
 * @param options - whether the own unit's read failed, the owners a re-plan lays, and whether all their listings came
 *   back complete. when they did, outside the cohort view their view membership comes from their own primaries rather
 *   than the whole active inventory, and placement is decided only for them: another owner's indexed paths keep the
 *   placement its own primary read established. in every view, a re-planned work item whose listing came back
 *   incomplete without its primary keeps all its indexed paths. a restoration of deleted files changes no holder, so
 *   it reports no clash, which the sync it precedes may be about to settle. `onDisk` lists the files found in the
 *   checkout, so a linked one that lost its index still counts them as shown. a restoration has its index to go by.
 */
export async function desiredProjectionPaths(root: ProjectionRootState, inventory: ProjectionInventory, entries: ProjectionIndex["entries"], options: {
  readonly ownUnavailable?: boolean; readonly scope?: { readonly owners: readonly OwnerIdentity[]; readonly complete: boolean };
  readonly restoring?: boolean; readonly onDisk?: readonly string[];
} = {}): Promise<DesiredProjection> {
  const primaries = inventory.records.filter(record => record.reference.kind === "work-item/meta" || isErrand(record));
  const claimed = primaries.filter(record => isClaimedPrimary(root, record.reference));
  const matches = claimed.filter(record => record.placement?.kind === "active");
  const own = matches.length === 1 ? matches[0]?.reference.owner ?? null : null;
  if (matches.length > 1) root.context.report?.({ path: root.checkout, copy: null, mark: claimClashMark(root.claim, matches) });
  const replanned = options.scope?.owners;
  // A cohort view needs other units' cohort fields, and an incomplete re-planned listing cannot settle its units'
  // membership, so both keep the whole inventory read.
  const scoped = root.view.mode === "cohort" || options.scope?.complete !== true ? undefined : replanned;
  const selection = await selectProjectionView({ store: inventory.source, identity: root.identity, view: root.view, own,
    ...(scoped === undefined ? {} : { scope: inventory.records.filter(record => record.reference.kind === "work-item/meta"
      || record.reference.kind === "work-item/record") }) });
  if (selection.kind === "unavailable") for (const mark of selection.diagnostics) root.context.report?.({ path: root.checkout, copy: null, mark });
  const onDisk = new Set(options.restoring === true || root.location.primary ? [] : options.onDisk);
  const former = formerScratchFolders(root, claimed);
  const shows = (path: string): boolean => entries[path] !== undefined || onDisk.has(path) || former.some(folder => path.startsWith(folder));
  const placed = inventory.records.flatMap((record): PlacedRecord[] => {
    const path = projectionRecordPath(root, record, primaries, own, selection, shows);
    return path === null ? [] : [[path, record]];
  });
  const { files, clashes } = holdProjectionPaths(placed, { entries, complete: inventory.complete, partial: replanned !== undefined || inventory.diagnostics.length > 0 });
  const unavailableCohorts = await addCurrentCohortCopies(root, inventory, own, files);
  // Two live claimed primaries leave the own unit unknown whatever the caller learned of its own read.
  const unknownOwn = matches.length > 1 || (options.ownUnavailable ?? (root.claim !== null && own === null && !inventory.complete(
    recordReferences["work-item/meta"](OwnerIdentitySchema.parse({ type: "work-item", name: root.claim })))));
  const unknownView = selection.kind === "unavailable" || unknownOwn && root.view.mode === "cohort";
  const placementKnown = (path: string, reference: RecordReference,
    active: ActiveLayoutContext = { claim: root.claim, layoutActive: root.layoutActive }): boolean => {
    const address = identifyArcFileAddress(path, { active });
    if (address?.kind === "cohort-copy") return !unknownOwn && !unavailableCohorts.has(address.cohort);
    // A re-planned owner whose listing came back incomplete without its primary has no placement to decide from.
    if (reference.owner.type === "work-item" && replanned !== undefined && replanned.some(owner => sameOwner(owner, reference.owner))
      && !inventory.complete(reference) && !primaries.some(primary => sameOwner(primary.reference.owner, reference.owner))) return false;
    if (!path.startsWith(`${resolveArcPath({ kind: "placement-root", tier: "active" })}/`) || reference.owner.type !== "work-item"
      || own !== null && sameOwner(reference.owner, own)) return true;
    // While the own unit is unknown, any unit the claim could name may belong in the own folder or out of it, in every view.
    if (unknownOwn && isClaimedProjectionOwner(root, reference.owner)) return false;
    if (scoped !== undefined && !scoped.some(owner => sameOwner(owner, reference.owner))) return true;
    return !unknownView || !unknownOwn && selection.references.some(selected => sameOwner(selected.owner, reference.owner));
  };
  for (const [path, record] of files) if (!placementKnown(path, record.reference)) files.delete(path);
  if (options.restoring !== true) reportPathClashes(root, clashes, placementKnown);
  return { files, own, placementKnown, selection, unresolved: unknownOwn || unknownView || unavailableCohorts.size > 0 };
}

/**
 * report each clash once per command, however many plans and linked checkouts meet it, leaving out one whose placement
 * the plan could not settle, which the unsettled claim's own report covers.
 */
function reportPathClashes(root: ProjectionRootState, clashes: readonly PathClash[], known: DesiredProjection["placementKnown"]): void {
  for (const clash of clashes) {
    const mark = pathClashMark(clash);
    if (!known(clash.path, clash.left) || !known(clash.path, clash.shown)
      || projectionProcessState().diagnostics.some(reported => reported.mark.reason === mark.reason)) continue;
    root.context.report?.({ path: root.checkout, copy: null, mark });
  }
}

/** Live work items that all match the checkout's claim: name them and the store's repair for a live clash. */
function claimClashMark(claim: string | null, matches: readonly StoreRecord[]): RefusedMark {
  return { reason: `ambiguous-claim: ${matches.length} live work items claim this checkout's slug \`${claim ?? ""}\`, so the `
    + "projection cannot tell which is its own.", remedy: clashRepair(matches.map(record => record.reference), { liveness: "live" }) };
}

/** Bind logical lifecycle placement to this checkout's own and in-flight folders. */
export function projectionWorkUnitPlacement(root: Pick<ProjectionRootState, "claim" | "layoutActive">, primary: StoreRecord,
  own: OwnerIdentity | null): WorkUnitPlacement {
  const placement = WorkUnitReadPlacementSchema.parse(primary.placement);
  if (placement.kind === "completed") return placement;
  if (placement.kind === "backlog") {
    const fields = ParsedMetaRecordSchema.parse(primary.fields);
    return { ...placement, cohort: (fields.cohort ?? "").split("/").filter(Boolean).map(part => SlugSchema.parse(part)) };
  }
  const owned = own !== null && sameOwner(primary.reference.owner, own) && root.claim === primary.reference.owner.name;
  return { kind: "active", scope: { kind: "project", location: owned
    ? { kind: "own", claim: primary.reference.owner.name, layoutActive: root.layoutActive } : { kind: "another", item: "design-unit" } } };
}


function visibleActiveOwner(primary: StoreRecord, own: OwnerIdentity | null, selection: ProjectionViewSelection): boolean {
  return primary.placement?.kind !== "active" || own !== null && sameOwner(own, primary.reference.owner)
    || selection.references.some(reference => sameOwner(reference.owner, primary.reference.owner));
}

const personalPaths: Partial<Record<KindId, (identity: Slug, key: RecordReference["key"]) => string | null>> = {
  "personal/inbox": identity => resolveArcPath({ kind: "inbox", scope: { kind: "identity", identity } }),
  "personal/working-memory": identity => resolveArcPath({ kind: "user-document", identity, document: { kind: "working-memory" } }),
  "personal/session-context": (identity, key) => typeof key === "string" ? resolveArcPath({ kind: "user-document", identity,
    document: { kind: "session-notes", workUnit: SlugSchema.parse(key) } }) : null,
  "personal/document": (identity, key) => typeof key === "string" && key.startsWith("scratch/")
    ? resolveArcPath({ kind: "scratch-document", identity, key }) : null,
};

/** Whether any view could lay a record in a checkout under this identity, before its owner's placement is read. */
export function projectableRecord(identity: Slug | null, reference: RecordReference): boolean {
  if (KIND_REGISTRY[reference.kind].projection === "never" || UNLAID_LIST_KINDS.includes(reference.kind)) return false;
  if (reference.owner.type !== "person") return true;
  const path = reference.owner.name === identity ? personalPaths[reference.kind]?.(identity, reference.key) ?? null : null;
  return path !== null && !isExcludedProjectionPath(path);
}

function personalProjectionPath(root: ProjectionRootState, record: StoreRecord): string | null {
  const { reference } = record;
  return reference.owner.type === "person" && reference.owner.name === root.identity
    ? personalPaths[reference.kind]?.(root.identity, reference.key) ?? null : null;
}


function workItemPath(record: StoreRecord, slug: Slug, placement: WorkUnitPlacement): string | null {
  const artifact = artifacts[record.reference.kind];
  if (artifact !== undefined) return resolveArcPath({ kind: "work-unit-artifact", slug, artifact, placement });
  if (record.reference.kind === "work-item/inbound") return resolveArcPath({ kind: "work-unit-inbound", slug, placement });
  if (record.reference.kind !== "work-item/companion" || typeof record.reference.key !== "string") return null;
  const key = record.reference.key;
  return key === "spec-prd" || key === "spec-rfc"
    ? resolveArcPath({ kind: "work-unit-spec-part", slug, placement, part: key === "spec-prd" ? "prd" : "rfc" })
    : resolveArcPath({ kind: "work-unit-companion", slug, placement, key });
}


function isErrand(record: StoreRecord): boolean {
  if (record.reference.kind !== "work-item/record") return false;
  const decoded = deserializeTransientIdentityRecord(record.content, record.reference.owner.name);
  return decoded.kind === "valid" && decoded.record.kind === "errand" && decoded.record.purpose === "errand";
}

function errandPath(root: ProjectionRootState, record: StoreRecord, primary: StoreRecord, own: OwnerIdentity | null): string | null {
  const logical = ErrandReadPlacementSchema.parse(primary.placement);
  if (logical.kind === "completed") {
    const address = completedErrandAddress(primary);
    return record.reference.kind === "work-item/description" && address !== null ? resolveArcPath(address) : null;
  }
  const owned = own !== null && sameOwner(primary.reference.owner, own);
  const placement = { kind: "active" as const, scope: { kind: "project" as const,
    location: owned ? { kind: "own" as const, claim: primary.reference.owner.name, layoutActive: root.layoutActive }
      : { kind: "another" as const, item: "errand" as const } } };
  if (record.reference.kind === "work-item/description") return resolveArcPath({ kind: "errand-description", slug: primary.reference.owner.name, placement });
  return record.reference.kind === "work-item/inbound"
    ? resolveArcPath({ kind: "work-unit-inbound", slug: primary.reference.owner.name, placement }) : null;
}


/** resolve one positive record with an already selected set of active owners, given the paths the checkout already shows. */
export function projectionRecordPath(root: ProjectionRootState, record: StoreRecord, primaries: readonly StoreRecord[],
  own: OwnerIdentity | null, selection: ProjectionViewSelection, shows: (path: string) => boolean): string | null {
  const personal = personalProjectionPath(root, record);
  if (personal !== null) return leavesOutKeptFile(root, record.reference, () => shows(personal)) ? null : personal;
  if (record.reference.kind === "cohort/document") return cohortDocumentPath(record);
  if (record.reference.kind === "project-inbox/inbox") {
    return resolveArcPath({ kind: "inbox", scope: { kind: "project" } });
  }
  const primary = primaries.find(primary => sameOwner(primary.reference.owner, record.reference.owner));
  if (primary === undefined) return null;
  if (!visibleActiveOwner(primary, own, selection)) return null;
  return primary.reference.kind === "work-item/record" ? errandPath(root, record, primary, own)
    : workItemPath(record, primary.reference.owner.name, projectionWorkUnitPlacement(root, primary, own));
}

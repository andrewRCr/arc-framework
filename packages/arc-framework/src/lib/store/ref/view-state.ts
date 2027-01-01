/** Lazy immutable record snapshots for a write's before and after views. */

import type { ReadPlacement } from "../placement.js";
import type { ListInput } from "../read.js";
import type { RefBackendContext } from "./context.js";
import type { RefWriteGroup } from "./write-commits.js";
import { readBatchObjects, readRefTrees, type BatchObject, type RefTreeEntry } from "./batch-read.js";
import { isManifestRef } from "./manifest.js";
import { canonicalPrimaryKind, parseRefMetadata, readRefMetadata, type RefMetadata, type RefMetadataRead } from "./metadata.js";
import { FAMILY_IDS, type FamilyId } from "../catalog.js";
import { expandStoredPath, type StoredRecordHome } from "../stored-path.js";
import { matchesFamilyRef } from "./codec.js";
import { refPrototype } from "./read.js";
import { RecordReferenceSchema, type RecordReference } from "../identity.js";
import { archiveMetadataObjects, archiveOwnerTrees, isArchiveRef } from "./archive-read.js";
import { filesBesideRecord, isConflictKind, rootFamily, unreadItemFiles } from "./path-decode.js";

/** A ref's immutable entries, optionally overlaid with prepared metadata. */
export interface RefViewGroup { entries?: readonly RefTreeEntry[]; metadata?: RefMetadata; readPlacement?: ReadPlacement }
/** All observed entries and objects without any live-ref reads during selection. */
export interface RefViewState { refs: ReadonlyMap<string, RefViewGroup>; objects: ReadonlyMap<string, BatchObject | null>; saved?: boolean }

const REGISTRY_REF = "refs/arc/project/registry";

/**
 * read only the caller's captured tips, retaining unavailable refs for diagnostics. a finished item's folder metadata is
 * loaded and its records are not, since they grow with every item that ends; a listing loads the ones it takes.
 * @param options - `identityOnly` takes from the registry only the project's identity, for a reader of records kept elsewhere.
 *   `archivedRecords` loads every finished item's records too, for a reader that takes them from the state itself.
 *   `kinds` leaves a live work item's records of other kinds unread, for a listing of these
 */
export async function captureRefViewState(context: RefBackendContext, tips: ReadonlyMap<string, string>,
  options: { identityOnly?: boolean; archivedRecords?: boolean; kinds?: ListInput["kinds"] } = {}): Promise<RefViewState> {
  const selected = new Map([...tips].filter(([ref]) => isManifestRef(ref)));
  const whole = options.identityOnly ? withoutRegistry(selected) : selected;
  const trees = whole.size ? await readRefTrees(context, whole) : new Map<string, RefTreeEntry[]>();
  if (options.identityOnly) await addProjectIdentity(context, selected, trees);
  return stateFromTrees(context, selected, trees, { archiveMetadataOnly: options.archivedRecords !== true,
    unread: unreadItemFiles(context.registry, kind => options.kinds === undefined || options.kinds.includes(kind) || isConflictKind(kind)) });
}

function withoutRegistry(tips: ReadonlyMap<string, string>): Map<string, string> {
  return new Map([...tips].filter(([ref]) => ref !== REGISTRY_REF));
}

/** the registry gains a file, and lines in its metadata, for every unit abandoned or split up, so a record kept elsewhere
 * takes only the project's identity from it */
async function addProjectIdentity(context: RefBackendContext, tips: ReadonlyMap<string, string>, trees: Map<string, RefTreeEntry[]>): Promise<void> {
  const tip = tips.get(REGISTRY_REF);
  if (tip === undefined) return;
  const scoped = (await readRefTrees(context, new Map([[REGISTRY_REF, tip]]), ["identity.json"])).get(REGISTRY_REF);
  if (scoped) trees.set(REGISTRY_REF, scoped);
}

/**
 * Materialize a known owner's captured tree and folders without losing an intact subject to an unrelated subtree.
 * A record the project owns takes from the registry only the project's identity, beside the record itself when it lives there.
 * @param options - `recordAlone` leaves the content of a work item's other records unread, for a reader of this one
 */
export async function captureRefPointViewState(context: RefBackendContext, tips: ReadonlyMap<string, string>,
  reference: RecordReference, options: { recordAlone?: boolean } = {}): Promise<RefViewState> {
  const home = expandStoredPath(reference, { registry: context.registry });
  const project = reference.owner.type === "project";
  const selected = selectPointTips(context, tips, reference, home.ref);
  const trees = await readRefTrees(context, project ? withoutRegistry(selected) : selected);
  const tip = selected.get(home.ref);
  if (tip && !trees.has(home.ref)) {
    const scoped = await readScopedPointTree(context, reference, home, tip)
      // without readable metadata nothing scopes the read, and only the whole tree says what is wrong
      ?? (home.ref === REGISTRY_REF && project ? (await readRefTrees(context, new Map([[home.ref, tip]]))).get(home.ref) : undefined);
    if (scoped) trees.set(home.ref, scoped);
  }
  if (project && home.ref !== REGISTRY_REF) await addProjectIdentity(context, selected, trees);
  const archived = archiveOwnerTrees(new Map([...trees].filter(([ref]) => isArchiveRef(ref))), [reference.owner]);
  for (const ref of trees.keys()) if (isArchiveRef(ref)) trees.set(ref, archived.get(ref) ?? []);
  return stateFromTrees(context, selected, trees, options.recordAlone ? { unread: filesBesideRecord(context.registry, reference) } : {});
}

/** name the captured refs that can hold a record. they can include every retained history ref, so only an item with no
 * live ref, which an archive may hold, looks through them all */
function selectPointTips(context: RefBackendContext, tips: ReadonlyMap<string, string>, reference: RecordReference, home: string): Map<string, string> {
  const named = reference.owner.type === "project" ? [home, REGISTRY_REF] : [home];
  const selected = new Map(named.flatMap(ref => { const tip = tips.get(ref); return tip === undefined ? [] : [[ref, tip] as const]; }));
  const archivable = ["work-item", "cohort"].includes(rootFamily(context.registry[reference.kind].family));
  if (archivable && !selected.has(home)) for (const [ref, tip] of tips) if (isArchiveRef(ref)) selected.set(ref, tip);
  return selected;
}

async function readScopedPointTree(context: RefBackendContext, reference: RecordReference, home: StoredRecordHome,
  tip: string): Promise<RefTreeEntry[] | undefined> {
  const query = `${tip}:${home.metadataPath}`, metadata = parseRefMetadata((await readBatchObjects(context, [query])).get(query), home.ref);
  if (!metadata) return;
  const canonical = RecordReferenceSchema.parse({ ...reference, kind: canonicalPrimaryKind(reference.kind, metadata),
    owner: reference.owner.type === "work-item" || reference.owner.type === "cohort"
      ? { ...reference.owner, name: metadata.slug ?? reference.owner.name } : reference.owner });
  const target = expandStoredPath(canonical, { registry: context.registry });
  const paths = [target.path, target.metadataPath, `${target.root}conflicts`,
    ...reference.owner.type === "project" && home.ref === "refs/arc/project/registry" ? ["identity.json"] : []];
  return (await readRefTrees(context, new Map([[home.ref, tip]]), paths)).get(home.ref);
}

async function stateFromTrees(context: RefBackendContext, selected: ReadonlyMap<string, string>,
  trees: ReadonlyMap<string, RefTreeEntry[]>, options: { archiveMetadataOnly?: boolean; unread?: (path: string) => boolean } = {}): Promise<RefViewState> {
  const { archiveMetadataOnly = false, unread = () => false } = options;
  const wanted = [...trees].flatMap(([ref, entries]) => {
    if (!isArchiveRef(ref)) return entries.flatMap(({ path, oid }) => unread(path) ? [] : [oid]);
    // an archived item's files sit in its folder, whose name its stored paths leave out
    return archiveMetadataOnly ? archiveMetadataObjects([entries]) : entries.flatMap(({ path, oid }) => unread(path.slice(path.indexOf("/") + 1)) ? [] : [oid]);
  });
  const objects = await readBatchObjects(context, [...new Set(wanted)]);
  return { refs: new Map([...selected.keys()].map((ref) => [ref, { entries: trees.get(ref) }])), objects };
}

/** Overlay all prepared mutations together, leaving the captured state independent. */
export async function overlayRefViewState(context: RefBackendContext, before: RefViewState,
  groups: ReadonlyMap<string, RefWriteGroup>): Promise<RefViewState> {
  const refs = new Map(before.refs);
  for (const [ref, group] of groups) {
    if (group.original.size === 0 && group.entries.size === 0) continue;
    refs.set(group.viewRef ?? ref, { entries: [...group.entries.values()], metadata: structuredClone(group.metadata), readPlacement: group.readPlacement });
  }
  const oids = [...new Set([...groups.values()].flatMap(({ entries }) => [...entries.values()].map(({ oid }) => oid)))]
    .filter((oid) => !before.objects.has(oid));
  const objects = new Map([...before.objects, ...await readBatchObjects(context, oids)]);
  return { refs, objects };
}

/** Select the physical family whose metadata identifies a live ref. */
export function viewRefFamily(ref: string): FamilyId | undefined {
  return FAMILY_IDS.find((family) => matchesFamilyRef(ref, family));
}

/** Retain captured metadata facts or use the caller's validated prepared copy. */
export function viewRefMetadata(context: RefBackendContext, state: RefViewState, ref: string, family: FamilyId): RefMetadataRead {
  const group = state.refs.get(ref);
  if (!group) return { kind: "absent" };
  if (group.metadata) return { kind: "parsed", metadata: group.metadata };
  if (!group.entries) return { kind: "missing" };
  const home = expandStoredPath(refPrototype(context, ref, family), { registry: context.registry });
  const entry = group.entries.find(({ path }) => path === home.metadataPath);
  return readRefMetadata(ref, entry, state.objects);
}

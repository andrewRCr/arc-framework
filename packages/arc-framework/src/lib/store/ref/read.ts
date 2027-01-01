/** Batched live record reads and family listings over captured local state refs. */

import { filesBesideRecord } from "./path-decode.js";
import { RefGitLockError, refGitLockRefusal } from "./git-lock.js";
import { projectRefTreeEntry } from "./entry-path.js";
import { restartOnVanishedStore } from "./repository.js";
import type { ReadPlacement } from "../placement.js";
import { archiveMetadataObjects, archiveOwnerTrees, isArchiveRef, type ArchivedFolder } from "./archive-read.js";
import { listedFolderEntries } from "./archive-listing.js";
import { listsKind, listsPlacement } from "../read.js";
import { archiveStateFromCapture, captureArchivedFolders, selectEndedOwners } from "./ended-owners.js";
import type { ListInput, ListingOutcome, ReadInput, StoreRecord } from "../read.js";
import { RecordReferenceSchema, OwnerIdentitySchema, sameOwner, sameReference, type RecordReference, type OwnerIdentity, type StateVersion } from "../identity.js";
import type { StoreResult, StoreRefusal } from "../refusal.js";
import { expandStoredPath, holdsNoRecord, isManifestPath, type StoredRecordHome } from "../stored-path.js";
import type { FamilyId } from "../catalog.js";
import { FAMILY_REGISTRY } from "../registry.js";
import { readBatchObjects, readRefTips, readRefTrees, type BatchObject, type RefTreeEntry } from "./batch-read.js";
import { decodeRecord, decodeReference, matchesFamilyRef, recordPlacement, refOwner, rootFamily, validateRecord, type RefRecordDecodeOptions } from "./codec.js";
import { canonicalPrimaryKind, parseRefMetadata, readRefMetadata, type RecordMetadata, type RefMetadata } from "./metadata.js";
import type { RefBackendContext } from "./context.js";
import { saveCapturedManifest } from "./manifest.js";
import { recordDiagnostic, archivedRecordDiagnostic } from "./content-read.js";
import { readOpenConflicts, attachOpenConflicts, conflictParentQuery, type CapturedListingRecord } from "./conflicts-read.js";
import { checkRefKey } from "./path-admission.js";
import { projectIdentityQueries, projectOwnerFromObjects, admitProjectReference, projectListInput, projectListingBinding, checkProjectIdentity,
  capturedRegistry } from "./project-identity.js";
import { resolveLineageReadReference } from "./lineage-resolution.js";

import { resolveRefName, resolveRefListInput, resolveRefReadName } from "./reference-resolution.js";
import type { RefLookupCapture } from "./lookup-trees.js";
import { readUidRefRecord } from "./read-uid.js";
import { absentRefRecord as missing, refRecordAbsence } from "./record-absence.js";
import type { RefViewState } from "./view-state.js";
import { resolveRefPointObject } from "./point-object.js";
import { refObjectFault, refDiagnosticRefusal } from "./object-fault.js";
import { publicRefDiagnostic, type CapturedRefDiagnostic } from "./capture-diagnostic.js";
import { listingRefMatches } from "./listing-scope.js";

/** Read a record, resolving name-only owners through one captured namespace. */
export async function readRefRecord(context: RefBackendContext, input: ReadInput): Promise<StoreResult<StoreRecord>> {
  const admitted = await admitPointReference(context, input.reference);
  if (admitted.status === "refused") return admitted;
  return restartOnVanishedStore(context, (bound) => readBoundRecord(bound, admitted.result, () => readRefTips(bound)));
}

/** Read current records in order, binding the repository on first admission and sharing one tip capture per attempt. */
export async function readManyRefRecords(context: RefBackendContext, references: readonly RecordReference[]): Promise<StoreResult<StoreRecord>[]> {
  const refusals: StoreResult<StoreRecord>[] = [];
  for (const reference of references) {
    const admitted = await admitPointReference(context, reference);
    if (admitted.status === "ok") return readAdmittedBatch(context, references, refusals, admitted.result);
    refusals.push(admitted);
  }
  return refusals;
}

function readAdmittedBatch(context: RefBackendContext, references: readonly RecordReference[],
  refusals: readonly StoreResult<StoreRecord>[], first: RecordReference): Promise<StoreResult<StoreRecord>[]> {
  return restartOnVanishedStore(context, async (bound) => {
    let tips: ReadonlyMap<string, string> | undefined;
    const capture = async () => tips ??= await readRefTips(bound);
    const results = [...refusals, await readBoundRecord(bound, first, capture)];
    for (let index = results.length; index < references.length; index += 1) {
      const reference = references[index];
      if (reference === undefined) throw new TypeError("Expected a record reference");
      const admitted = await admitPointReference(bound, reference);
      results.push(admitted.status === "refused" ? admitted : await readBoundRecord(bound, admitted.result, capture));
    }
    return results;
  });
}

async function admitPointReference(context: RefBackendContext, reference: RecordReference): Promise<StoreResult<RecordReference>> {
  const invalidKey = checkRefKey(reference, context.registry, false);
  if (invalidKey) return { status: "refused", refusal: invalidKey };
  return reference.owner.type === "person" ? resolveReadReference(context, reference) : { status: "ok", result: reference };
}

/** Read an admitted reference from the repository its operation bound. */
async function readBoundRecord(context: RefBackendContext, reference: RecordReference,
  capture: () => Promise<ReadonlyMap<string, string>>): Promise<StoreResult<StoreRecord>> {
  const byUid = await readUidRefRecord(context, reference);
  if (byUid) return byUid;
  const tips = await capture();
  const resolved = await resolveRefReadName(context, reference, tips);
  if (resolved.status === "refused") return resolved;
  reference = resolved.result.reference;
  const home = expandStoredPath(reference, { registry: context.registry });
  const tip = tips.get(home.ref);
  if (!tip && reference.owner.type !== "project") return readArchivedRecord(context, reference, tips, resolved.result.lookup);
  const recordQuery = `${tip}:${home.path}`;
  const metadataQuery = `${tip}:${home.metadataPath}`;
  const conflictsQuery = `${tip}:${home.root}conflicts`;
  const parentQuery = tip ? conflictParentQuery(tip, home.root) : "";
  const objects = await readBatchObjects(context, [...(tip ? [metadataQuery, recordQuery, conflictsQuery, parentQuery] : []),
    ...(reference.owner.type === "project" ? projectIdentityQueries(tips) : [])]);
  const admitted = projectReadReference(reference, tips, objects);
  if (admitted.status === "refused") return admitted;
  reference = admitted.result;
  if (!tip) return missing(reference);
  const object = objects.get(recordQuery);
  const acquired = await readPointMetadata(context, reference, home, tip, objects.get(metadataQuery));
  if (acquired.status === "refused") return acquired;
  const { metadata } = acquired.result;
  if (object?.type !== "blob") return refRecordAbsence(context, reference, home, tip);
  const owner = resolveCapturedOwner(context, reference, home, metadata, object);
  if (owner.status === "refused") return owner;
  reference = RecordReferenceSchema.parse({ ...reference, owner: owner.result });
  return readBoundContent(context, reference, home, { object, stored: acquired.result, conflicts: objects.get(conflictsQuery), parent: objects.get(parentQuery) });
}

async function readPointMetadata(context: RefBackendContext, reference: RecordReference,
  home: StoredRecordHome, tip: string, object: BatchObject | null | undefined): Promise<StoreResult<RecordMetadata>> {
  const resolvedMetadata = await resolveRefPointObject(context, { ref: home.ref, tip, path: home.metadataPath }, object);
  if (resolvedMetadata.kind === "missing") return { status: "refused", refusal: refObjectFault(home.ref, "missing", { reference }).refusal };
  if (resolvedMetadata.kind === "absent") return holdsNoRecord(home, resolvedMetadata.entries.map(({ path }) => path))
    ? missing(reference) : { status: "refused", refusal: refObjectFault(home.ref, "no-metadata").refusal };
  const read = readRefMetadata(home.ref, resolvedMetadata.object);
  if (read.kind !== "parsed") {
    const entries = (await readRefTrees(context, new Map([[home.ref, tip]]))).get(home.ref);
    if (!entries) return { status: "refused", refusal: refObjectFault(home.ref, "missing", { reference }).refusal };
    if (holdsNoRecord(home, entries.map(({ path }) => path))) return missing(reference);
    return { status: "refused", refusal: refObjectFault(home.ref, "unparseable").refusal };
  }
  return { status: "ok", result: read };
}

async function readBoundContent(context: RefBackendContext, reference: RecordReference, home: StoredRecordHome,
  captured: { object: BatchObject; stored: RecordMetadata; conflicts: BatchObject | null | undefined; parent: BatchObject | null | undefined }): Promise<StoreResult<StoreRecord>> {
  const conflicts = await readOpenConflicts(context, reference, captured.conflicts, { ...home, parent: captured.parent });
  if (conflicts.status === "refused") return conflicts;
  const record = decodeRecord(context, reference, captured.object, captured.stored, home.path, conflicts.result, undefined, { pointRead: true });
  return "reference" in record ? { status: "ok", result: record } : { status: "refused", refusal: {
    code: "record-malformed", class: "recoverable", reference, rule: record.condition,
    condition: record.condition, remedy: record.remedy } };
}

/** Resolve a typed reference against captured tips before choosing its stored address. */
export async function resolveReadReference(context: RefBackendContext, reference: RecordReference, tips?: ReadonlyMap<string, string>): Promise<StoreResult<RecordReference>> {
  if (reference.owner.type === "person") {
    const identity = await context.identity();
    if (identity === null) return { status: "refused", refusal: { code: "not-found", class: "recoverable", reference,
      condition: "No arc.identity is configured for person-owned state",
      remedy: { text: "Configure arc.identity, then retry.", argv: ["git", "config", "arc.identity", reference.owner.name] } } };
    const other = otherIdentityRefusal(reference, identity);
    if (other) return { status: "refused", refusal: other };
  }
  if (context.registry[reference.kind].family === "lineage") return resolveLineageReadReference(context, reference, tips);
  if (reference.owner.type === "work-item" || reference.owner.type === "cohort") {
    return resolveRefName(context, reference, tips ?? await readRefTips(context));
  }

  return { status: "ok", result: reference };
}

/** The identity an identity-scoped family lists under: undefined where none is configured, and null for any other family. */
export async function listingIdentity(context: RefBackendContext, family: FamilyId): Promise<string | null | undefined> {
  return FAMILY_REGISTRY[family].scope === "identity" ? await context.identity() ?? undefined : null;
}

/** Another person's identity ref, which every read treats as absent, as a saved read does; a listing naming another person reads none. */
export function otherIdentityRef(ref: string, identity: string | null, owner?: ListInput["owner"]): boolean {
  return ref.startsWith("refs/arc/user/") && (ref.split("/")[3] !== identity || owner?.type === "person" && owner.name !== identity);
}

/** Refuse a person-owned reference outside the configured identity as an absent record. */
function otherIdentityRefusal(reference: RecordReference, identity: string): StoreRefusal | undefined {
  if (reference.owner.type !== "person" || reference.owner.name === identity) return undefined;
  return { code: "not-found", class: "recoverable", reference,
    condition: `The requested personal identity ${reference.owner.name} is not the configured identity ${identity}.`,
    remedy: { text: `Select ${identity}'s personal record or configure arc.identity as ${reference.owner.name}, then retry.` } };
}

/** Decode and validate the requested owner against captured metadata and content. */
export function resolveCapturedOwner(context: RefBackendContext, reference: RecordReference, home: StoredRecordHome,
  metadata: RefMetadata, object: BatchObject, saved = false): StoreResult<OwnerIdentity> {
  const family = context.registry[reference.kind].family;
  if (reference.owner.type === "project") return { status: "ok", result: reference.owner };
  if (family !== "lineage") return { status: "ok", result: refOwner(home.ref, family, metadata) };
  const decoded = decodeReference(context, reference.owner, family, home.path, metadata, object);
  if (!decoded || !("owner" in decoded)) return { status: "refused", refusal: {
    code: "record-malformed", class: "recoverable", reference, rule: "store.lineage-owner",
    condition: "The lineage record's owner cannot be decoded from its registry metadata or conflict target.",
    remedy: { text: saved
      ? "Read this record from a readable saved state or the current state; repairing current metadata does not change this saved entry."
      : `Repair the stored entry at ${home.path} and its owner metadata, then retry.` },
  } };
  const requested = reference.owner;
  const matches = requested.type !== "person" && requested.uid !== undefined ? sameOwner(requested, decoded.owner)
    : requested.type === decoded.owner.type && requested.name === decoded.owner.name;
  return matches ? { status: "ok", result: decoded.owner } : missing(reference);
}

/** List a registered family from one tip capture, tree check, recursive diff, and blob batch. */
export async function listRefRecords(context: RefBackendContext, input: ListInput): Promise<StoreResult<ListingOutcome>> {
  const unsupported = refListingRefusal(input);
  if (unsupported) return { status: "refused", refusal: unsupported };
  return restartOnVanishedStore(context, (bound) => listBoundRecords(bound, input));
}

/** List an admitted family from the repository its operation bound. */
async function listBoundRecords(context: RefBackendContext, input: ListInput): Promise<StoreResult<ListingOutcome>> {
  try { return await listCapturedRecords(context, input); }
  catch (error) {
    if (error instanceof RefGitLockError) return { status: "refused", refusal: refGitLockRefusal(error) };
    throw error;
  }
}

async function listCapturedRecords(context: RefBackendContext, input: ListInput): Promise<StoreResult<ListingOutcome>> {
  const identity = await listingIdentity(context, input.family);
  const captured = await readRefTips(context);
  const resolved = await resolveRefListInput(context, input, captured);
  if (resolved.status === "refused") return resolved;
  input = resolved.result;
  const asOf = await saveCapturedManifest(context, captured);
  if (identity === undefined) return { status: "ok", result: { status: "absent", asOf } };
  const tips = selectLiveListingTips(captured, input, identity);
  if (tips.size === 0) return { status: "ok", result: { status: "absent", asOf } };
  const trees = await readRefTrees(context, tips);
  const projectFamily = input.family === "project-inbox" || input.family === "project-registry";
  const live = [...trees].flatMap(([ref, entries]) => isArchiveRef(ref) ? [] : entries.map(({ oid }) => oid));
  // folder metadata says which finished items this listing decodes, so the rest of each quarter stays unread
  const quarters = new Map([...trees].filter(([ref]) => isArchiveRef(ref)));
  const folders = input.owner ? archiveOwnerTrees(quarters, [input.owner]) : quarters;
  const objects = await readBatchObjects(context, [...new Set([...live, ...archiveMetadataObjects(folders.values())]),
    ...(projectFamily ? projectIdentityQueries(captured) : [])]);
  const project = projectFamily ? projectListingBinding(capturedRegistry(captured, objects), objects) : undefined;
  if (project && !project.diagnostic) {
    const admitted = projectListInput(input, project.owner);
    if (admitted.status === "refused") return admitted;
    input = admitted.result;
  }
  const groups = [...tips.keys()].filter(ref => !isArchiveRef(ref)).map((ref) => {
    const entries = trees.get(ref);
    return decodeCapturedRef(context, input, ref, entries, objects, undefined, project?.owner);
  });
  if ([...tips.keys()].some(isArchiveRef)) groups.push(await readArchivedListing(context, input, archiveStateFromCapture(captured, trees, objects)));
  const records = groups.flatMap((group) => group.records);
  const diagnostics = groups.flatMap((group) => group.diagnostics);
  if (project?.diagnostic && !diagnostics.some(({ key }) => key === project.diagnostic?.key)) diagnostics.push(project.diagnostic);
  if (groups.length > 0 && groups.every((group) => group.unreadable)) return { status: "ok", result: { status: "unreadable",
    condition: diagnostics.map((diagnostic) => diagnostic.condition).join("; "),
    remedy: { text: diagnostics.map((diagnostic) => diagnostic.remedy.text).join(" ") } } };
  const hasExcluded = groups.some(group => group.hasExcluded);
  return { status: "ok", result: liveListingOutcome(input, { records, diagnostics, hasExcluded }, asOf) };
}

function liveListingOutcome(input: ListInput, result: DecodedRecords, asOf: StateVersion): ListingOutcome {
  const listing = readableRefListing(input, result, asOf);
  return listing.status === "complete" && listing.records.length === 0 && listing.diagnostics.length === 0
    ? { status: "absent", asOf } : listing;
}

function selectLiveListingTips(captured: ReadonlyMap<string, string>, input: ListInput, identity: string | null): Map<string, string> {
  const archives = ["work-item", "cohort"].includes(rootFamily(input.family));
  return new Map([...captured].filter(([ref]) => (matchesFamilyRef(ref, input.family) && !otherIdentityRef(ref, identity, input.owner)
    || archives && isArchiveRef(ref)) && listingRefMatches(ref, input, captured)));
}

/** the entries a listing takes from a finished item's folder, chosen by name before any of them is loaded */
export function takenFolderEntries(context: RefBackendContext, input: ListInput, folder: ArchivedFolder): RefTreeEntry[] {
  const home = expandStoredPath(refPrototype(context, folder.liveRef, input.family), { registry: context.registry });
  return listedFolderEntries(context, input, folder, home);
}

/** captured objects with these entries' content added, for a capture that loaded only the metadata of finished items */
export async function withEntryObjects(context: RefBackendContext, objects: ReadonlyMap<string, BatchObject | null>,
  entries: readonly RefTreeEntry[]): Promise<ReadonlyMap<string, BatchObject | null>> {
  const unread = new Set(entries.map(({ oid }) => oid).filter(oid => !objects.has(oid)));
  return unread.size === 0 ? objects : new Map([...objects, ...await readBatchObjects(context, [...unread])]);
}

/**
 * select finished items by their metadata, then load and decode only what the listing takes from each folder. an item the
 * filter leaves out stays unread, so only a listing that includes it reports damage in its records.
 */
export async function readArchivedListing(context: RefBackendContext, input: ListInput, state: RefViewState):
Promise<DecodedRecords & { leftOut: ArchivedFolder[] }> {
  const ended = selectEndedOwners(state, captureArchivedFolders(state, input.family, input.owner ? [input.owner] : undefined));
  const included = new Set(ended.folders.filter(folder => listsPlacement(input, recordPlacement(folder.metadata, folder.placement))));
  const listed = [...included].map(folder => ({ ...folder, entries: takenFolderEntries(context, input, folder) }));
  const objects = await withEntryObjects(context, state.objects, listed.flatMap(({ entries }) => entries));
  const decoded = listed.map(folder => {
    const group = decodeCapturedRef(context, input, folder.liveRef, folder.entries, objects, folder, undefined, folder.placement, { saved: state.saved });
    return { ...group, diagnostics: group.diagnostics.map(diagnostic => archivedRecordDiagnostic(folder.ref, folder.root, diagnostic)) };
  });
  return { records: decoded.flatMap(group => group.records), diagnostics: [...ended.diagnostics, ...decoded.flatMap(group => group.diagnostics)],
    hasExcluded: decoded.some(group => group.hasExcluded), leftOut: ended.folders.filter(folder => !included.has(folder)),
    ...[...state.refs].filter(([ref]) => isArchiveRef(ref)).every(([, group]) => !group.entries) ? { unreadable: true as const } : {} };
}

/** assemble kind-scoped absence and diagnostics for captured listings */
export function readableRefListing(input: ListInput, { records, diagnostics, hasExcluded }: DecodedRecords, asOf?: StateVersion): ListingOutcome {
  const anchor = asOf === undefined ? {} : { asOf };
  if ((input.kind ?? input.kinds) !== undefined && records.length === 0 && !hasExcluded && diagnostics.length === 0) return { status: "absent", ...anchor };
  return { status: "complete", records, diagnostics: diagnostics.map(publicRefDiagnostic), missed: diagnostics.length > 0, ...anchor };
}

/** the records and defects a listing decodes, before it becomes an outcome */
export interface DecodedRecords {
  records: StoreRecord[];
  diagnostics: CapturedRefDiagnostic[];
  hasExcluded?: boolean;
  unreadable?: true;
  conflictRefusals?: ReadonlyMap<string, StoreRefusal>;
}

/** Decode one ref without observing live tips, with optional prepared metadata. */
export function decodeCapturedRef(context: RefBackendContext, input: ListInput, ref: string,
  entries: readonly RefTreeEntry[] | undefined, objects: ReadonlyMap<string, BatchObject | null>, metadataOverride?: RecordMetadata, projectOwner?: OwnerIdentity,
  placement?: ReadPlacement, options: RefRecordDecodeOptions = {}): DecodedRecords {
  if (!entries) return unreadableRef(ref);
  const prototype = refPrototype(context, ref, input.family);
  const home = expandStoredPath(prototype, { registry: context.registry });
  if (holdsNoRecord(home, entries.map(({ path }) => path))) return { records: [], diagnostics: [] };
  const stored = metadataOverride ?? capturedMetadata(home, entries, objects, options.saved ?? false);
  if (!("metadata" in stored)) return stored;
  const owner = projectOwner ?? refOwner(ref, input.family, stored.metadata);
  const excluded = !listsPlacement(input, recordPlacement(stored.metadata, placement));
  const scope = { input, owner, stored, placement, options, excluded };
  const records: CapturedListingRecord[] = [];
  const diagnostics: CapturedRefDiagnostic[] = [];
  for (const entry of entries) {
    if (entry.path === home.metadataPath || isManifestPath(home, entry.path)) continue;
    const record = decodeCapturedEntry(context, scope, entry, objects.get(entry.oid));
    if (!record) continue;
    if ("reference" in record) records.push(record); else diagnostics.push(record);
  }
  const attached = attachOpenConflicts(context, selectRecords(records, input), entries, objects, options.saved);
  return { ...attached, diagnostics: [...diagnostics, ...attached.diagnostics] };
}

interface CapturedEntryScope {
  input: ListInput;
  owner: OwnerIdentity;
  stored: RecordMetadata;
  placement?: ReadPlacement;
  options: RefRecordDecodeOptions;
  excluded: boolean;
}

/** decode or validate entries of the requested kind, after admitting their stored paths */
function decodeCapturedEntry(context: RefBackendContext, scope: CapturedEntryScope, entry: RefTreeEntry,
  object: BatchObject | null | undefined): CapturedListingRecord | CapturedRefDiagnostic | null {
  const { input, owner, stored, options } = scope;
  const { family } = input;
  if (entry.invalidName) return recordDiagnostic(entry.path, { kind: "malformed", condition: "The stored path is not valid UTF-8" }, options.saved);
  const reference = decodeReference(context, owner, family, entry.path, stored.metadata, object);
  if (!reference) return recordDiagnostic(entry.path, object?.type === "blob"
    ? { kind: "malformed", condition: "The stored path does not name an admitted record", unknownPath: true }
    : { kind: "unreadable", condition: "The stored blob is not available locally" }, options.saved);
  if (!("owner" in reference)) {
    const { recordKinds, ...mismatch } = reference;
    if (!recordKinds.some(kind => listsKind(input, kind))) return null;
    return options.saved ? { ...mismatch, remedy: recordDiagnostic(mismatch.key, mismatch, true).remedy } : mismatch;
  }
  if (context.registry[reference.kind].family !== family || !listsKind(input, reference.kind)) return null;
  if (object?.type !== "blob") return recordDiagnostic(entry.path, {
    kind: "unreadable", condition: "The stored blob is not available locally",
  }, options.saved);
  return decodeListingEntry(context, scope, reference, object, entry.path);
}

function decodeListingEntry(context: RefBackendContext, { stored, placement, options, excluded }: CapturedEntryScope,
  reference: RecordReference, object: BatchObject, path: string): CapturedListingRecord | CapturedRefDiagnostic {
  const record: CapturedListingRecord | CapturedRefDiagnostic = excluded
    ? validateRecord(context, reference, object, stored, path, placement, options.saved) ?? { reference, excluded: true }
    : decodeRecord(context, reference, object, stored, path, [], placement, options);
  if ("reference" in record) {
    const invalid = checkProjectIdentity(reference, new TextDecoder().decode(object.bytes), object);
    if (invalid) return recordDiagnostic(path, { kind: "malformed", condition: invalid.condition }, options.saved);
  }
  return record;
}

function capturedMetadata(home: StoredRecordHome, entries: readonly RefTreeEntry[],
  objects: ReadonlyMap<string, BatchObject | null>, saved: boolean): RecordMetadata | DecodedRecords {
  const entry = entries.find((candidate) => candidate.path === home.metadataPath);
  const read = readRefMetadata(home.ref, entry, objects);
  if (read.kind === "parsed") return read;
  if (read.kind === "missing") return unreadableRef(home.ref,
    `The metadata blob at ${home.metadataPath} on ${home.ref} is unavailable locally.`);
  const foreign = read.kind === "absent" && entries.find((candidate) => /^metadata-[0-9a-f-]+\.json$/u.test(candidate.path)
    && parseRefMetadata(objects.get(candidate.oid)) !== null);
  if (foreign) return { records: [], diagnostics: entries.filter((candidate) => candidate !== foreign
    && !isManifestPath(home, candidate.path)).map((candidate) => recordDiagnostic(candidate.path, {
      kind: "key-mismatch", condition: "The metadata filename names a UID other than its ref's owner",
    }, saved)) };
  return { records: [], unreadable: true,
    diagnostics: [refObjectFault(home.ref, read.kind === "absent" ? "no-metadata" : "unparseable", { saved }).diagnostic] };
}

function unreadableRef(ref: string, condition = `The tip or a tree of ${ref} is not available locally`): DecodedRecords {
  return { records: [], unreadable: true, diagnostics: [refObjectFault(ref, "missing", { condition }).diagnostic] };
}

function selectRecords(records: readonly CapturedListingRecord[], input: ListInput): CapturedListingRecord[] {
  return records.filter((record) => (!input.kind || input.kind === record.reference.kind)
    && (!input.owner || sameOwner(input.owner, record.reference.owner)));
}

/** Construct a reference shell for resolving a captured ref's auxiliary paths. */
export function refPrototype(context: RefBackendContext, ref: string, family: FamilyId): RecordReference {
  const root = rootFamily(family);
  const kind = Object.values(context.registry).find((candidate) => candidate.ref && candidate.family === root);
  if (!kind) throw new Error(`No ref home for ${family}`);
  const person = root === "personal" || root === "claims";
  const owner = OwnerIdentitySchema.parse(person ? { type: "person", name: ref.split("/")[3] }
    : root === "work-item" || root === "cohort" ? { type: root, name: "unresolved", uid: ref.split("/").at(-1) }
      : { type: "project", name: "project" });
  return RecordReferenceSchema.parse({ owner, kind: kind.id, ...(kind.key === null ? {} : { key: "unresolved" }) });
}

function projectReadReference(reference: RecordReference, tips: ReadonlyMap<string, string>,
  objects: ReadonlyMap<string, BatchObject | null>): StoreResult<RecordReference> {
  if (reference.owner.type !== "project") return { status: "ok", result: reference };
  const owner = projectOwnerFromObjects(tips, objects);
  return owner.status === "refused" ? owner : admitProjectReference(reference, owner.result);
}

async function readArchivedRecord(context: RefBackendContext, reference: RecordReference, tips: ReadonlyMap<string, string>,
  lookup?: RefLookupCapture): Promise<StoreResult<StoreRecord>> {
  const family = context.registry[reference.kind].family;
  if (reference.owner.type === "person" || !reference.owner.uid || !["work-item", "cohort"].includes(rootFamily(family))) return missing(reference);
  const selected = new Map([...tips].filter(([ref]) => isArchiveRef(ref)));
  if (!selected.size) return missing(reference);
  const located = [...lookup?.trees.values() ?? []].find(tree => tree.liveRef === expandStoredPath(reference, { registry: context.registry }).ref)?.archived;
  const quarters = located ? undefined : await readRefTrees(context, selected);
  // A quarter whose tree cannot be read may hold the owner's folder, or a later one, so no folder found settles the read.
  const unreadable = quarters && [...selected.keys()].find((ref) => !quarters.has(ref));
  if (unreadable) return { status: "refused", refusal: refObjectFault(unreadable, "missing", {
    condition: `The tip or a tree of ${unreadable} is unavailable locally.`,
  }).refusal };
  const trees = located ? new Map([[located.ref, located.entries.map(entry => projectRefTreeEntry(entry, { fromPrefix: "", toPrefix: located.root }))]])
    : archiveOwnerTrees(quarters ?? new Map(), [reference.owner]);
  const beside = filesBesideRecord(context.registry, reference);
  const objects = await readBatchObjects(context, [...new Set([...trees.values()].flatMap((entries) =>
    entries.flatMap(({ path, oid }) => beside(path.slice(path.indexOf("/") + 1)) ? [] : [oid])))]);
  const state = archiveStateFromCapture(tips, new Map([...selected.keys()].map(ref => [ref, trees.get(ref) ?? []])), objects);
  const ended = selectEndedOwners(state, captureArchivedFolders(state, family, [reference.owner]));
  const diagnostic = ended.diagnostics[0];
  if (diagnostic) return { status: "refused", refusal: refDiagnosticRefusal(diagnostic.key.split(":")[0] ?? diagnostic.key, diagnostic) };
  const folder = ended.folders.find(({ owner }) => sameOwner(owner, reference.owner));
  if (!folder) return missing(reference);
  return readArchivedFolder(context, folder, reference, objects);
}

/** Read one archived record while retaining its own decoding or unavailable-object refusal. */
export function readArchivedFolder(context: RefBackendContext, folder: ArchivedFolder, reference: RecordReference,
  objects: ReadonlyMap<string, BatchObject | null>, saved = false): StoreResult<StoreRecord> {
  const family = context.registry[reference.kind].family;
  reference = RecordReferenceSchema.parse({ ...reference, kind: canonicalPrimaryKind(reference.kind, folder.metadata), owner: folder.owner });
  // The owner is resolved only now, so its companion aliases are checked under the folder's slug, as a live read checks them.
  const invalidKey = checkRefKey(reference, context.registry);
  if (invalidKey) return { status: "refused", refusal: invalidKey };
  const decoded = decodeCapturedRef(context, { family, kind: reference.kind, owner: reference.owner }, folder.liveRef,
    folder.entries, objects, folder, undefined, folder.placement, { saved, pointRead: true });
  const conflictRefusal = decoded.conflictRefusals?.get(expandStoredPath(reference, { registry: context.registry }).path);
  if (conflictRefusal) return { status: "refused", refusal: conflictRefusal };
  const record = decoded.records.find(record => sameReference(record.reference, reference));
  if (record) return { status: "ok", result: record };
  const path = expandStoredPath(reference, { registry: context.registry }).path;
  const diagnostic = decoded.diagnostics.find(entry => entry.key === path);
  if (diagnostic?.fault) return { status: "refused", refusal: refObjectFault(folder.ref, diagnostic.fault, {
    reference, condition: diagnostic.condition, remedy: diagnostic.fault === "missing" ? { text: saved
      ? "Restore or fetch the missing record objects, then retry this saved-state read."
      : "Restore or fetch the missing record objects, then retry the read." } : diagnostic.remedy,
  }).refusal };
  if (diagnostic) return { status: "refused", refusal: { code: "record-malformed", class: "recoverable", reference,
    rule: diagnostic.condition, condition: diagnostic.condition, remedy: diagnostic.remedy } };
  return saved ? missing(reference, "The record is absent from this saved state.",
    "Select a saved state containing this record, or use the current store state, then retry the saved-state read.") : missing(reference);
}

/** Ref-backed state cannot infer checkout ownership from stored record placement. */
export function refListingRefusal(input: ListInput): StoreRefusal | null {
  return input.filter?.heldHere ? { code: "unsupported", class: "recoverable", case: "held-here",
    condition: "Stored state does not identify which item this checkout holds.",
    remedy: { text: "Use lookup with this checkout's claim, or list without heldHere." },
  } : null;
}

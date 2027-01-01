/** Establish physical backlog ownership before interpreting an unindexed file's name. */
import { loadProjectionPathGroup } from "./index-memory.js";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { gateRead } from "./read-gate.js";
import { parseStampedFile } from "./stamp.js";
import { inspectProspectiveStub, stubCreationRemedy, type ProspectiveStub } from "./stub-adoption.js";
import { ArcLayoutAddressSchema, resolveArcPath, identifyArcFileAddress, type ArcLayoutAddress } from "../../layout/index.js";
import { SlugSchema } from "../../kernel/index.js";
import { COHORT_SEGMENT_CAP } from "../../active/cohort-path.js";
import { readLifecycleMetaFields } from "../lifecycle-write.js";
import { claimNamesOwner } from "../checkout-layout.js";
import { workItemLayoutPlacement } from "../lifecycle-storage.js";
import { markStoreRefusal } from "./refusal-mark.js";
import type { Store } from "../contract.js";
import { sameOwner, type RecordReference } from "../identity.js";
import { WorkUnitReadPlacementSchema } from "../placement.js";
import type { StoreRecord } from "../read.js";
import type { RefusedMark } from "./index-schema.js";
import type { ProjectionAdmission } from "../projection-admission.js";
import { readArchivedOwners } from "./archived-owners.js";

/** Physical coordinates remain separate from the exact record that authorizes writes. */
export type WorkItemContainer = Extract<ArcLayoutAddress, { kind: "work-unit-container" }>;
/** Evidence for one unindexed path, without a store-wide listing. */
export interface BacklogOwnershipInput {
  readonly checkout: string;
  readonly identity: string;
  readonly path: string;
  readonly store: Pick<Store, "read" | "lookup" | "list">;
  readonly index: { readonly entries: Readonly<Record<string,
    { readonly kind: "record"; readonly reference: RecordReference }
    | { readonly kind: "ownerless"; readonly minted?: { readonly reference: RecordReference } }>> };
  readonly local?: ProjectionAdmission["local"];
}
/** Exactly one established container, or a refusal preserving the unadopted file. */
export type BacklogOwnership = { readonly kind: "owned"; readonly container: WorkItemContainer; readonly record: StoreRecord }
  | { readonly kind: "prospective"; readonly container: WorkItemContainer; readonly metaPath: string;
      readonly params: Extract<ProspectiveStub, { kind: "stub" }>["params"] }
  | { readonly kind: "refused"; readonly mark: RefusedMark; readonly readFailure?: true };

type OwnedContainer = Exclude<BacklogOwnership, { kind: "refused" }>;
type StoredOwner = Extract<BacklogOwnership, { kind: "owned" }>;
type StoredProbe = Extract<BacklogOwnership, { kind: "owned" | "refused" }> | { kind: "absent" };
type CandidateProbe = { kind: "owners"; owners: readonly OwnedContainer[] } | { kind: "invalid"; mark: RefusedMark } | Extract<BacklogOwnership, { kind: "refused" }>;
type IndexedProbe = { kind: "indexed"; owners: readonly StoredOwner[] } | Extract<BacklogOwnership, { kind: "refused" }>;
type ProspectiveProbe = Exclude<BacklogOwnership, { kind: "owned" }> | { kind: "absent" } | { kind: "invalid"; mark: RefusedMark };

/** Acquire all qualifying evidence before choosing the container for one unindexed file. */
export async function resolveBacklogOwnership(input: BacklogOwnershipInput): Promise<BacklogOwnership> {
  const owners: OwnedContainer[] = [], invalid: RefusedMark[] = [];
  const containers = projectionCandidateContainers(input.path);
  for (const container of containers) {
    const candidate = await readCandidateOwners(input, container);
    if (candidate.kind === "refused") return candidate;
    if (candidate.kind === "invalid") invalid.push(candidate.mark);
    if (candidate.kind === "owners") owners.push(...candidate.owners);
  }
  return selectContainer(input, owners, invalid, containers);
}

async function readCandidateOwners(input: BacklogOwnershipInput, container: WorkItemContainer): Promise<CandidateProbe> {
  const existing = await readEstablishedOwners(input, container);
  if (existing.kind === "refused" || existing.owners.length > 0) return existing;
  const proposed = await readProspectiveOwner(input, container);
  if (proposed.kind === "prospective") return { kind: "owners", owners: [proposed] };
  return proposed.kind === "absent" ? { kind: "owners", owners: [] } : proposed;
}

/** Establish an existing work item's physical container without treating it as a proposed stub. */
export async function resolveEstablishedContainer(input: BacklogOwnershipInput, container: WorkItemContainer): Promise<StoredProbe> {
  const existing = await readEstablishedOwners(input, container);
  if (existing.kind === "refused") return existing;
  if (existing.owners.length === 0) return { kind: "absent" };
  return selectContainer(input, existing.owners, [], [container]);
}

async function readEstablishedOwners(input: BacklogOwnershipInput, container: WorkItemContainer): Promise<
  { kind: "owners"; owners: StoredOwner[] } | Extract<BacklogOwnership, { kind: "refused" }>
> {
  const indexed = await readIndexedOwners(input, container);
  if (indexed.kind === "refused") return indexed;
  const owners: StoredOwner[] = [];
  for (const owner of indexed.owners) addStoredOwner(owners, owner);
  const stored = container.placement.kind === "completed"
    ? await readArchivedContainerOwners(input, container) : await readStoredOwners(input, container);
  if (stored.kind === "refused") return stored;
  for (const owner of stored.owners) addStoredOwner(owners, owner);
  return { kind: "owners", owners };
}

function selectContainer<T extends OwnedContainer>(
  { path, checkout }: Pick<BacklogOwnershipInput, "path" | "checkout">, owners: readonly T[], invalid: readonly RefusedMark[],
  containers: readonly WorkItemContainer[],
): T | Extract<BacklogOwnership, { kind: "refused" }> {
  const only = owners[0];
  if (owners.length === 1 && only !== undefined) return only;
  if (owners.length > 1) return { kind: "refused", mark: {
    reason: `Conflicting work-item containers for ${path}: ${owners.map(describeOwner).join(", ")}.`,
    remedy: { text: "Repair the named container evidence or move the file into one unambiguous work-item folder, then retry." },
  } };
  if (invalid[0] !== undefined) return { kind: "refused", mark: invalid[0] };
  return { kind: "refused", mark: { reason: `No work-item container is established for ${path}.`,
    remedy: { text: `Establish one work-item folder, then run arc save from ${checkout}. ${containers.map(stubCreationRemedy).filter(Boolean).join(" Or ")}` } } };
}

function addStoredOwner(owners: StoredOwner[], incoming: StoredOwner): void {
  if (!owners.some(owner => resolveArcPath(owner.container) === resolveArcPath(incoming.container)
    && sameOwner(owner.record.reference.owner, incoming.record.reference.owner))) owners.push(incoming);
}

function describeOwner(owner: OwnedContainer): string {
  const path = resolveArcPath(owner.container);
  if (owner.kind === "prospective") return `${path} (proposed ${owner.params.name})`;
  const subject = owner.record.reference.owner;
  return `${path} (${subject.name}${subject.type === "person" || subject.uid === undefined ? "" : ` @${subject.uid}`})`;
}

async function readIndexedOwners(input: BacklogOwnershipInput, container: WorkItemContainer): Promise<IndexedProbe> {
  loadProjectionPathGroup(input.index.entries, resolveArcPath(container));
  const owners: StoredOwner[] = [];
  for (const [path, entry] of Object.entries(input.index.entries)) {
    const reference = entry.kind === "record" ? entry.reference : entry.minted?.reference;
    if (reference?.kind !== "work-item/meta") continue;
    const address = identifyArcFileAddress(path, { workItem: container });
    if (address?.kind !== "work-unit-artifact" || address.artifact !== "meta") continue;
    const read = await input.store.read({ reference });
    if (read.status === "refused") return { kind: "refused", mark: markStoreRefusal(read.refusal),
      ...(read.refusal.code === "not-found" ? {} : { readFailure: true as const }) };
    if (read.result.reference.kind !== "work-item/meta") return { kind: "refused", mark: {
      reason: `Indexed metadata ${path} now names ${read.result.reference.kind}; its design-unit folder cannot be established.`,
      remedy: { text: "Reproject the design unit's current role, or move the new file into an established design-unit folder, then retry." },
    } };
    owners.push({ kind: "owned", container, record: read.result });
  }
  return { kind: "indexed", owners };
}

async function readStoredOwners(input: BacklogOwnershipInput, container: WorkItemContainer): Promise<IndexedProbe> {
  const found = await input.store.lookup({ kind: "slug", slug: container.slug });
  if (found.status === "refused") return found.refusal.code === "not-found" ? { kind: "indexed", owners: [] }
    : { kind: "refused", mark: markStoreRefusal(found.refusal) };
  if (found.result.reference.kind !== "work-item/meta") return { kind: "indexed", owners: [] };
  const read = await input.store.read({ reference: found.result.reference });
  if (read.status === "refused") return { kind: "refused", mark: markStoreRefusal(read.refusal) };
  const checked = await matchStoredContainer(input, container, read.result);
  return checked.kind === "refused" ? checked : { kind: "indexed", owners: checked.kind === "owned" ? [checked] : [] };
}

async function readArchivedContainerOwners(input: BacklogOwnershipInput, container: WorkItemContainer): Promise<IndexedProbe> {
  const listed = await readArchivedOwners(input.store, "work-item/meta");
  if (listed.kind === "refused") return listed;
  const owners: StoredOwner[] = [];
  for (const record of listed.records) {
    if (record.reference.owner.name !== container.slug) continue;
    const checked = await matchStoredContainer(input, container, record);
    if (checked.kind === "refused") return checked;
    if (checked.kind === "owned") addStoredOwner(owners, checked);
  }
  return { kind: "indexed", owners };
}

async function matchStoredContainer(input: BacklogOwnershipInput, container: WorkItemContainer, record: StoreRecord): Promise<StoredProbe> {
  if (record.reference.kind !== "work-item/meta" || record.placement === undefined
    || record.placement.kind !== container.placement.kind) return { kind: "absent" };
  const fields = readLifecycleMetaFields(record);
  if (fields.status === "refused") return { kind: "refused", mark: markStoreRefusal(fields.refusal) };
  try {
    const placement = input.local === undefined
      ? await workItemLayoutPlacement(input.checkout, record.reference.owner,
        WorkUnitReadPlacementSchema.parse(record.placement), fields.result.cohort)
      : frozenContainerPlacement(input.local, record, fields.result.cohort);
    const canonical: WorkItemContainer = { kind: "work-unit-container", slug: record.reference.owner.name, placement };
    return resolveArcPath(canonical) === resolveArcPath(container) ? { kind: "owned", container, record } : { kind: "absent" };
  } catch (error) {
    return { kind: "refused", mark: { reason: `Cannot establish the stored container for ${record.reference.owner.name}: ${error instanceof Error ? error.message : String(error)}`,
      remedy: { text: `Repair the stored primary's placement and Cohort, then run arc save from ${input.checkout}.` } } };
  }
}

async function readProspectiveOwner(input: BacklogOwnershipInput, container: WorkItemContainer): Promise<ProspectiveProbe> {
  const metaPath = resolveArcPath({ kind: "work-unit-artifact", slug: container.slug, placement: container.placement, artifact: "meta" });
  if (input.local !== undefined) {
    const captured = input.local.prospectiveMetadata.find(each => each.path === metaPath);
    if (captured === undefined) return { kind: "refused", mark: {
      reason: `No local metadata input was captured for ${metaPath}.`,
      remedy: { text: "Capture every candidate metadata file and prepare the edit again." } } };
    if (captured.content === null) return { kind: "absent" };
    const inspected = inspectProspectiveStub(container, captured.content, input.identity);
    return inspected.kind === "refused" ? { kind: "invalid", mark: inspected.mark }
      : { kind: "prospective", container, metaPath, params: inspected.params };
  }
  try {
    const gate = await gateRead({ path: join(input.checkout, metaPath), markdown: false });
    if (gate.kind === "absent" || gate.kind === "no-edit") return { kind: "absent" };
    if (gate.kind === "pending") return { kind: "refused", mark: { reason: `Prospective metadata ${metaPath} is ${gate.reason}.`,
      remedy: { text: `Let ${metaPath} in ${input.checkout} finish saving, then run arc save from ${input.checkout}.` } } };
    const content = parseStampedFile(await readFile(join(input.checkout, metaPath), "utf8")).content;
    const inspected = inspectProspectiveStub(container, content, input.identity);
    return inspected.kind === "refused" ? { kind: "invalid", mark: inspected.mark }
      : { kind: "prospective", container, metaPath, params: inspected.params };
  } catch (error) {
    return { kind: "refused", readFailure: true, mark: { reason: `Cannot read prospective metadata ${metaPath}: ${error instanceof Error ? error.message : String(error)}`,
      remedy: { text: `Restore readable metadata at ${metaPath} in ${input.checkout}, then run arc save from ${input.checkout}.` } } };
  }
}

/** Enumerate every physical work-item container that can own an unindexed backlog path. */
export function projectionCandidateContainers(path: string): WorkItemContainer[] {
  const parts = path.split("/");
  if (parts[0] !== ".arc" || parts[1] !== "backlog") return [];
  const candidates: WorkItemContainer[] = [];
  for (let end = 4; end <= Math.min(parts.length - 1, 4 + COHORT_SEGMENT_CAP); end += 1) {
    const parsed = ArcLayoutAddressSchema.safeParse({ kind: "work-unit-container", slug: parts[end - 1],
      placement: { kind: "backlog", commitment: parts[2], cohort: parts.slice(3, end - 1) } });
    if (parsed.success && parsed.data.kind === "work-unit-container" && path.startsWith(`${resolveArcPath(parsed.data)}/`)) {
      candidates.push(parsed.data);
    }
  }
  return candidates;
}


function frozenContainerPlacement(local: ProjectionAdmission["local"], record: StoreRecord,
  cohort: string | null): WorkItemContainer["placement"] {
  const placement = WorkUnitReadPlacementSchema.parse(record.placement);
  if (placement.kind === "backlog") return { ...placement, cohort: (cohort ?? "").split("/").filter(Boolean).map(part => SlugSchema.parse(part)) };
  if (placement.kind === "completed") return placement;
  // an Errand, or another design unit with the same slug, can hold the claim, so the captured marker has to name this unit
  const subject = local.marker?.kind === "current" && local.marker.subject.kind === "work-unit" ? local.marker.subject : undefined;
  const location = local.claim !== null && subject !== undefined && claimNamesOwner({ claim: local.claim, claimUid: subject.uid }, record.reference.owner)
    ? { kind: "own" as const, claim: local.claim, layoutActive: local.layoutActive } : { kind: "another" as const, item: "design-unit" as const };
  return { kind: "active", scope: { kind: "project", location } };
}

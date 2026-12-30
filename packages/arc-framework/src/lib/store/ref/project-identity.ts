/** The backend-owned project identity value and its single logical owner. */

import { z } from "zod";
import { RecordReferenceSchema, OwnerIdentitySchema, StoredUidSchema, type RecordReference, type OwnerIdentity } from "../identity.js";
import { KIND_SHAPES, familyOf, type KindId } from "../catalog.js";
import type { ListInput, ListingDiagnostic } from "../read.js";
import type { Mutation } from "../write.js";
import type { RefBackendContext } from "./context.js";
import { readBatchObjects, type BatchObject, type RefTreeEntry } from "./batch-read.js";
import { parseRefTreeObject } from "./tree-content.js";
import { refObjectFault } from "./object-fault.js";
import { historicalMetadataFailure } from "./metadata.js";
import type { StoreRefusal, StoreResult } from "../refusal.js";
import { parseContentCheck } from "./content-check.js";

const ProjectIdentitySchema = z.strictObject({ projectId: StoredUidSchema });

/** Parse the exact backend-owned identity shape without normalizing its UUID spelling. */
export function parseProjectIdentity(content: string, blob?: BatchObject): { projectId: string } | null {
  return parseContentCheck(blob, "project-identity", blob?.readMemo?.projectIdentities, () => decodeIdentity(content));
}

function decodeIdentity(content: string): { projectId: string } | null {
  try {
    const result = ProjectIdentitySchema.safeParse(JSON.parse(content));
    return result.success ? result.data : null;
  } catch { return null; }
}

/** Enforce the project identity's shape independently of replaceable kind parsers. */
export function checkProjectIdentity(reference: RecordReference, content: string, blob?: BatchObject): StoreRefusal | undefined {
  if (reference.kind !== "project-registry/identity" || parseProjectIdentity(content, blob)) return undefined;
  return projectIdentityFailure(reference);
}

/** Include identity and its containing tree in an operation's existing object batch. */
export function projectIdentityQueries(tips: ReadonlyMap<string, string>): string[] {
  const tip = tips.get("refs/arc/project/registry");
  return tip ? [`${tip}^{tree}`, `${tip}:identity.json`] : [];
}

/** The registry as captured: no entries without a tip, and null entries when the tip's tree is unavailable. */
export interface CapturedRegistry { entries: readonly RefTreeEntry[] | null; identity?: BatchObject | null }

/** Select the registry's tree and identity blob from an operation's existing object batch. */
export function capturedRegistry(tips: ReadonlyMap<string, string>, objects: ReadonlyMap<string, BatchObject | null>): CapturedRegistry {
  const tip = tips.get("refs/arc/project/registry");
  return tip ? { entries: parseRefTreeObject(objects.get(`${tip}^{tree}`)), identity: objects.get(`${tip}:identity.json`) } : { entries: [] };
}

/** Refuse ownership resolved over a registry whose captured tree is unavailable. */
export function registryTreeUnavailable(): StoreRefusal {
  return refObjectFault("refs/arc/project/registry", "missing", {
    condition: "The registry's captured tree is unavailable.", remedy: { text: "Restore or fetch the registry objects, then retry." },
  }).refusal;
}

/** Resolve the one project from already acquired objects, distinguishing absent and unavailable identity. */
export function projectOwnerFromObjects(tips: ReadonlyMap<string, string>, objects: ReadonlyMap<string, BatchObject | null>, saved = false): StoreResult<OwnerIdentity> {
  const registry = capturedRegistry(tips, objects);
  return registry.entries ? projectOwnerFromEntries(registry.entries, objects, registry.identity, saved)
    : { status: "refused", refusal: registryTreeUnavailable() };
}

/** Resolve project ownership inside a complete captured or prepared tree view. */
export function projectOwnerFromEntries(entries: readonly RefTreeEntry[], objects: ReadonlyMap<string, BatchObject | null>,
  captured?: BatchObject | null, saved = false): StoreResult<OwnerIdentity> {
  const entry = entries.find(({ path }) => path === "identity.json");
  if (!entry) return { status: "ok", result: projectOwner() };
  const object = captured ?? objects.get(entry.oid);
  const reference = RecordReferenceSchema.parse({ owner: projectOwner(), kind: "project-registry/identity" });
  if (!object) return { status: "refused", refusal: refObjectFault("refs/arc/project/registry", "missing", {
    condition: `The project identity blob ${entry.oid} is unavailable locally.`,
  }).refusal };
  const identity = object.type === "blob" ? parseProjectIdentity(new TextDecoder().decode(object.bytes), object) : null;
  if (!identity) return { status: "refused", refusal: { ...projectIdentityFailure(reference),
    remedy: saved ? historicalMetadataFailure("refs/arc/project/registry").remedy
      : { text: "Repair identity.json forward on refs/arc/project/registry with exactly projectId and a lowercase UUID, then retry." } } };
  return { status: "ok", result: projectOwner(identity.projectId) };
}

/** Canonicalize matching project handles and refuse callers naming another project. */
export function admitProjectReference(reference: RecordReference, owner: OwnerIdentity): StoreResult<RecordReference> {
  const requested = reference.owner;
  if (requested.type !== "project") return { status: "ok", result: reference };
  const actual = RecordReferenceSchema.parse({ ...reference, owner });
  if (requested.name !== owner.name || requested.uid !== undefined && (owner.type === "person" || requested.uid !== owner.uid)) {
    return { status: "refused", refusal: { code: "identity-mismatch", class: "recoverable", expected: reference, actual,
      condition: "The reference names another project.", remedy: { text: "Use the store's project owner named project and its current project ID, then retry." } } };
  }
  return { status: "ok", result: actual };
}

/** Resolve project mutations against one captured registry and any same-batch identity change. */
export async function bindProjectMutations(context: RefBackendContext, writes: readonly Mutation[],
  tips: ReadonlyMap<string, string>): Promise<StoreResult<Mutation[]>> {
  if (!writes.some((write) => [write.reference, ...write.resolves ?? []].some(({ owner }) => owner.type === "project"))) return { status: "ok", result: [...writes] };
  const captured = projectOwnerFromObjects(tips, await readBatchObjects(context, projectIdentityQueries(tips)));
  if (captured.status === "refused") return captured;
  const final = finalProjectOwner(writes, captured.result);
  const admitted = captured.result.type !== "person" && captured.result.uid ? captured.result : final;
  const result: Mutation[] = [];
  for (const write of writes) {
    const reference = bindProjectReference(write.reference, admitted, final);
    if (reference.status === "refused") return reference;
    const resolves: RecordReference[] = [];
    for (const item of write.resolves ?? []) {
      const found = bindProjectReference(item, admitted, final);
      if (found.status === "refused") return found;
      resolves.push(found.result);
    }
    result.push({ ...write, reference: reference.result, ...(write.resolves === undefined ? {} : { resolves }) });
  }
  return { status: "ok", result };
}

function bindProjectReference(reference: RecordReference, before: OwnerIdentity, after: OwnerIdentity): StoreResult<RecordReference> {
  const admitted = admitProjectReference(reference, before);
  return admitted.status === "refused" || reference.owner.type !== "project" ? admitted
    : { status: "ok", result: RecordReferenceSchema.parse({ ...reference, owner: after }) };
}

function projectOwner(uid?: string): OwnerIdentity {
  return OwnerIdentitySchema.parse({ type: "project", name: "project", ...(uid ? { uid } : {}) });
}

function projectIdentityFailure(reference: RecordReference): StoreRefusal {
  return { code: "record-malformed", class: "recoverable", reference, rule: "store.project-identity",
    condition: "The project identity must contain exactly projectId with a lowercase UUID value.",
    remedy: { text: "Write exactly {\"projectId\": <lowercase UUID>} and retry." } };
}

function finalProjectOwner(writes: readonly Mutation[], before: OwnerIdentity): OwnerIdentity {
  const identity = writes.find((write) => write.reference.kind === "project-registry/identity");
  if (identity?.action === "remove") return projectOwner();
  if (identity?.action === "put" && before.type !== "person" && !before.uid) return projectOwner(parseProjectIdentity(identity.content)?.projectId);
  return before;
}

/** Bind a project owner filter through the same identity admission as direct references. */
export function projectListInput(input: ListInput, owner: OwnerIdentity): StoreResult<ListInput> {
  if (input.owner?.type !== "project") return { status: "ok", result: input };
  // a refusal names a record of the family listed; the registry stands in for a family with no singleton of the project's
  const kind = (Object.keys(KIND_SHAPES) as KindId[]).find(id => familyOf(id) === input.family && KIND_SHAPES[id].owner === "project"
    && KIND_SHAPES[id].key === null) ?? "project-registry/identity";
  const reference = RecordReferenceSchema.parse({ owner: input.owner, kind });
  const admitted = admitProjectReference(reference, owner);
  return admitted.status === "refused" ? admitted : { status: "ok", result: { ...input, owner: admitted.result.owner } };
}

/** Keep listing records observable while marking unresolved project ownership as incomplete evidence. */
export function projectListingBinding(registry: CapturedRegistry, objects: ReadonlyMap<string, BatchObject | null>, saved = false): { owner: OwnerIdentity; diagnostic?: ListingDiagnostic } {
  // Only an unavailable registry tree faults the registry; any other identity fault is the identity entry's own.
  if (!registry.entries) return { owner: projectOwner(), diagnostic: listingFault(registryTreeUnavailable(), "refs/arc/project/registry") };
  const result = projectOwnerFromEntries(registry.entries, objects, registry.identity, saved);
  return result.status === "ok" ? { owner: result.result } : { owner: projectOwner(), diagnostic: listingFault(result.refusal, "identity.json") };
}

function listingFault(refusal: StoreRefusal, key: string): ListingDiagnostic {
  return { kind: refusal.code === "record-malformed" ? "malformed" : "unreadable", key, condition: refusal.condition, remedy: refusal.remedy };
}

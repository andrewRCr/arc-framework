/** Bind typed name-only references through the shared captured lookup tiers. */
import { clashRepair, type ClashTie } from "../clash-repair.js";
import { RecordReferenceSchema, OwnerIdentitySchema, type RecordReference } from "../identity.js";
import type { ListInput } from "../read.js";
import type { StoreResult, StoreRefusal } from "../refusal.js";
import type { RefBackendContext } from "./context.js";
import { type RefLookupTree } from "./lookup.js";
import { preferredNameTrees, lookupPrimary } from "./lookup-primary.js";
import { readCapturedLookupTrees, type RefLookupCapture } from "./lookup-trees.js";
import { isArchiveRef } from "./archive-read.js";
import { resolveLineageReadReference, lineageOwnerCandidates } from "./lineage-resolution.js";
import { matchesFamilyRef, rootFamily, refOwner } from "./codec.js";
import { checkRefKey } from "./path-admission.js";
import { captureLiveRefOwner } from "./live-owners.js";
import { canonicalPrimaryKind } from "./metadata.js";

/** A concrete owner needs no scan; names bind only within their declared owner namespace. */
export function resolveCapturedReference(context: Pick<RefBackendContext, "registry">, reference: RecordReference,
  trees: ReadonlyMap<string, RefLookupTree>, unreadable: ReadonlyMap<string, StoreRefusal> = new Map(), requirePrimary = false): StoreResult<RecordReference> {
  const owner = reference.owner;
  if (owner.type === "person" || owner.type === "project" || owner.uid) return { status: "ok", result: reference };
  if (reference.kind === "lineage/transition") return resolveCapturedLineage(context, reference, trees, unreadable);
  const family = owner.type === "cohort" ? "cohort" : "work-item";
  const own = new Map([...trees].filter(([ref, tree]) => matchesFamilyRef(tree.liveRef ?? ref, family)));
  const preferred = preferredNameTrees(context, own, owner.name, requirePrimary);
  const skipped = [...unreadable].find(([ref]) => matchesFamilyRef(ref, family) || isArchiveRef(ref))?.[1];
  if (skipped && !preferred.some(([, tree]) => !tree.liveRef && tree.metadata.slug === owner.name)) return { status: "refused", refusal: skipped };
  const candidates = preferred.map(([ref, tree]) => RecordReferenceSchema.parse({ ...reference,
    owner: refOwner(tree.liveRef ?? ref, family, tree.metadata), kind: canonicalPrimaryKind(reference.kind, tree.metadata) }));
  if (candidates.length > 1) return { status: "refused", refusal: nameBindingRefusal(context, preferred, candidates, owner.name) };
  const resolved = candidates[0];
  if (!resolved) return { status: "refused", refusal: checkRefKey(reference, context.registry) ?? {
    code: "not-found", class: "recoverable", reference, condition: "No captured owner holds this name.",
    remedy: { text: "Pull state or name the owner by UID, then retry." } } };
  const invalid = checkRefKey(resolved, context.registry);
  return invalid ? { status: "refused", refusal: invalid } : { status: "ok", result: resolved };
}

function nameBindingRefusal(context: Pick<RefBackendContext, "registry">, preferred: readonly [string, RefLookupTree][],
  candidates: readonly RecordReference[], name: string): StoreRefusal {
  const first = preferred[0]?.[1];
  if (first === undefined) throw new Error("A name ambiguity requires ranked holders.");
  const tie: ClashTie = { liveness: first.liveRef ? "completed" : "live",
    name: first.metadata.slug === name ? "current" : "former" };
  const holders = preferred.flatMap(([ref, tree]) => {
    const primary = lookupPrimary(context, ref, tree);
    return primary === null ? [] : [primary];
  });
  const remedy = holders.length === preferred.length ? clashRepair(holders, tie) : {
    text: "No direct lifecycle repair is available without primary records. Name the intended record owner by UID, then retry.",
    argv: ["arc", "status", "--json"],
  };
  return { code: "ambiguous-match", class: "recoverable", candidates: [...candidates], tie,
    condition: "More than one captured owner holds this name.", remedy };
}

/** Read lookup evidence solely from the operation's already captured namespace. */
export async function resolveRefName(context: RefBackendContext, reference: RecordReference,
  tips: ReadonlyMap<string, string>, requirePrimary = false, saved = false): Promise<StoreResult<RecordReference>> {
  const owner = reference.owner;
  if (owner.type === "person" || owner.type === "project" || owner.uid) return { status: "ok", result: reference };
  if (reference.kind.startsWith("lineage/")) return resolveLineageReadReference(context, reference, tips);
  const trees = await readCapturedLookupTrees(context, nameLookupTips(context, tips, owner.type, saved), null, false, saved);
  return trees.status === "refused" ? trees : resolveCapturedReference(context, reference, trees.result.trees, trees.result.unreadable, requirePrimary);
}

/** Resolve a public point read with the archive entries that established the selected owner. */
export async function resolveRefReadName(context: RefBackendContext, reference: RecordReference,
  tips: ReadonlyMap<string, string>): Promise<StoreResult<{ reference: RecordReference; lookup?: RefLookupCapture }>> {
  const owner = reference.owner;
  if (owner.type === "person" || owner.type === "project" || owner.uid) return { status: "ok", result: { reference } };
  if (reference.kind.startsWith("lineage/")) {
    const result = await resolveLineageReadReference(context, reference, tips);
    return result.status === "refused" ? result : { status: "ok", result: { reference: result.result } };
  }
  const lookup = await readCapturedLookupTrees(context, nameLookupTips(context, tips, owner.type, false), null, true);
  if (lookup.status === "refused") return lookup;
  const result = resolveCapturedReference(context, reference, lookup.result.trees, lookup.result.unreadable);
  return result.status === "refused" ? result : { status: "ok", result: { reference: result.result, lookup: lookup.result } };
}

function nameLookupTips(context: RefBackendContext, tips: ReadonlyMap<string, string>,
  family: "work-item" | "cohort", saved: boolean): ReadonlyMap<string, string> {
  if (context.readSession && !saved) return tips;
  return new Map([...tips].filter(([ref]) => matchesFamilyRef(ref, family) || isArchiveRef(ref)));
}

/** Name-only owner filters bind before listing, while unknown names keep an empty selection. */
export async function resolveRefListInput(context: RefBackendContext, input: ListInput,
  tips: ReadonlyMap<string, string>): Promise<StoreResult<ListInput>> {
  const reference = listOwnerReference(input);
  if (!reference) return { status: "ok", result: input };
  return bindListInput(input, await resolveRefName(context, reference, tips));
}

/** Apply the same owner tiers to already captured record and write-check listings. */
export function resolveCapturedListInput(context: Pick<RefBackendContext, "registry">, input: ListInput,
  trees: ReadonlyMap<string, RefLookupTree>, unreadable: ReadonlyMap<string, StoreRefusal> = new Map()): StoreResult<ListInput> {
  const reference = listOwnerReference(input);
  return reference ? bindListInput(input, resolveCapturedReference(context, reference, trees, unreadable)) : { status: "ok", result: input };
}

/** Return the typed owner reference whose name a listing must bind. */
export function listOwnerReference(input: ListInput): RecordReference | null {
  const owner = input.owner;
  if (!owner || owner.type === "person" || owner.type === "project" || owner.uid) return null;
  if (input.family === "lineage" && owner.type === "work-item") return RecordReferenceSchema.parse({ owner, kind: "lineage/transition" });
  if (rootFamily(input.family) !== owner.type) return null;
  return RecordReferenceSchema.parse({ owner, kind: owner.type === "work-item" ? "work-item/meta" : "cohort/document" });
}

function bindListInput(input: ListInput, resolved: StoreResult<RecordReference>): StoreResult<ListInput> {
  if (resolved.status === "ok") return { status: "ok", result: { ...input, owner: resolved.result.owner } };
  return resolved.refusal.code === "not-found" ? { status: "ok", result: input } : resolved;
}

function resolveCapturedLineage(context: Pick<RefBackendContext, "registry">, reference: RecordReference, trees: ReadonlyMap<string, RefLookupTree>, unreadable: ReadonlyMap<string, StoreRefusal>): StoreResult<RecordReference> {
  const live = [...trees].flatMap(([ref, tree]) => matchesFamilyRef(ref, "work-item") ? [captureLiveRefOwner(context, ref, "work-item", tree.entries, tree.metadata)] : []);
  const lineage = Object.entries(trees.get("refs/arc/project/registry")?.metadata.lineage ?? {})
    .map(([uid, name]) => OwnerIdentitySchema.parse({ type: "work-item", uid, name }));
  const skipped = [...unreadable].find(([ref]) => ref.startsWith("refs/arc/work/"))?.[1];
  if (skipped && !live.some(({ owner }) => owner.name === reference.owner.name)) return { status: "refused", refusal: skipped };
  const registry = unreadable.get("refs/arc/project/registry");
  if (registry) return { status: "refused", refusal: registry };
  const candidates = lineageOwnerCandidates(reference, live, lineage);
  if (candidates.length > 1) return { status: "refused", refusal: { code: "ambiguous-match", class: "recoverable",
    candidates: candidates.map((owner) => RecordReferenceSchema.parse({ ...reference, owner })),
    condition: "More than one captured lineage origin holds this name.", remedy: { text: "Name the intended origin by UID, then retry." } } };
  const owner = candidates[0];
  return owner ? { status: "ok", result: RecordReferenceSchema.parse({ ...reference, owner }) } : { status: "refused", refusal: {
    code: "not-found", class: "recoverable", reference, condition: "No captured live or lineage owner holds this name.",
    remedy: { text: "Pull state or name the origin by UID, then retry." } } };
}

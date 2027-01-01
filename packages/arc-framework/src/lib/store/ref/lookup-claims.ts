/** Resolve marker claims using their primary or identity-scoped machine record. */
import type { CheckoutClaim, LookupInput, LookupResult } from "../lookup.js";
import type { StoreRefusal } from "../refusal.js";
import { RecordReferenceSchema, type RecordReference } from "../identity.js";
import { expandStoredPath } from "../stored-path.js";
import type { RefBackendContext } from "./context.js";
import type { RefTreeEntry } from "./batch-read.js";
import type { RefLookupTree } from "./lookup.js";
import { lookupPrimary } from "./lookup-primary.js";
import { decodeReference } from "./codec.js";
import { readRefContent } from "./content-read.js";
import { parseContentCheck } from "./content-check.js";
import { refObjectFault } from "./object-fault.js";

/** Match claims against the exact parsed token; partial Errands have no record. */
export function claimLookupCandidates(context: Pick<RefBackendContext, "registry">, claim: CheckoutClaim,
  trees: ReadonlyMap<string, RefLookupTree>): LookupResult[] {
  if (claim.kind === "partial-errand") return [];
  const matches: LookupResult[] = [];
  for (const [ref, tree] of trees) {
    if (claim.kind === "groom" || claim.kind === "housekeep") {
      matches.push(...personalClaimCandidates(context, claim, ref, tree));
      continue;
    }
    const reference = lookupPrimary(context, ref, tree);
    if (!reference) continue;
    const matched = claim.kind === "work-unit" ? workUnitClaimMatches(reference, claim)
      : reference.owner.name === claim.slug && reference.kind === "work-item/record" && storedClaimId(context, tree, reference) === claim.claimId;
    if (matched) matches.push({ reference });
  }
  return matches;
}

function workUnitClaimMatches(reference: RecordReference, claim: Extract<CheckoutClaim, { kind: "work-unit" }>): boolean {
  return reference.kind === "work-item/meta" && reference.owner.type === "work-item"
    && claim.uid !== undefined && reference.owner.uid === claim.uid;
}

function personalClaimCandidates(context: Pick<RefBackendContext, "registry">, claim: Extract<CheckoutClaim, { kind: "groom" | "housekeep" }>,
  ref: string, tree: RefLookupTree): LookupResult[] {
  if (!/^refs\/arc\/user\/[^/]+\/claims$/u.test(ref)) return [];
  const owner = { type: "person" as const, name: ref.split("/")[3] };
  return tree.entries.flatMap(({ path, oid }) => {
    const reference = decodeReference(context, RecordReferenceSchema.parse({ kind: `claims/${claim.kind}`, owner, key: claim.slug }).owner,
      "claims", path, tree.metadata, tree.objects?.get(oid));
    return reference && "owner" in reference && reference.kind === `claims/${claim.kind}` && reference.key === claim.slug
      && storedClaimId(context, tree, reference) === claim.claimId ? [{ reference }] : [];
  });
}

function storedClaimId(context: Pick<RefBackendContext, "registry">, tree: RefLookupTree, reference: RecordReference): unknown {
  const path = expandStoredPath(reference, { registry: context.registry }).path;
  const entry = tree.entries.find((entry) => entry.path === path), object = entry ? tree.objects?.get(entry.oid) : null;
  if (object?.type !== "blob") return undefined;
  const decoded = readRefContent(context.registry[reference.kind], object.bytes, object);
  if (!("content" in decoded)) return undefined;
  return decoded.fields == null
    ? parseContentCheck(object, "claim-id", object.readMemo?.claimIds, () => claimId(JSON.parse(decoded.content) as unknown))
    : claimId(decoded.fields);
}

function claimId(fields: unknown): unknown {
  return typeof fields === "object" && fields !== null && "claimId" in fields ? fields.claimId : undefined;
}

/** Required claim bytes cannot establish absence while the captured blob is unavailable. */
export function claimPayloadRefusal(context: Pick<RefBackendContext, "registry">, claim: CheckoutClaim,
  trees: ReadonlyMap<string, RefLookupTree>): StoreRefusal | undefined {
  for (const [ref, tree] of trees) {
    const payload = claimPayload(context, claim, ref, tree);
    if (!payload || tree.objects?.get(payload.entry.oid)?.type === "blob") continue;
    const { reference, entry } = payload;
    return refObjectFault(ref, "missing", { reference,
      condition: `The captured claim payload ${entry.oid} is unavailable locally.`,
      remedy: { text: "Restore or fetch the missing claim payload, then repeat the lookup; its absence has not been established." },
    }).refusal;
  }
  return undefined;
}

/** the stored records whose content a claim is matched against, chosen by name so that no other record is loaded for it */
export function claimPayloadEntries(context: Pick<RefBackendContext, "registry">, claim: CheckoutClaim,
  trees: ReadonlyMap<string, RefLookupTree>): RefTreeEntry[] {
  return [...trees].flatMap(([ref, tree]) => claimPayload(context, claim, ref, tree)?.entry ?? []);
}

function claimPayload(context: Pick<RefBackendContext, "registry">, claim: CheckoutClaim, ref: string,
  tree: RefLookupTree): { reference: RecordReference; entry: RefTreeEntry } | undefined {
  const reference = claimPayloadReference(context, claim, ref, tree);
  if (!reference) return undefined;
  const { path } = expandStoredPath(reference, { registry: context.registry });
  const entry = tree.entries.find(entry => entry.path === path);
  return entry && { reference, entry };
}

function claimPayloadReference(context: Pick<RefBackendContext, "registry">, claim: CheckoutClaim,
  ref: string, tree: RefLookupTree): RecordReference | null {
  if (claim.kind === "errand") {
    const reference = lookupPrimary(context, ref, tree);
    return reference?.kind === "work-item/record" && reference.owner.name === claim.slug ? reference : null;
  }
  if ((claim.kind === "groom" || claim.kind === "housekeep") && /^refs\/arc\/user\/[^/]+\/claims$/u.test(ref)) {
    return RecordReferenceSchema.parse({ kind: `claims/${claim.kind}`, key: claim.slug, owner: { type: "person", name: ref.split("/")[3] } });
  }
  return null;
}

/** Identity-scoped claims require the caller's configured identity before scanning. */
export function claimIdentityRefusal(input: LookupInput, identity: string | null): StoreRefusal | null {
  return identity === null && input.kind === "claim" && ["groom", "housekeep"].includes(input.claim.kind) ? {
    code: "not-found", class: "recoverable", lookup: input, condition: "No arc.identity is configured for this identity-scoped claim.",
    remedy: { text: "Configure arc.identity to the claim owner's identity, then repeat the lookup." },
  } : null;
}

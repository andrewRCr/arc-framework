/** Bind a classified adoption target to the exact work item held by its checkout. */
import { ArcLayoutAddressSchema, identifyArcFileAddress, type ArcLayoutAddress } from "../../layout/index.js";
import { OwnerIdentitySchema, RecordReferenceSchema, type OwnerIdentity, type RecordReference } from "../identity.js";
import { classifyStoreAddress } from "../target-classification.js";
import type { ClassifiedStoreTarget } from "../target-classification.js";
import type { ProjectionSelectionContext } from "./selection-context.js";
import type { RefusedMark } from "./index-schema.js";
import { resolveEstablishedContainer, type BacklogOwnershipInput } from "./container-ownership.js";
import { readAdoptionClaim } from "./adoption-claim.js";
import { resolveCohortAdoption } from "./cohort-adoption.js";
import { resolveProjectInboxAdoption } from "./project-adoption.js";
import { resolveErrandAdoption } from "./errand-adoption.js";
import { legacyCompletedErrandMark } from "./errand-layout.js";
import { ungroupedInFlightMark } from "./ungrouped-in-flight.js";

/**
 * A classified file still needs generation authority before it can be created. A refusal marked `readFailure` rests on a
 * read that failed, not on anything the read found.
 */
export type AdoptionReference = { kind: "reference"; reference: RecordReference }
  | { kind: "refused"; mark: RefusedMark; readFailure?: true };

/** Resolve this checkout's own folder through its marker claim, preserving refusal diagnostics. */
export async function resolveLocatedAdoption(root: ProjectionSelectionContext, index: BacklogOwnershipInput["index"], path: string): Promise<AdoptionReference> {
  const legacy = ungroupedInFlightMark(path) ?? legacyCompletedErrandMark(path);
  if (legacy !== null) return { kind: "refused", mark: legacy };
  const address = identifyArcFileAddress(path, { active: { claim: root.claim, layoutActive: root.layoutActive } });
  if (address?.kind === "cohort-copy" || address?.kind === "cohort-document") return resolveCohortAdoption(root, path, address);
  const target = address === null ? null : classifyStoreAddress(address);
  if (target?.kind === "project-inbox/inbox") return resolveProjectInboxAdoption(root);
  if (target?.identity !== undefined) return bindReference(target, OwnerIdentitySchema.parse({ type: "person", name: target.identity }));
  if (target?.workItem === undefined) return misplaced(path);
  if (address === null || !("placement" in address)) return misplaced(path);
  const location = activeLocation(address.placement);
  if (location?.kind === "own") return resolveCurrentReference(root, target);
  if (address.kind === "errand-description") return resolveErrandAdoption(root, path, address);
  if (address.kind === "work-unit-inbound" && location?.item === "errand") return errandTakesNoList(path, address.slug);
  const container = ArcLayoutAddressSchema.parse({ kind: "work-unit-container", slug: target.workItem, placement: address.placement });
  if (container.kind !== "work-unit-container") return misplaced(path);
  const established = await resolveEstablishedContainer({ checkout: root.checkout, store: root.store,
    identity: root.identity, path, index, local: root.local }, container);
  if (established.kind === "refused") return established;
  return established.kind === "absent" ? misplaced(path) : bindReference(target, established.record.reference.owner);
}

async function resolveCurrentReference(root: ProjectionSelectionContext, target: { kind: RecordReference["kind"]; key?: string }): Promise<AdoptionReference> {
  const current = await readAdoptionClaim(root);
  return current.kind === "refused" ? current : bindReference(target, current.record.reference.owner);
}

function bindReference(target: Pick<ClassifiedStoreTarget, "kind" | "key">, owner: OwnerIdentity): AdoptionReference {
  return { kind: "reference", reference: RecordReferenceSchema.parse({ kind: target.kind, owner,
    ...(target.key === undefined ? {} : { key: target.key }) }) };
}

function activeLocation(placement: Extract<ArcLayoutAddress, { placement: unknown }>["placement"]) {
  return placement.kind === "active" && placement.scope.kind === "project" ? placement.scope.location : undefined;
}

// an Errand's entries belong in its description, which is the list the inbox commands read
function errandTakesNoList(path: string, slug: string): Extract<AdoptionReference, { kind: "refused" }> {
  return { kind: "refused", mark: { reason: `${path} was not saved: an Errand keeps its entries in its description.`,
    remedy: { text: `Add each entry with arc route --to ${slug}, giving the entry on standard input, then delete the file.` } } };
}

function misplaced(path: string): Extract<AdoptionReference, { kind: "refused" }> {
  return { kind: "refused", mark: { reason: `No record owns ${path}.`,
    remedy: { text: "Move the file into active/current/, a work item's folder, or your identity's scratch/ folder, then retry." } } };
}

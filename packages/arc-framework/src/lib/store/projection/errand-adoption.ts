/** bind an unindexed Errand description or inbound list to its exact role and lifecycle coordinates */
import { resolveArcPath, type ArcLayoutAddress } from "../../layout/index.js";
import { ErrandReadPlacementSchema } from "../placement.js";
import type { StoreRecord } from "../read.js";
import { sameOwner, type OwnerIdentity } from "../identity.js";
import type { AdoptionReference } from "./adoption-target.js";
import type { ProjectionSelectionContext } from "./selection-context.js";
import { readArchivedOwners } from "./archived-owners.js";
import type { BacklogOwnershipInput } from "./container-ownership.js";
import { completedErrandAddress } from "./errand-layout.js";
import { loadProjectionPathGroup } from "./index-memory.js";
import { markStoreRefusal } from "./refusal-mark.js";

type ErrandAddress = Extract<ArcLayoutAddress, { kind: "errand-description" | "work-unit-inbound" }>;

/** completed Errands select by quarter and slug; an active one's files retain their projected location */
export async function resolveErrandAdoption(root: ProjectionSelectionContext, index: BacklogOwnershipInput["index"], path: string,
  address: ErrandAddress): Promise<AdoptionReference> {
  if (address.placement.kind === "completed") {
    const listed = await readArchivedOwners(root.store, "work-item/record");
    if (listed.kind === "refused") return listed;
    const matching = listed.records.filter(record => matchesErrand(record, path, address));
    const only = matching.length === 1 ? matching[0] : undefined;
    return only === undefined ? missingErrand(path) : bindFile(only, address);
  }
  const found = await root.store.lookup({ kind: "slug", slug: address.slug });
  if (found.status === "refused") return found.refusal.code === "not-found" ? missingErrand(path)
    : { kind: "refused", mark: markStoreRefusal(found.refusal) };
  const read = await root.store.read({ reference: found.result.reference });
  if (read.status === "refused") return { kind: "refused", mark: markStoreRefusal(read.refusal) };
  if (!matchesErrand(read.result, path, address)) return missingErrand(path);
  const shown = shownErrand(index, address), current = read.result.reference.owner;
  return shown === null || sameOwner(shown, current) ? bindFile(read.result, address) : replacedErrand(path, shown, current);
}

/** the Errand whose description the checkout shows beside the file, which a later one can share a name with */
function shownErrand(index: BacklogOwnershipInput["index"], address: ErrandAddress): OwnerIdentity | null {
  const { slug, placement } = address;
  if (placement.kind !== "active") return null;
  const description = resolveArcPath({ kind: "errand-description", slug, placement });
  loadProjectionPathGroup(index.entries, description);
  const entry = index.entries[description];
  return entry?.kind === "record" ? entry.reference.owner : null;
}

function replacedErrand(path: string, shown: OwnerIdentity, current: OwnerIdentity): Extract<AdoptionReference, { kind: "refused" }> {
  const uid = (owner: OwnerIdentity) => owner.type === "person" ? owner.name : owner.uid ?? owner.name;
  return { kind: "refused", mark: { reason: `The Errand shown beside ${path} (${uid(shown)}) is no longer the one named ${current.name} (${uid(current)}).`,
    remedy: { text: `Move the file out of its folder and run arc save, which shows ${uid(current)} there. Put the file back only if it belongs to that Errand.` } } };
}

function matchesErrand(record: StoreRecord, path: string, address: ErrandAddress): boolean {
  if (record.reference.kind !== "work-item/record" || record.reference.owner.name !== address.slug) return false;
  const parsed = ErrandReadPlacementSchema.safeParse(record.placement);
  if (!parsed.success || parsed.data.kind !== address.placement.kind) return false;
  const canonical = parsed.data.kind === "completed" ? completedErrandAddress(record) : address;
  return canonical !== null && resolveArcPath(canonical) === path;
}

function bindFile(record: StoreRecord, address: ErrandAddress): AdoptionReference {
  const kind = address.kind === "work-unit-inbound" ? "work-item/inbound" : "work-item/description";
  return { kind: "reference", reference: { ...record.reference, kind } };
}

function missingErrand(path: string): Extract<AdoptionReference, { kind: "refused" }> {
  return { kind: "refused", mark: { reason: `No unique Errand record is established at ${path}.`,
    remedy: { text: "Restore the Errand's primary at the named lifecycle coordinates, or move the file to its canonical location, then retry." } } };
}

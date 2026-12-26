/** choose which one of several live work items sharing a slug a checkout shows where their files would share a folder */
import { clashRepair } from "../clash-repair.js";
import { sameOwner, type OwnerIdentity, type RecordReference } from "../identity.js";
import type { StoreRecord } from "../read.js";
import type { ProjectionIndex, RefusedMark } from "./index-schema.js";
import { isArchivedPath } from "./paths.js";

/** a record and the path its owner's placement gives it */
export type PlacedRecord = readonly [path: string, record: StoreRecord];

/** an owner whose files stay out of the checkout, beside the one shown in its place */
export interface PathClash { readonly path: string; readonly left: RecordReference; readonly shown: RecordReference }

/** the indexed holders a plan weighs, and whether its inventory can say that an indexed record left its path */
export interface PathHolderEvidence {
  readonly entries: ProjectionIndex["entries"];
  readonly complete: (reference: RecordReference) => boolean;
  /** the inventory may miss an owner, so a path only one listed owner wants may be held by another */
  readonly partial: boolean;
}

// the record whose path every owner of a slug shares, so it alone decides which owner's files are laid
const ANCHORS: ReadonlySet<string> = new Set(["work-item/meta", "work-item/description", "cohort/document"]);

/**
 * keep every file of the owner a contested path already shows and none of the others', so no folder mixes two owners.
 * with no holder in the index, the lowest UID is shown, which every new checkout chooses alike.
 * an archived item clashes with none, and its index partition stays unloaded.
 */
export function holdProjectionPaths(placed: readonly PlacedRecord[], evidence: PathHolderEvidence): {
  files: Map<string, StoreRecord>; clashes: readonly PathClash[];
} {
  const contenders = new Map<string, RecordReference[]>();
  for (const [path, { reference }] of placed) {
    if (ANCHORS.has(reference.kind) && !isArchivedPath(path)) contenders.set(path, [...contenders.get(path) ?? [], reference]);
  }
  const clashes = [...contenders].flatMap(([path, references]) => {
    if (references.length < 2 && !evidence.partial) return [];
    const shown = holderOf(path, references, evidence);
    return references.filter(reference => !sameOwner(reference.owner, shown.owner)).map(left => ({ path, left, shown }));
  });
  const files = new Map<string, StoreRecord>();
  for (const [path, record] of placed) {
    if (!clashes.some(clash => sameOwner(clash.left.owner, record.reference.owner))) files.set(path, record);
  }
  return { files, clashes };
}

function holderOf(path: string, references: readonly RecordReference[], evidence: PathHolderEvidence): RecordReference {
  const lowest = references.reduce((left, right) => uidOf(right.owner) < uidOf(left.owner) ? right : left);
  const entry = evidence.entries[path];
  if (entry?.kind !== "record") return lowest;
  // an indexed owner that no longer wants the path gave it up only when the inventory can say so
  return references.find(reference => sameOwner(reference.owner, entry.reference.owner))
    ?? (evidence.complete(entry.reference) ? lowest : entry.reference);
}

function uidOf(owner: OwnerIdentity): string {
  return owner.type === "person" ? "" : owner.uid ?? "";
}

/** name the shown and left-out owners, with the store's repair for a live clash and the sync that then shows both */
export function pathClashMark({ left, shown }: PathClash): RefusedMark {
  const named = left.owner.type === "cohort" ? "cohort" : left.kind === "work-item/description" ? "Errand" : "design unit";
  return { reason: `slug-clash: More than one live ${named} is named \`${left.owner.name}\`. `
    + `This checkout shows ${uidOf(shown.owner)} and leaves out ${uidOf(left.owner)}.`,
  remedy: { text: `${clashRepair([left, shown].map(primaryReference), { liveness: "live" }).text} Then run \`arc sync\`.`
    + (left.kind === "work-item/meta" ? " `arc status --project` lists each one's owner." : "") } };
}

/** an Errand's description names its record, which the repair closes */
function primaryReference(reference: RecordReference): RecordReference {
  return reference.kind === "work-item/description" ? { ...reference, kind: "work-item/record" } : reference;
}

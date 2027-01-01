/** choose which kinds of records a projection lists, so that the rest stay unread and none of them can hold it up */
import { familyOf, type FamilyId, type KindId } from "../catalog.js";
import { KIND_REGISTRY, UNLAID_LIST_KINDS } from "../registry.js";

/** an Errand's record places its files, and open conflicts are drawn in them, though none of these is laid as a file */
const placesFiles: readonly KindId[] = ["work-item/record", "work-item/conflict-record", "personal/conflict-record"];
// the families that hold records no projection lays. every other family is listed whole
const narrowedFamilies: readonly FamilyId[] = ["work-item", "personal"];
const isListed = (kind: KindId): boolean => placesFiles.includes(kind)
  || KIND_REGISTRY[kind].projection !== "never" && !UNLAID_LIST_KINDS.includes(kind);
const kinds = Object.values(KIND_REGISTRY).map(({ id }) => id);

/**
 * the kinds no projection lists. finished items keep theirs for good, so listing them would cost more with each, and one
 * this build can't read would leave its whole listing incomplete
 */
export const unlistedKinds: readonly KindId[] = kinds.filter(kind => narrowedFamilies.includes(familyOf(kind)) && !isListed(kind));
/** every kind but those: what a refresh replays, since a change to a record no projection lists moves no file */
export const replayedKinds: readonly KindId[] = kinds.filter(kind => !unlistedKinds.includes(kind));

/** narrow a listing of a family to the kinds a projection lays or needs to place what it lays */
export function projectedKinds(family: FamilyId): { readonly kinds?: readonly KindId[] } {
  return narrowedFamilies.includes(family) ? { kinds: replayedKinds.filter(kind => familyOf(kind) === family) } : {};
}

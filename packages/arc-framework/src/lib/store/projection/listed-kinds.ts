/** choose which kinds of a work item's records a projection lists, so that the rest stay unread */
import type { KindId } from "../catalog.js";
import { KIND_REGISTRY, UNLAID_LIST_KINDS } from "../registry.js";

/** an Errand's record places its files, and open conflicts are drawn in them, though neither is laid as a file */
const placesFiles: readonly KindId[] = ["work-item/record", "work-item/conflict-record"];
const isListed = (kind: KindId): boolean => placesFiles.includes(kind)
  || KIND_REGISTRY[kind].projection !== "never" && !UNLAID_LIST_KINDS.includes(kind);
const workItemKinds = Object.values(KIND_REGISTRY).filter(({ family }) => family === "work-item").map(({ id }) => id);

/** the work-item kinds a projection lays or needs to place what it lays */
export const listedWorkItemKinds: readonly KindId[] = workItemKinds.filter(isListed);
/** the work-item kinds no projection lists. finished items keep theirs for good, so listing them would cost more with each. */
export const unlistedWorkItemKinds: readonly KindId[] = workItemKinds.filter(kind => !isListed(kind));
/** every kind but those: what a refresh replays, since a change to a record no projection lists moves no file */
export const replayedKinds: readonly KindId[] = Object.values(KIND_REGISTRY).map(({ id }) => id).filter(kind => !unlistedWorkItemKinds.includes(kind));

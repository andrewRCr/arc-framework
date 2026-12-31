/** past removals of list entries, as a store finds them in one search of its commit messages */
import type { Slug } from "../kernel/schema/slug.js";
import type { RemovalRecord } from "./removal-record.js";
import type { Remedy } from "./refusal.js";

/**
 * what a search covers, and which removals it returns
 *
 * `all` covers the project inbox, the project's direction document, every design unit's list, and the reader's own personal
 * inbox and direction document. `inboxes` covers the project inbox and the reader's own, and `live` the project inbox and the
 * list of every design unit that is not archived. both are over a period only, so that their cost stays with what was written in
 * that period.
 */
export type PastRemovalsInput =
  | { readonly lists: "all"; readonly ids: readonly string[] }
  | { readonly lists: "all" | "inboxes" | "live"; readonly since: Date };

/** one removed entry as its removal recorded it, under the names of that time */
export interface PastRemoval {
  readonly removal: RemovalRecord;
  readonly removedAt: Date;
}

/** an ended design unit whose history this clone does not hold, so any removal from its list stays unknown */
export interface UnitWithoutHistory { readonly name: Slug; readonly uid: string }

/** a part of the store that could not be searched: a commit, a ref or an archive folder */
export interface UnreadRemovals { readonly at: string; readonly condition: string; readonly remedy: Remedy }

/** what the search found, newest first, beside everything it could not search */
export interface PastRemovals {
  readonly removals: readonly PastRemoval[];
  readonly unitsWithoutHistory: readonly UnitWithoutHistory[];
  readonly unread: readonly UnreadRemovals[];
  /** false where no identity is configured, so there is nothing of a person's own to search, and for a search that leaves it out */
  readonly personalSearched: boolean;
}

/** the removals one write recorded; a write that leaves a conflict, or changes several refs, records them more than once */
export interface RemovalBatch {
  readonly batchId: string;
  readonly writtenAt: Date;
  readonly removals: readonly RemovalRecord[];
}

/**
 * select the removals a search asked for
 * @param batches - every batch found, in any order, a repeated one included
 * @param input - what was asked for
 * @param identity - the reader, whose own personal inbox and direction document are the only ones shown
 * @returns each removal once, newest first
 */
export function selectPastRemovals(batches: readonly RemovalBatch[], input: PastRemovalsInput, identity: string | null): PastRemoval[] {
  const covered = ({ list: { kind, owner } }: RemovalRecord): boolean => {
    if (kind === "personal/inbox") return input.lists !== "live" && owner.name === identity;
    if (kind === "user-vector/direction") return input.lists === "all" && owner.name === identity;
    return kind === "project-inbox/inbox" || input.lists === "all" || (input.lists === "live" && kind !== "project-vector/direction");
  };
  const asked = ({ removal, removedAt }: PastRemoval): boolean => "ids" in input ? input.ids.includes(removal.id) : removedAt >= input.since;
  const once = new Map(batches.map(batch => [batch.batchId, batch]));
  return [...once.values()].flatMap(({ writtenAt, removals }) => removals.filter(covered).map(removal => ({ removal, removedAt: writtenAt })))
    .filter(asked).sort((left, right) => right.removedAt.getTime() - left.removedAt.getTime());
}

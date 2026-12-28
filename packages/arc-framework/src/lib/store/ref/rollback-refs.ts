/**
 * Name the machine-local refs that hold saves a state ref lost outside ARC. They sit beside `refs/arc/`, so a fetch or
 * prune of ARC's state can't move them.
 */

/** One ref per rolled-back record, at the newest saves it lost; while it exists, the record can't be written. */
export const LOST_SAVES_ROOT = "refs/arc-lost/";
/** Versions set aside on purpose, each under its record and named by its commit; saves these hold don't count as lost. */
export const KEPT_SAVES_ROOT = "refs/arc-kept/";

/** The ref that holds a record's lost saves, one for an item's live and retained history alike. */
export function lostSavesRef(ref: string): string {
  return ref.replace(/^refs\/arc\/(?:history\/)?/u, LOST_SAVES_ROOT);
}

/** The record ref whose lost saves a ref holds. */
export function rolledBackRef(lost: string): string {
  return `refs/arc/${lost.slice(LOST_SAVES_ROOT.length)}`;
}

/** The ref that sets one of a record's versions aside. */
export function keptSavesRef(ref: string, commit: string): string {
  return `${ref.replace(/^refs\/arc\/(?:history\/)?/u, KEPT_SAVES_ROOT)}/${commit}`;
}

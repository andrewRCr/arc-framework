/** which design units' personal scratch files a checkout lays, since each review adds some and none are ever removed */
import type { RecordReference } from "../identity.js";
import type { ProjectionRootState } from "./process-state.js";
import type { StoreRecord } from "../read.js";

const UNIT_SCRATCH = /^scratch\/work-unit\/([^/]+)\//u;

/**
 * whether a checkout leaves out a personal file kept for a design unit. only the primary lays every unit's, finished ones
 * included. a linked checkout lays those of the unit that claims it, so opening one costs the same however many units
 * have finished. a file the checkout already shows is never left out, so nothing written or edited there goes away. `shown`
 * is asked only about a file that would be left out, so a sync of the primary does no work for each file kept.
 */
export function leavesOutKeptFile(root: Pick<ProjectionRootState, "location" | "claim" | "claimKind">, reference: RecordReference,
  shown: () => boolean): boolean {
  if (root.location.primary || reference.kind !== "personal/document") return false;
  const unit = typeof reference.key === "string" ? UNIT_SCRATCH.exec(reference.key)?.[1] : undefined;
  return unit !== undefined && !(root.claimKind === "work-unit" && unit === root.claim) && !shown();
}

/** the folders that hold a renamed unit's earlier files, under its former names, until a session start moves them on */
export function formerScratchFolders(root: Pick<ProjectionRootState, "identity" | "claimKind">, claimed: readonly StoreRecord[]): string[] {
  if (root.claimKind !== "work-unit") return [];
  return claimed.flatMap(unit => unit.aliases ?? []).map(name => `.arc/user/${root.identity}/scratch/work-unit/${name}/`);
}

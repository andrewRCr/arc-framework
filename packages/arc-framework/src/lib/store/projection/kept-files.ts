/** which design units' personal scratch files a checkout lays, since each review adds some and none are ever removed */
import type { RecordReference } from "../identity.js";
import type { ProjectionRootState } from "./process-state.js";

const UNIT_SCRATCH = /^scratch\/work-unit\/([^/]+)\//u;

/**
 * whether a checkout leaves out a personal file kept for a design unit. a linked checkout that other work claims lays
 * only its own unit's, so opening one costs the same however many units have finished. the primary, and a checkout
 * no unit or Errand claims, lay every unit's: a finished unit's are read in the first, and an unstarted one's are
 * written while grooming in the second.
 * a file the checkout already shows is never left out, so nothing written or edited there goes away.
 */
export function leavesOutKeptFile(root: Pick<ProjectionRootState, "location" | "claim" | "claimKind">, reference: RecordReference,
  shown: boolean): boolean {
  if (shown || root.location.primary || root.claim === null || reference.kind !== "personal/document") return false;
  const unit = typeof reference.key === "string" ? UNIT_SCRATCH.exec(reference.key)?.[1] : undefined;
  return unit !== undefined && !(root.claimKind === "work-unit" && unit === root.claim);
}

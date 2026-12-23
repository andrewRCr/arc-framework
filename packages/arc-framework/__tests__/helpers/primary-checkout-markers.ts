/** markers ARC writes to a primary checkout, one for each kind of work that can occupy it */
import type { WorktreeMarker } from "../../src/lib/git/worktree-marker.js";

type Origin = { originEntry: string; originEntryVersion: string } | { originEntry: string; originEntrySourceDigest: string };

const PRIMARY = { spawnedByArc: false, provisioning: "ready", spawningIdentity: "test-user", createdAt: "2026-05-25T00:00:00.000Z" } as const;

/** an entry version of the shape a start observes */
export const ENTRY_VERSION = `v1:${"0".repeat(16)}`;

/**
 * the marker of an open partial Errand
 * @param slug - the Errand's name
 * @param origin - the entry it started from; omitted for an Errand started from a description
 * @returns the marker
 */
export function partialErrandMarker(slug: string, origin?: Origin): WorktreeMarker {
  return { ...PRIMARY, createdFor: { kind: "partial-errand", slug, claimId: null }, ...origin };
}

/**
 * the marker of an open full Errand in the primary checkout
 * @param slug - the Errand's name
 * @returns the marker
 */
export function fullErrandMarker(slug: string): WorktreeMarker {
  return { ...PRIMARY, createdFor: { kind: "errand", slug, claimId: "a".repeat(32) } };
}

/**
 * the marker of a primary checkout a design unit is worked in
 * @param name - the design unit's name
 * @returns the marker
 */
export function designUnitMarker(name: string): WorktreeMarker {
  return { ...PRIMARY, provisioning: undefined, wuName: name, createdFor: { kind: "work-unit", name } };
}

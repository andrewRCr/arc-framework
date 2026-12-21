/**
 * the dep-state read — the read half of dep-edge discharge.
 *
 * a third projection over the lifecycle-complete index: for a work unit's
 * `**Depends On:**` edges, it answers "is dependency `X` landed?" per edge via
 * the `shipped?` slug→state query ({@link isShipped}). landed means **merged
 * and archived** (`Shipped` / in `completed/`); an `integrating` dependency reads
 * not-landed. this closes the state-blind dependency-edge read hazard — a
 * raw `Depends On: X` edge names a dependency without signaling whether `X` has
 * shipped.
 *
 * read half only. the **write** half, which removes a landed edge from the
 * dependent, is the current work-unit reconcile's, and it reads "landed" the same
 * way. this module exposes per-edge landed facts, not an aggregate readiness
 * verdict.
 *
 * @module
 */

import { isShipped } from "./lifecycle-resolver.js";
import type { LifecycleIndex } from "./lifecycle-index.js";

/** One dependency edge's resolved landed state. */
export interface DepEdgeState {
  /** The dependency slug the `**Depends On:**` edge names. */
  slug: string;
  /** Whether the dependency has landed (shipped / merged) — `false` while `integrating`. */
  landed: boolean;
}

/**
 * Resolve the landed state of each of a work unit's `**Depends On:**` edges. The
 * edges come from the index entry (parsed once in the single scan); each is
 * answered via {@link isShipped} over the same index. Returns one
 * {@link DepEdgeState} per edge in declared order; a WU with no edges — or a slug
 * absent from the index — yields an empty array.
 *
 * @param index - The lifecycle-complete index from `buildLifecycleIndex`.
 * @param slug - The dependent work-unit slug whose edges to resolve.
 * @returns The per-edge landed states, in `**Depends On:**` order.
 */
export function resolveDepStates(index: LifecycleIndex, slug: string): DepEdgeState[] {
  const entry = index.get(slug);
  if (entry === undefined) return [];
  return entry.dependsOn.map((dep) => ({ slug: dep, landed: isShipped(index, dep) }));
}


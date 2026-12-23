/**
 * plate-balance signal for session-init next-work discovery — the resolved
 * `Class` composition of the in-flight work units the roster surfaces.
 *
 * the roster is the in-flight slice session-init already gathers (owned active
 * work units across worktrees). tallying its resolved weights yields the
 * "what's already on my plate" signal the workflow renders as a one-line
 * plate-balance advisory when a `Heavy` / `Novel` stream is already in flight.
 *
 * @module
 */

import { validateClass } from "../kernel/schema/vocabulary.js";
import { classComposition, type ClassComposition } from "../status/class-composition.js";
import { isInFlightWorkUnitRosterEntry, type WorktreeRosterEntry } from "../git/worktree-roster.js";

/**
 * tally the resolved `Class` composition over the in-flight roster slice.
 *
 * returns `null` for an empty slice — nothing in flight, so there is no signal
 * to emit. otherwise the `Novel` / `Heavy` / `Light` counts, with `[TBD]` and
 * field-absent rows excluded per {@link classComposition}'s contract (a
 * non-empty all-`[TBD]` slice yields an all-zero tally, not `null`).
 *
 * @param entries - the in-flight roster entries (owned active WUs across worktrees)
 * @returns the composition tally, or `null` when the slice is empty
 */
export function resolveInFlightComposition(
  entries: readonly WorktreeRosterEntry[],
): ClassComposition | null {
  // legacy degraded tuples have no placement; retain their existing tally
  const active = entries.filter(entry => entry.retired !== true && (entry.placement === undefined || isInFlightWorkUnitRosterEntry(entry)));
  if (active.length === 0) return null;
  const rows = active.map((e) => ({
    workUnit: e.workUnit ?? e.branch ?? e.worktreePath,
    class: validateClass(e.class ?? null),
  }));
  return classComposition(rows);
}

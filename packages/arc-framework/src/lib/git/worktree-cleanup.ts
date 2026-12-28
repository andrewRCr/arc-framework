/**
 * Worktree cleanup gating.
 *
 * Two pieces, consumed where ARC decides whether to remove a worktree (the
 * branch-gone cascade and the stale-worktree sweep):
 *
 * - {@link isWorktreeClean} — whether a worktree's tree has no uncommitted
 *   changes, via `git status` scoped to its `cwd`, untracked files included.
 * - {@link decideWorktreeCleanup} — the pure decision mapping marker presence,
 *   removal eligibility, identity-global user-surface safety, merged, and removal-context
 *   signals to one removability state. The returned state describes the
 *   *worktree* (not the action) — each caller chooses its action per its own
 *   approval model: the branch-gone cascade's user-offer, the stale-worktree
 *   sweep's user-offer.
 * - {@link decideHuskCleanup} — the independent terminal-husk oracle, keyed
 *   only on stamp provenance, tree cleanliness, and exact HEAD equality.
 *
 * The `merged` signal `decideWorktreeCleanup` consumes is resolved by the callers
 * from the shared branch-containment oracle (`isLandedInBase`), which detects
 * squash and rebase merges, not just fast-forward and merge-commit ancestry, and
 * reads work it cannot find on base as unmerged.
 *
 * @module
 */

import { STATUS_WITH_UNTRACKED } from "./checkout-work.js";
import type { GitExec } from "./exec.js";
import type { RemovalCheck } from "./worktree-removal.js";
import type { WorktreeMarkerReadResult } from "./worktree-marker.js";

/** Inputs for the worktree-clean check. */
export interface IsWorktreeCleanOptions {
  exec: GitExec;
  /** Working-tree root to scope the status check to (each linked worktree has its own tree). */
  cwd: string;
}

/**
 * Whether a specific worktree's tree is clean (no uncommitted changes), via
 * `git status` scoped to its `cwd`, listing untracked files whatever the person's
 * settings. An exec failure reads as not-clean — the safe default, so uncertainty
 * never yields a removal offer downstream.
 *
 * @param options - Executor and the worktree root to check
 * @returns Whether the worktree's tree is clean
 */
export async function isWorktreeClean(options: IsWorktreeCleanOptions): Promise<boolean> {
  try {
    const { stdout } = await options.exec("git", [...STATUS_WITH_UNTRACKED], { cwd: options.cwd });
    return stdout.trim() === "";
  } catch {
    return false;
  }
}

/** Removability state of an ARC-managed worktree at a cleanup site. */
export type WorktreeCleanupDecision =
  | { action: "removable" }
  | { action: "blocked"; reason: "uncommitted" | "user-surfaces" | "unmerged" | "unobservable" | "locked" | "nested-checkout" }
  | { action: "missing" }
  | { action: "external" };

/**
 * Removal context — what kind of cleanup the call site is performing.
 *
 * - `shipped` — default cleanup model; the worktree is being cleaned up
 *   because its WU shipped. The merge gate applies: unmerged work blocks
 *   removal.
 * - `abandonment` — explicit user abandonment (e.g. deactivate Case A-delete)
 *   authorizes removal of unmerged work, so the merge gate is bypassed.
 */
export type WorktreeCleanupContext = "shipped" | "abandonment";

/** Signals the cleanup decision is computed from. */
export interface WorktreeCleanupInputs {
  /** Result of reading the worktree-ownership marker. */
  marker: WorktreeMarkerReadResult;
  /** Read-only checkout removal observation. */
  removalCheck: RemovalCheck;
  /** Whether ignored identity-global user surfaces are absent or safely mergeable. */
  userSurfacesSafe?: boolean;
  /** Whether the branch is merged into the integration target. */
  merged: boolean;
  /** Removal context — gates whether the merge check applies. */
  context: WorktreeCleanupContext;
}

/** Conservative disposition of a detached worktree at a husk-removal site. */
export type HuskCleanupDecision =
  | { action: "removable" }
  | { action: "blocked"; reason: "uncommitted" | "head-moved" | "evidence-mismatch" | "pre-store-husk" }
  | { action: "outside"; reason: "untrusted-marker" | "missing-stamp" };

/** Signals used by the terminal-husk removability oracle. */
export interface HuskCleanupInputs {
  /** Result of reading the worktree ownership marker. */
  marker: WorktreeMarkerReadResult;
  /** Whether the detached worktree has no uncommitted changes. */
  clean: boolean;
  /** Exact live HEAD reported by Git for the registered worktree. */
  head: string;
}

/**
 * Map removal observations and marker / merged / context signals to a disposition.
 *
 * - No trustworthy marker (`absent` or `malformed`) → `external`: the worktree
 *   is externally managed; cleanup is the operator's tool's concern.
 * - Present but uncommitted changes → `blocked` (`uncommitted`): never
 *   auto-remove; the dirty state is shown.
 * - Present and holding another registered checkout → `blocked`
 *   (`nested-checkout`): a removal would delete that checkout too.
 * - Present and clean but unreconcilable ignored identity-global user surfaces
 *   → `blocked` (`user-surfaces`): a removal would drop local-only user content.
 * - Present and clean but unmerged under `shipped` context → `blocked`
 *   (`unmerged`): the branch (or its unpushed commits) is not in the target;
 *   never auto-remove.
 * - Present + clean + (merged OR `abandonment` context) → `removable`: the
 *   worktree is safe to remove. Abandonment authorizes removal of unmerged
 *   work, so the merge gate is bypassed.
 *
 * @param inputs - Removal observation, marker, merge, and context signals
 * @returns The worktree's removability state
 */
export function decideWorktreeCleanup(inputs: WorktreeCleanupInputs): WorktreeCleanupDecision {
  const { removalCheck, merged, context } = inputs;
  if (removalCheck.kind === "missing") return { action: "missing" };
  if (removalCheck.kind === "refused" && removalCheck.reason === "locked" && !removalCheck.folderPresent) {
    return { action: "blocked", reason: "locked" };
  }
  const { marker } = inputs;
  if (marker.kind !== "present" || !marker.marker.spawnedByArc) {
    return { action: "external" };
  }
  if (removalCheck.kind === "refused") {
    const reason = removalCheck.reason === "dirty" || removalCheck.reason === "persist-would-refuse"
      ? "uncommitted" : removalCheck.reason;
    return { action: "blocked", reason };
  }
  if (inputs.userSurfacesSafe === false) {
    return { action: "blocked", reason: "user-surfaces" };
  }
  if (!merged && context === "shipped") {
    return { action: "blocked", reason: "unmerged" };
  }
  return { action: "removable" };
}

/**
 * Decide whether a detached worktree is a safely removable stamped husk.
 *
 * This oracle deliberately does not accept merge or ancestry signals. The
 * stamp proves the expected terminal commit, and exact live-HEAD equality
 * detects any post-transition movement.
 *
 * @param inputs - Marker provenance, tree cleanliness, and live HEAD
 * @returns Removable, blocked, or outside the stamped-husk path
 */
export function decideHuskCleanup(inputs: HuskCleanupInputs): HuskCleanupDecision {
  if (inputs.marker.kind !== "present") {
    return { action: "outside", reason: "untrusted-marker" };
  }
  const stamp = inputs.marker.marker.husk;
  if (stamp === undefined) {
    return { action: "outside", reason: "missing-stamp" };
  }
  if (!inputs.clean) {
    return { action: "blocked", reason: "uncommitted" };
  }
  if (inputs.head !== stamp.sha) {
    return { action: "blocked", reason: "head-moved" };
  }
  return { action: "removable" };
}

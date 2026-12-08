/**
 * Pushability pre-check probe — detects client-side conditions that block or
 * inform a push attempt before it fires.
 *
 * Distinct concern from {@link ./worktree-sync.js | worktree-sync}: that probe
 * answers "what's local-vs-remote?", this one answers "can a push fire right
 * now?" The session-handoff probe reports these conditions so the workflow
 * can gate the worktree push.
 *
 * An advisory such as `force-push-required` leaves the refusal decision to
 * the caller. Conditions with a blocking disposition prevent the push.
 *
 * @module
 */

import type { GitExec } from "./exec.js";
import type { WorktreeSyncState } from "./worktree-sync.js";

/** The push target evaluated by the matrix. */
export type PushabilityTarget = "worktree";

/** Discrete condition kinds the matrix can surface. */
export type PushabilityConditionKind =
  | "rebase-in-progress"
  | "detached-head"
  | "no-upstream-branch"
  | "force-push-required"
  | "worktree-not-aligned-with-origin";

/** Worktree-vs-origin alignment for the worktree push check. */
export interface WorktreeAlignmentDetail {
  state: "local-ahead" | "behind" | "diverged";
  ahead: number;
  behind: number;
}

/**
 * Disposition the caller should treat the condition with.
 *
 * - `block`: push must not fire. Caller refuses without exception.
 * - `auto-fixed`: matrix detected and resolved inline (no caller action).
 * - `advisory`: matrix surfaces; caller decides refusal vs. allow.
 * - `caller-resolvable`: refuses by default, but the caller may resolve the
 *   underlying condition by adjusting the push invocation (e.g., injecting
 *   `-u` for `no-upstream-branch`). Orchestrators that know how to resolve
 *   the specific condition kind opt in; generic consumers treat it the same
 *   as `block`. See {@link isRefusalCondition}.
 */
export type PushabilityDisposition = "block" | "auto-fixed" | "advisory" | "caller-resolvable";

/** A detected condition with disposition + guidance for the user. */
export interface PushabilityCondition {
  kind: PushabilityConditionKind;
  disposition: PushabilityDisposition;
  guidance: string;
  /** Set when `kind === "rebase-in-progress"`. */
  rebaseForm?: "rebase-merge" | "rebase-apply";
  /** Set when `kind === "no-upstream-branch"`. */
  branch?: string;
  /** Set when `kind === "worktree-not-aligned-with-origin"`. */
  worktreeAlignment?: WorktreeAlignmentDetail;
}

export interface PushabilityResult {
  /**
   * True iff no refusal-causing conditions are present, per
   * {@link isRefusalCondition} (covers `block` and `caller-resolvable`).
   * Orchestrators that resolve specific `caller-resolvable` kinds inspect
   * conditions directly and may proceed despite `allowed === false`.
   */
  allowed: boolean;
  conditions: PushabilityCondition[];
}

/**
 * Default refusal predicate: a condition causes refusal if its disposition is
 * `block` or `caller-resolvable`. The latter refuses by default; orchestrators
 * that know how to resolve a specific kind handle it explicitly rather than
 * via this predicate. `advisory` and `auto-fixed` dispositions are not
 * refusal-causing by default.
 */
export function isRefusalCondition(condition: PushabilityCondition): boolean {
  return condition.disposition === "block" || condition.disposition === "caller-resolvable";
}

/** Path-existence check; defaults to `fs.access` in production wiring. */
export type AccessFn = (path: string) => Promise<void>;

export interface RunPushabilityStatusOptions {
  exec: GitExec;
  access: AccessFn;
  target: PushabilityTarget;
  /**
   * Pre-resolved worktree-sync state for force-push detection. When omitted,
   * force-push detection is skipped (caller can re-probe themselves).
   */
  worktreeSyncState?: WorktreeSyncState;
  /**
   * When the worktree branch is provided, a local alignment probe checks
   * whether the branch is behind or diverged from origin. A local lead is
   * allowed because a worktree push publishes those commits.
   */
  worktreeBranch?: string;
}

/** Probe pushability conditions for a worktree branch push. */
export async function runPushabilityStatus(
  options: RunPushabilityStatusOptions,
): Promise<PushabilityResult> {
  const { exec, access, worktreeSyncState, worktreeBranch } = options;
  const conditions: PushabilityCondition[] = [];

  const rebaseConditions = await detectRebaseInProgress(exec, access);
  conditions.push(...rebaseConditions);

  const branchOrDetached = await detectBranchState(exec);
  if (branchOrDetached.kind === "detached-head") {
    conditions.push({
      kind: "detached-head",
      disposition: "block",
      guidance: "Push requires a branch — HEAD is detached. Check out a branch first.",
    });
  } else if (branchOrDetached.kind === "no-upstream") {
    conditions.push({
      kind: "no-upstream-branch",
      disposition: "caller-resolvable",
      branch: branchOrDetached.branch,
      guidance: `Set upstream first: \`git push -u origin ${branchOrDetached.branch}\``,
    });
  }
  if (worktreeSyncState === "diverged") {
    conditions.push({
      kind: "force-push-required",
      disposition: "advisory",
      guidance:
        "Worktree branch has diverged from origin — force-push would be required to publish. "
        + "Reconcile via rebase or merge before pushing.",
    });
  }

  if (typeof worktreeBranch === "string" && worktreeBranch !== "") {
    const alignment = await probeWorktreeAlignment(exec, worktreeBranch);
    if (alignment !== null && alignment.state !== "local-ahead") {
      conditions.push({
        kind: "worktree-not-aligned-with-origin",
        disposition: "block",
        worktreeAlignment: alignment,
        guidance: buildAlignmentGuidance(alignment, worktreeBranch),
      });
    }
  }

  const allowed = !conditions.some(isRefusalCondition);
  return { allowed, conditions };
}

/**
 * Detect rebase-in-progress markers under the resolved git directory.
 *
 * Both `rebase-merge` (interactive / standard rebase) and `rebase-apply`
 * (`git am`-style) are checked — either present means a rebase is active.
 * Returns one condition per detected form so callers can surface both if
 * the repository is in an unusual state with both directories present.
 */
async function detectRebaseInProgress(
  exec: GitExec,
  access: AccessFn,
): Promise<PushabilityCondition[]> {
  const found: PushabilityCondition[] = [];
  for (const form of ["rebase-merge", "rebase-apply"] as const) {
    const path = await resolveGitPath(exec, form);
    if (path === null) continue;
    try {
      await access(path);
      found.push({
        kind: "rebase-in-progress",
        disposition: "block",
        rebaseForm: form,
        guidance:
          form === "rebase-merge"
            ? "Rebase in progress — complete with `git rebase --continue` or abort with `git rebase --abort` before pushing."
            : "Rebase in progress (`git am` form) — complete with `git am --continue` or abort with `git am --abort` before pushing.",
      });
    } catch {
      // Marker absent — not in this rebase form.
    }
  }
  return found;
}

async function resolveGitPath(exec: GitExec, name: string): Promise<string | null> {
  try {
    const { stdout } = await exec("git", ["rev-parse", "--git-path", name]);
    const path = stdout.trim();
    return path === "" ? null : path;
  } catch {
    return null;
  }
}

interface BranchOk { kind: "branch"; branch: string }
interface BranchDetached { kind: "detached-head" }
interface BranchNoUpstream { kind: "no-upstream"; branch: string }

async function detectBranchState(
  exec: GitExec,
): Promise<BranchOk | BranchDetached | BranchNoUpstream> {
  let branch: string;
  try {
    const { stdout } = await exec("git", ["rev-parse", "--abbrev-ref", "HEAD"]);
    branch = stdout.trim();
  } catch {
    return { kind: "detached-head" };
  }
  if (branch === "HEAD" || branch === "") {
    return { kind: "detached-head" };
  }

  try {
    await exec("git", ["rev-parse", "--abbrev-ref", "@{upstream}"]);
    return { kind: "branch", branch };
  } catch {
    return { kind: "no-upstream", branch };
  }
}

/**
 * Probe HEAD vs. `origin/<branch>` via local-only `git rev-list`. Returns
 * the alignment detail when the worktree is not aligned, `null` when aligned
 * (counts both 0) or the probe failed (no-regression direction; matrix
 * defaults to no-gate when state is indeterminate).
 */
async function probeWorktreeAlignment(
  exec: GitExec,
  branch: string,
): Promise<WorktreeAlignmentDetail | null> {
  let stdout: string;
  try {
    const result = await exec("git", [
      "rev-list",
      "--left-right",
      "--count",
      `HEAD...origin/${branch}`,
    ]);
    stdout = result.stdout;
  } catch {
    return null;
  }
  const [aheadStr, behindStr] = stdout.trim().split(/\s+/u);
  const ahead = Number.parseInt(aheadStr ?? "", 10);
  const behind = Number.parseInt(behindStr ?? "", 10);
  if (!Number.isFinite(ahead) || !Number.isFinite(behind)) return null;
  if (ahead === 0 && behind === 0) return null;
  if (ahead > 0 && behind === 0) return { state: "local-ahead", ahead, behind };
  if (ahead === 0 && behind > 0) return { state: "behind", ahead, behind };
  return { state: "diverged", ahead, behind };
}

function buildAlignmentGuidance(
  alignment: WorktreeAlignmentDetail,
  branch: string,
): string {
  const { state, ahead, behind } = alignment;
  if (state === "behind") {
    return `Worktree is ${behind} commit(s) behind \`origin/${branch}\` — `
      + "fast-forward or pull before pushing.";
  }
  return `Worktree has diverged from \`origin/${branch}\` (${ahead} ahead, ${behind} behind) — `
    + "reconcile via rebase or merge before pushing.";
}

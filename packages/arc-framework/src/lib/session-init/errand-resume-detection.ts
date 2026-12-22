/**
 * errand-resume detection — a session-init signal recognizing when the
 * session's current branch is an in-progress errand to resume rather than a
 * work unit.
 *
 * an errand is execution-only: a nature-typed branch (`fix/` / `refactor/` /
 * `chore/<slug>`) with no backing meta file, identified by its errand record
 * rather than its branch prefix (errands carry no meta — their state is derived
 * from branch + PR). when the current branch matches a record, session-init's
 * resolution arm loads the run-errand workflow instead of the task loop. a
 * branch that *does* have a backing meta is a promoted errand → work unit, not a
 * resume.
 *
 * pure core: the caller injects the current branch, whether a meta backs it
 * (resolved from the active-meta / roster probes), and the branch→slug index
 * derived from the errand records, so this module carries no Git or filesystem
 * coupling. identity is record-only — a branch with no record is not an errand,
 * whatever its prefix.
 *
 * @module
 */

export interface ErrandResumeResult {
  /** true when the current branch carries an errand record and has no backing meta */
  resumable: boolean;
  /** the errand `<slug>` when resumable; `null` otherwise */
  slug: string | null;
}

export interface DetectErrandResumeOptions {
  /** the session's current branch, or `null` for a detached HEAD */
  currentBranch: string | null;
  /** whether an active meta file backs the current branch (a promoted errand → WU) */
  hasBackingMeta: boolean;
  /** branch→slug index from the errand records — the identity oracle, branch-prefix-agnostic */
  slugByBranch: ReadonlyMap<string, string>;
}

/**
 * detect whether the current branch is a resumable errand
 *
 * @param options - the current branch, whether a meta backs it, and the record-derived branch→slug index
 * @returns whether the branch is a backing-meta-less errand, with its slug
 */
export function detectErrandResume(options: DetectErrandResumeOptions): ErrandResumeResult {
  const { currentBranch, hasBackingMeta, slugByBranch } = options;
  if (hasBackingMeta || currentBranch === null) return { resumable: false, slug: null };

  const recordSlug = slugByBranch.get(currentBranch);
  return recordSlug !== undefined ? { resumable: true, slug: recordSlug } : { resumable: false, slug: null };
}

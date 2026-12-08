/** Pure work-unit slug normalization for branches. */

/**
 * Strip a branch's type-prefix to its WU-name slug. A WU branch is
 * `<type>/<slug>` (`feat/foo`, `plan/foo`); the slug is everything after the
 * first `/`. A branch with no `/` (e.g. `main`) carries no WU and returns
 * `null`.
 *
 * @param branch - Branch short-name
 * @returns The WU-name slug, or `null` when the branch is not a WU branch
 */
export function branchToWorkUnitSlug(branch: string): string | null {
  if (branch.startsWith("delivery/")) return null;
  const slash = branch.indexOf("/");
  if (slash === -1) return null;
  const slug = branch.slice(slash + 1);
  return slug === "" ? null : slug;
}


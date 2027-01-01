/** what a person can still do about a merge that a missing required review holds */

/** say who can merge without the review, what they do first, and what ARC closes afterwards */
export function describeMergeWithoutReview({ workItem, mergeLock }: {
  workItem: "errand" | "design-unit";
  mergeLock: "draft" | "none";
}): string {
  return [
    "A person whose account may bypass the branch's rules can merge the pull request on GitHub.",
    ...(mergeLock === "draft" ? ["Mark it ready there first if it is a draft."] : []),
    workItem === "errand"
      ? "After it merges, ARC closes the Errand fully."
      : "After it merges, resume the design unit's integration, which confirms the merge and archives the unit.",
  ].join(" ");
}

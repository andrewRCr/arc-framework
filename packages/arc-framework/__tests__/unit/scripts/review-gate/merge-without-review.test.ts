import { describe, expect, it } from "vitest";

import { describeMergeWithoutReview } from "../../../../src/scripts/review-gate/merge-without-review.js";

describe("merging without a required review", () => {
  it.each([
    { workItem: "errand", closes: /ARC closes the Errand fully\.$/u },
    { workItem: "design-unit", closes: /resume the design unit's integration, which confirms the merge and archives the unit\.$/u },
  ] as const)("says who can merge on GitHub and what ARC closes afterwards for a $workItem", ({ workItem, closes }) => {
    const text = describeMergeWithoutReview({ workItem, mergeLock: "none" });
    expect(text).toMatch(/^A person whose account may bypass the branch's rules can merge the pull request on GitHub\./u);
    expect(text).toMatch(closes);
  });

  it.each(["errand", "design-unit"] as const)("asks for a draft to be marked ready first only under the draft lock (%s)", (workItem) => {
    expect(describeMergeWithoutReview({ workItem, mergeLock: "draft" }))
      .toMatch(/on GitHub\. Mark it ready there first if it is a draft\. After it merges/u);
    expect(describeMergeWithoutReview({ workItem, mergeLock: "none" })).not.toMatch(/draft/u);
  });
});

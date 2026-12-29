import { expect, it } from "vitest";
import type { ReviewLaunchMark } from "../../../../../src/lib/store/kinds/review/launch/criteria.js";
import { bindReviewLaunchCriteria } from "../../../../../src/scripts/review-gate/runtime/review-launch-criteria.js";

it("requires distinct headings when checklist locations collide", () => {
  const content = [
    "## Success Criteria", "", "### Review", "", "- [x] Keep the reviewed head.", "",
    "### Review", "", "- [ ] Retain the report.", "",
  ].join("\n");
  const head: ReviewLaunchMark = { locus: "Success Criteria > Review > 1", state: "[x]", evidence: "test:head", deviation: null };
  const report: ReviewLaunchMark = { locus: "Success Criteria > Review > 2", state: "[ ]", evidence: "test:report", deviation: null };
  expect(() => bindReviewLaunchCriteria(content, [head, report])).toThrow(/rename one of the headings/iu);

  const repaired = content.replace("### Review\n\n- [ ]", "### Report\n\n- [ ]");
  const renewed = { ...report, locus: "Success Criteria > Report > 1" };
  expect(bindReviewLaunchCriteria(repaired, [head, renewed])).toMatchObject([head, renewed]);
});

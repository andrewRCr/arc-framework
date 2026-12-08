/** Member section parsing preserves heading boundaries and document order. */
import { describe, expect, it } from "vitest";
import { cohortMemberSectionSlugs } from "../../../../../../src/lib/store/kinds/cohort/member-section-report.js";

describe("cohortMemberSectionSlugs", () => {
  it("ignores member-shaped headings outside Members", () => {
    const content = "# Cohort\n\n### `before`\n\n## Coordination\n\n### `after`\n";
    expect(cohortMemberSectionSlugs(content)).toEqual([]);
  });

  it("returns slugs in document order, retaining duplicate sections", () => {
    const content = "## MEMBERS\r\n\r\n### `ghost-b`\r\n### `live`\r\n### `staged`\r\n### `ghost-a`\r\n### `ghost-b`\r\n## Other\r\n### `outside`\r\n";
    expect(cohortMemberSectionSlugs(content)).toEqual(["ghost-b", "live", "staged", "ghost-a", "ghost-b"]);
  });
});

import { describe, expect, it } from "vitest";
import { writeCohortFanout } from "../../../../../../src/lib/store/kinds/cohort/index.js";

const block = "<!-- arc:decompose-fanout:origin:start -->\n### `origin` decomposition fan-out\n\n- `alpha`\n- `beta`\n<!-- arc:decompose-fanout:origin:end -->";

describe("cohort fan-out writing", () => {
  it("renders the exact bytes of an at-cap fan-out append", () => {
    const document = "# Cohort: `nested`\n\n**Parent:** `group`\n\n---\n";
    expect(writeCohortFanout(document, "origin", ["beta", "alpha"])).toEqual({
      status: "appended",
      content: `# Cohort: \`nested\`\n\n**Parent:** \`group\`\n\n${block}\n\n---\n`,
    });
  });
  it.each([
    { document: "# Cohort\n\nBody.\n\n---\n\n", expected: `# Cohort\n\nBody.\n\n${block}\n\n---\n` },
    { document: "# Cohort\n\nBody.\n\n", expected: `# Cohort\n\nBody.\n\n${block}\n` },
    { document: "# Cohort\n\n---\n\nBody.\n\n---\n", expected: `# Cohort\n\n---\n\nBody.\n\n${block}\n\n---\n` },
  ])("splices at the last rule or the document's end", ({ document, expected }) => {
    expect(writeCohortFanout(document, "origin", ["beta", "alpha"])).toEqual({ status: "appended", content: expected });
  });
  it("orders members by UTF-8 bytes", () => {
    const result = writeCohortFanout("Document", "origin", ["aa", "a0", "a-a"]);
    if (result.status === "refused") throw new Error(result.reason);
    expect(result.content).toContain("- `a-a`\n- `a0`\n- `aa`");
  });
  it("reuses an exact block without changing surrounding bytes", () => {
    const document = `# Cohort\n\n${block}\n\n---\n`;
    expect(writeCohortFanout(document, "origin", ["beta", "alpha"])).toEqual({ status: "reused", content: document });
  });

  it.each([
    "<!-- arc:decompose-fanout:origin:start -->",
    "<!-- arc:decompose-fanout:origin:end -->",
    block.replace("- `alpha`", "- `changed`"),
  ])("refuses conflicting same-origin provenance", marker => {
    expect(writeCohortFanout(`# Cohort\n\n${marker}\n`, "origin", ["alpha", "beta"]))
      .toEqual({ status: "refused", reason: "conflicting-provenance" });
  });

  it.each([
    "<!-- arc:decompose-fanout:origin:start -->",
    "<!-- arc:decompose-fanout:origin:end -->",
    block.replace("- `alpha`", "- `changed`"),
    block,
  ])("refuses additional same-origin provenance beside an exact block", marker => {
    expect(writeCohortFanout(`# Cohort\n\n${block}\n\n${marker}\n`, "origin", ["alpha", "beta"]))
      .toEqual({ status: "refused", reason: "conflicting-provenance" });
  });

});

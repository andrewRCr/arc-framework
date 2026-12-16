/** where an entry's descriptor fields sit: every reader, the writer and identity stamping share one grammar */
import { describe, expect, it } from "vitest";
import { stampEntryIds } from "../../../../../src/lib/store/concurrency/stamp.js";
import { ENTRY_CONFIGS } from "../../../../../src/lib/store/kinds/entry-configs.js";
import { ENTRY_FIELDS, readEntryField, writeEntryFields, writeRoutedFrom } from "../../../../../src/lib/store/kinds/entry-fields.js";
import { parseEntryList } from "../../../../../src/lib/store/kinds/entry-list.js";
import { parsePersonalInboxEntries } from "../../../../../src/lib/store/kinds/personal-inbox.js";
import { managedFlagIsTrue } from "../../../../../src/lib/session-init/managed-field.js";
import { appendEntry } from "../../../../../src/lib/inbox/entry-text.js";
import { legacyInboxEntryDigest } from "../../../../../src/lib/store/legacy-inbox-origin.js";
import { inboxEntrySourceDigest } from "../../../../../src/lib/user-sync/inbox-writer.js";

const PERSONAL = ENTRY_CONFIGS["personal/inbox"];

function parsed(content: string, kind: Parameters<typeof parseEntryList>[1] = "personal/inbox") {
  const result = parseEntryList(content, kind);
  if (!result.success) throw new Error(result.error);
  return result.data.entries;
}

describe("the lines that hold an entry's fields", () => {
  it("reads no identity from a whole line inside a paragraph or a wrapped memory title", () => {
    const paragraph = "### **Current**\n\nSee the entry\n_Id:_ `aaaaaaaa`\nfor the example.\n";
    expect(parsed(`## Errand\n\n${paragraph}\n- _Id:_ \`12345678\`\n`).map(entry => entry.id)).toEqual(["12345678"]);
    expect(parsed(`## Errand\n\n${paragraph}`).map(entry => entry.id)).toEqual([undefined]);
    const memory = "## Memories\n\n**A memory whose title cites\n_Id:_ `aaaaaaaa`\nin its title:**\n_Remove when: done._\n_Id:_ `12345678`\n\nBody.\n";
    expect(parsed(memory, "personal/working-memory").map(entry => entry.id)).toEqual(["12345678"]);
  });

  it.each([
    ["indented by one space", "### **A**\n\n - _Id:_ `12345678`\n - _Hold:_ `true`\n"],
    ["with each value flush left on the next line", "### **A**\n\n- _Id:_\n`12345678`\n- _Hold:_\n`true`\n"],
  ])("reads a field group %s and stamps no second identity", (_layout, entry) => {
    const content = `## Errand\n\n${entry}`;
    expect(parsed(content)).toMatchObject([{ id: "12345678", fields: { Hold: "true" } }]);
    expect(stampEntryIds(content, PERSONAL, () => 0.5)).toBe(content);
  });

  it("removes a wrapped field whole when it is cleared", () => {
    const raw = "### **A**\n- _Id:_ `12345678`\n- _Hold:_\n  `true`\n\nProse";
    const rewritten = writeEntryFields(raw, { Hold: undefined });
    expect(readEntryField(rewritten, "Hold")).toBeUndefined();
    expect(rewritten).toBe("### **A**\n- _Id:_ `12345678`\n\nProse");
  });

  it("stamps a new identity after a field whose value sits on a tab-indented line", () => {
    const content = "## Errand\n\n### **A**\n\n- _Hold:_\n\t`true`\n\nBody\n";
    const stamped = stampEntryIds(content, PERSONAL, () => 0.5);
    expect(stamped).toContain("- _Hold:_\n\t`true`\n- _Id:_ `80000000`\n");
    expect(parsed(stamped)).toMatchObject([{ id: "80000000", fields: { Hold: "true" } }]);
  });

  it("gives session start's readers the store's reading of a bullet after a comment's end", () => {
    const content = "## Errand\n\n### `[ ]` **A**\n- _Id:_ `12345678`\n<!-- note\n-->- _Hold:_ `true`\n";
    expect(parsed(content)[0]?.fields.Hold).toBeUndefined();
    const [entry] = parsePersonalInboxEntries(content);
    if (entry?.ok !== true) throw new Error("the entry did not parse");
    expect(managedFlagIsTrue(entry.entry.raw, "Hold")).toBe(false);
  });

  it("reads a wrapped Shapes value whole and keeps its lines through a rewrite", () => {
    const raw = "### **A**\n- _Shapes:_ the first part\n  and the rest\n- _Id:_ `12345678`\n\nProse";
    expect(readEntryField(raw, "Shapes")).toBe("the first part and the rest");
    const rewritten = writeEntryFields(raw, { Created: "2026-12-16" });
    expect(rewritten).toBe("### **A**\n- _Shapes:_ the first part\n  and the rest\n- _Created:_ `2026-12-16`\n- _Id:_ `12345678`\n\nProse");
  });

  it("leaves a prose disposition as prose", () => {
    const raw = "### **A**\n- _Id:_ `12345678`\n\n- _Disposition:_ keep it in this unit. The reason\n  wraps here.";
    expect(readEntryField(raw, "Disposition")).toBeUndefined();
    expect(writeEntryFields(raw, { Created: "2026-12-16" })).toContain("- _Disposition:_ keep it in this unit. The reason\n  wraps here.");
  });
});

describe("fenced examples in an entry", () => {
  const fence = "```markdown\n- _Hold:_ `true`\n- _Id:_ `aaaaaaaa`\n```";

  it("reads no field from a fence and keeps the fence whole through a rewrite", () => {
    const raw = `### **A**\n- _Id:_ \`12345678\`\n\nExample:\n\n${fence}\n`;
    expect(readEntryField(raw, "Hold")).toBeUndefined();
    expect(readEntryField(raw, "Id")).toBe("12345678");
    expect(writeEntryFields(raw, { Created: "2026-12-16" })).toContain(fence);
    const unstamped = `## Errand\n\n### **A**\n\nExample:\n\n${fence}\n`;
    expect(parsed(unstamped).map(entry => entry.id)).toEqual([undefined]);
  });

  it("starts no section or entry at a fenced heading", () => {
    const example = "```markdown\n### **Example**\n## Work Unit\n```";
    const content = `## Errand\n\n### **A**\n- _Id:_ \`12345678\`\n\n${example}\n\n### **B**\n- _Id:_ \`87654321\`\n`;
    const entries = parsed(content);
    expect(entries.map(entry => [entry.id, entry.section])).toEqual([["12345678", "Errand"], ["87654321", "Errand"]]);
    expect(entries[0]?.bytes).toContain(example);
  });

  it("reads no memory header from a fenced example", () => {
    const example = "```\n**Example:**\n_Remove when: example._\n_Id:_ `aaaaaaaa`\n```";
    const content = `## Memories\n\n**A:**\n_Remove when: done._\n_Id:_ \`12345678\`\n\n${example}\n`;
    expect(parsed(content, "personal/working-memory").map(entry => entry.id)).toEqual(["12345678"]);
  });

  it("reads a fence with no closing line as ordinary text", () => {
    const content = "## Errand\n\n### **A**\n- _Id:_ `12345678`\n\n```\nnot closed\n\n### **B**\n- _Id:_ `87654321`\n";
    expect(parsed(content).map(entry => entry.id)).toEqual(["12345678", "87654321"]);
  });
});

describe("one mask for every reader and writer", () => {
  it("covers a legacy capture's whole entry in its digest, past a fenced section heading", () => {
    const content = "## Errand\n\n### **Cap**\n\nExample:\n\n```\n## Work Unit\n```\n\nOriginal prose.\n";
    const original = inboxEntrySourceDigest(content, "Cap");
    const edited = content.replace("Original prose.", "Edited prose.");
    expect(inboxEntrySourceDigest(edited, "Cap")).not.toBe(original);
    expect(legacyInboxEntryDigest(edited, "Cap", original)).not.toBe(original);
  });

  it.each(["## Work Unit", "---"])("appends a routed entry after an entry whose fence holds %s", (line) => {
    const content = `## Errand\n\n### **A**\n- _Id:_ \`12345678\`\n\n\`\`\`\n${line}\n\`\`\`\n`;
    const appended = appendEntry(content, "Errand", "### **B**\n- _Id:_ `87654321`");
    expect(parsed(appended).map(entry => [entry.id, entry.section])).toEqual([["12345678", "Errand"], ["87654321", "Errand"]]);
  });

  describe("a comment opener inside a fence", () => {
    const fence = "```\n<!-- not a comment\n```";

    it("leaves an identity stamped after the fence readable", () => {
      const content = `## Errand\n\n### **A**\n\n${fence}\n\n- _Hold:_ \`true\`\n\nBody\n`;
      const stamped = stampEntryIds(content, PERSONAL, () => 0.5);
      expect(parsed(stamped)).toMatchObject([{ id: "80000000", fields: { Hold: "true" } }]);
      expect(stamped).toContain(fence);
    });

    it("lets a field after the fence be cleared", () => {
      const raw = `### **A**\n- _Id:_ \`12345678\`\n\n${fence}\n\n- _Hold:_ \`true\`\n\nProse`;
      const rewritten = writeEntryFields(raw, { Hold: undefined });
      expect(readEntryField(rewritten, "Hold")).toBeUndefined();
      expect(rewritten.match(/_Id:_/gu)).toHaveLength(1);
      expect(rewritten).toContain(fence);
    });

    it("keeps the entry whole up to a comment after the fence", () => {
      const content = "## Errand\n\n### **A**\n- _Id:_ `12345678`\n\n```\n- _Hold:_ `true`\n<!--\n```\n\n<!-- footer -->\n";
      const [entry] = parsed(content);
      expect(entry?.fields.Hold).toBeUndefined();
      expect(entry?.bytes).toContain("<!--\n```");
    });
  });
});

describe("rewriting keeps each field's place in the structure", () => {
  it.each([" ", "  ", "   "])("keeps an identity indented by %j readable when a field is added before it", (indent) => {
    const raw = `### **A**\n${indent}- _Id:_ \`12345678\`\n\nProse`;
    expect(readEntryField(writeEntryFields(raw, { Created: "2026-12-16" }), "Id")).toBe("12345678");
  });

  it.each([{ Created: "2026-12-16" }, { Shapes: "Section 3" }])("moves a field's nested items with it when writing %j", (changes) => {
    const raw = "### **A**\n- _Id:_ `12345678`\n\nProse.\n\n- _Shapes:_ Section 2\n  - _Hold:_ `true`";
    const rewritten = writeEntryFields(raw, changes);
    expect(readEntryField(rewritten, "Hold")).toBeUndefined();
    expect(rewritten).toContain("  - _Hold:_ `true`");
  });

  it("keeps a cleared field's nested items nested", () => {
    const raw = "### **A**\n- _Id:_ `12345678`\n\nProse.\n\n- _Hold:_ `true`\n  - _Remind:_ `true`";
    const rewritten = writeEntryFields(raw, { Hold: undefined });
    expect(readEntryField(rewritten, "Hold")).toBeUndefined();
    expect(readEntryField(rewritten, "Remind")).toBeUndefined();
    expect(rewritten).toContain("  - _Remind:_ `true`");
  });

  it("keeps nested items nested when every field is cleared, and a later write adopts none of them", () => {
    const raw = "### **A**\n- _Id:_ `12345678`\n- _Hold:_ `true`\n  - _Remind:_ `true`\n\nProse";
    const cleared = writeEntryFields(raw, Object.fromEntries(ENTRY_FIELDS.map((field) => [field, undefined])));
    expect(["Id", "Hold", "Remind"].map((field) => readEntryField(cleared, field))).toEqual([undefined, undefined, undefined]);
    const restored = writeEntryFields(cleared, { Id: "12345678" });
    expect(readEntryField(restored, "Remind")).toBeUndefined();
    expect(restored).toContain("  - _Remind:_ `true`");
  });

  it("writes the routed origin after the identity's whole item", () => {
    const raw = "### **A**\n- _Id:_ `c2ed5f9f`\n\n  the rest of a cut value`\n\n- _Decision:_ prose";
    const routed = writeRoutedFrom(raw, "personal");
    expect(routed).toContain("- _Id:_ `c2ed5f9f`\n\n  the rest of a cut value`\n- _Routed from:_ personal\n");
  });

  it("keeps the indented text stored under an identity with it", () => {
    const raw = "### **A**\n- _Created:_ `2026-12-08`\n- _Id:_ `c2ed5f9f`\n\n  the rest of a cut value`\n\n- _Decision:_ prose";
    const rewritten = writeEntryFields(raw, { Hold: "true" });
    expect(readEntryField(rewritten, "Id")).toBe("c2ed5f9f");
    expect(rewritten).toContain("- _Id:_ `c2ed5f9f`\n\n  the rest of a cut value`");
  });
});

describe("stamping leaves a new identity readable", () => {
  it.each([" ", "\t"])("places it after a line indented by %j below the heading", (lead) => {
    const content = `## Errand\n\n### **Title**\n${lead}Example.\n`;
    const stamped = stampEntryIds(content, PERSONAL, () => 0.5);
    expect(parsed(stamped).map(entry => entry.id)).toEqual(["80000000"]);
    expect(stampEntryIds(stamped, PERSONAL, () => { throw new Error("must not draw"); })).toBe(stamped);
  });

  it("places it after the last field holding a value, not after field-shaped prose or an unmanaged memory line", () => {
    const content = "## Errand\n\n### **A**\n- _Created:_ `2026-12-16`\n- _Hold:_ `true` is an example.\n  - why\n\nBody\n";
    expect(stampEntryIds(content, PERSONAL, () => 0.5)).toContain("- _Created:_ `2026-12-16`\n- _Id:_ `80000000`\n- _Hold:_");
    const memory = "## Memories\n\n**A:**\n_Remove when: done._\n_Extra:_ prose\n\nBody\n";
    expect(stampEntryIds(memory, ENTRY_CONFIGS["personal/working-memory"], () => 0.5)).toContain("_Remove when: done._\n_Id:_ `80000000`\n_Extra:_");
  });
});

describe("reading the list's structure", () => {
  it("keeps the list open across a heading inside an item", () => {
    const content = "## Errand\n\n### **A**\n- Example\n  #### Subheading\n  - _Id:_ `aaaaaaaa`\n- _Id:_ `12345678`\n";
    expect(parsed(content).map(entry => entry.id)).toEqual(["12345678"]);
  });

  it.each(["- _WU_Target:_ `unit` (planned)", "- `WU_Target: unit` (provisional)"])("reads a commitment hint after a backticked target: %s", (line) => {
    expect(readEntryField(`### **A**\n${line}\n`, "WU_Target")).toBe("unit");
  });

  it.each(["- ", " - "])("reads a backticked target that prose follows as prose, with the marker %j", (marker) => {
    expect(readEntryField(`### **A**\n${marker}_WU_Target:_ \`unit\` is an example.\n`, "WU_Target")).toBeUndefined();
  });
});

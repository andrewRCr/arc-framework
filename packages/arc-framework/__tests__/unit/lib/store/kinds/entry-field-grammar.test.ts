/** where an entry's descriptor fields sit: every reader, the writer and identity stamping share one grammar */
import { describe, expect, it } from "vitest";
import { stampEntryIds } from "../../../../../src/lib/store/concurrency/stamp.js";
import { ENTRY_CONFIGS } from "../../../../../src/lib/store/kinds/entry-configs.js";
import { readEntryField, writeEntryFields } from "../../../../../src/lib/store/kinds/entry-fields.js";
import { parseEntryList } from "../../../../../src/lib/store/kinds/entry-list.js";
import { parsePersonalInboxEntries } from "../../../../../src/lib/store/kinds/personal-inbox.js";
import { managedFlagIsTrue } from "../../../../../src/lib/session-init/managed-field.js";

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

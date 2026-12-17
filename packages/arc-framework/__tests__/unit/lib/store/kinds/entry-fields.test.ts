import { describe, expect, it } from "vitest";
import { readEntryField, writeEntryFields, readRemovalTrigger, writeRemovalTrigger, entryVersion, writeRoutedFrom, targetNamedByLine } from "../../../../../src/lib/store/kinds/entry-fields.js";
import { entryStructure, maskComments } from "../../../../../src/lib/store/concurrency/entries.js";
import { parseEntryList } from "../../../../../src/lib/store/kinds/entry-list.js";
import { ENTRY_CONFIGS } from "../../../../../src/lib/store/kinds/entry-configs.js";
import { stampEntryIds } from "../../../../../src/lib/store/concurrency/stamp.js";

const MALFORMED = /The entry is malformed, so no field is written/u;

describe("shared entry fields", () => {
  it("reads the older backticked target spelling and rewrites the written fields in place", () => {
    const raw = '### **Title**\n\n- `WU_Target: unit (planned)`\n- _Shapes:_ Section 2\n- _Why:_ prose\n';
    expect(readEntryField(raw, "WU_Target")).toBe("unit (planned)");
    expect(readEntryField(raw, "Shapes")).toBe("Section 2");
    expect(writeEntryFields(raw, { Created: "2026-01-01", WU_Target: "unit", Shapes: "Section 2" }))
      .toBe('### **Title**\n\n- _WU_Target:_ `unit`\n- _Shapes:_ `Section 2`\n- _Created:_ `2026-01-01`\n- _Why:_ prose\n');
  });
  it("reads the managed target field from its backticked value, and a target line outside any entry in any spelling", () => {
    expect(readEntryField("### **Title**\n\n- _WU_Target:_ `unit (planned)`\n", "WU_Target")).toBe("unit (planned)");
    expect(entryStructure("### **Title**\n\n- _WU_Target:_ unit (planned)\n").problem).toMatch(/is not a WU_Target field ARC writes/u);
    expect(targetNamedByLine("- _WU_Target:_ unit")).toBe("unit");
    expect(targetNamedByLine("- _WU_Target:_ `unit (provisional)`")).toBe("unit");
    expect(targetNamedByLine("- _WU_Target:_ TBD")).toBeUndefined();
    expect(targetNamedByLine("- _WU_Target:_ ")).toBeUndefined();
    expect(targetNamedByLine("- _WU_Target:_ unit `note`")).toBeUndefined();
  });
  it("reads wrapped triggers in either delimiter and writes the canonical trigger", () => {
    for (const delimiter of ["_", "*"]) expect(readRemovalTrigger(`${delimiter}Remove when: the first\nand last line.${delimiter}\nbody`)).toBe("the first\nand last line.");
    expect(writeRemovalTrigger("done")).toBe("_Remove when: done._");
  });
  it("versions exactly the entry bytes and section", () => {
    const entry = { section: "Inbox", bytes: "### **A**" };
    expect(entryVersion(entry)).toMatch(/^v1:[0-9a-f]{16}$/u);
    expect(entryVersion(entry)).toBe(entryVersion({ ...entry }));
    expect(entryVersion(entry)).not.toBe(entryVersion({ ...entry, section: "Other" }));
    expect(entryVersion(entry)).not.toBe(entryVersion({ ...entry, bytes: entry.bytes + " " }));
  });
  it("places a replaceable origin immediately after the identity", () => {
    const raw = '### **A**\n- _Id:_ `12345678`\n\nProse';
    const stamped = writeRoutedFrom(raw, "personal (andrew), Work Unit");
    expect(stamped).toContain('- _Id:_ `12345678`\n- _Routed from:_ personal (andrew), Work Unit\n');
    expect(writeRoutedFrom(stamped)).toBe(raw);
  });
  it.each(["\n", "\r\n"])("keeps commented field examples opaque with %j endings", (newline) => {
    const comment = ["<!--", '- _Id:_ `deadbeef`', '- _Shapes:_ `Example decision`', "-->"].join(newline);
    const raw = ['### **Title**', '- _Id:_ `12345678`', '- _Shapes:_ `Actual decision`', "", comment, "Actual prose"].join(newline);
    const rewritten = writeEntryFields(raw, { Created: "2026-02-01" });
    expect(readEntryField(rewritten, "Id")).toBe("12345678");
    expect(readEntryField(rewritten, "Shapes")).toBe("Actual decision");
    expect(rewritten).toContain(comment);
    expect(rewritten).toContain("Actual prose");
  });
  it.each(["\n", "\r\n"])("refuses to write an entry whose identity line carries a comment, with %j endings", (newline) => {
    const raw = ['### **Title**', "- _Id:_ `12345678` <!-- Keep this example: _Id:_ `deadbeef` -->", "", "Actual prose"].join(newline);
    expect(() => writeEntryFields(raw, { Created: "2026-02-01" })).toThrow(MALFORMED);
  });
  it("retains opaque routing examples in the body when replacing an origin", () => {
    const comment = '<!--\n- _Id:_ `deadbeef`\n- _Routed from:_ example\n-->';
    const raw = `### **Title**\n- _Id:_ \`12345678\`\n- _Routed from:_ previous\n\n${comment}\n\nProse`;
    const rewritten = writeRoutedFrom(raw, "project");
    expect(rewritten).toContain(comment);
    expect(maskComments(rewritten)).toContain('- _Id:_ `12345678`\n- _Routed from:_ project\n');
    expect(maskComments(rewritten)).not.toContain("previous");
  });
  it("removes the routing origin's whole line, a comment on it included", () => {
    const raw = "### **Title**\n- _Id:_ `12345678`\n- _Routed from:_ previous <!-- Keep this routing explanation -->\n\nProse";
    expect(writeRoutedFrom(raw)).toBe("### **Title**\n- _Id:_ `12345678`\n\nProse");
  });
  it("retains the complete opaque tail of an unclosed comment", () => {
    const comment = "<!--\nAn unfinished example\n\n";
    const raw = `### **Title**\n- _Id:_ \`12345678\`\n${comment}`;
    expect(writeEntryFields(raw, { Created: "2026-02-01" })).toContain(comment);
  });
  it.each(["\n", "\r\n"].flatMap(newline => [
    ["<!--", "", '- _Id:_ `deadbeef`', "-->"],
    ["<!--", "Keep the heading note.", "-->"],
    ["<!--", "First heading note.", "--> <!--", "Last heading note.", "-->"],
  ].map(lines => ({ newline, comment: lines.join(newline) }))))(
    "refuses to write an entry whose heading opens a comment across lines above its fields: $comment", ({ newline, comment }) => {
      const raw = [`### **Title** ${comment}`, '- _Id:_ `12345678`', "", "Actual prose"].join(newline);
      expect(parseEntryList(`## Errand${newline}${newline}${raw}${newline}`, "personal/inbox").success).toBe(false);
      expect(() => writeEntryFields(raw, { Created: "2026-02-01" })).toThrow(MALFORMED);
    });
  it.each(["\n", "\r\n"].flatMap(newline => ["next-line", "blank-line", "interleaved"].map(layout => ({ newline, layout }))))(
    "refuses to write an entry whose fields follow a comment block under its heading, with $layout notes", ({ newline, layout }) => {
      const first = ["<!--", "First heading note.", "-->"].join(newline);
      const second = ["<!--", "Second entry note.", "-->"].join(newline);
      const between = layout === "blank-line" ? [""] : layout === "interleaved" ? ['- _Created:_ `2026-01-01`'] : [];
      const raw = [`### **Title** ${first}`, ...between, second, '- _Id:_ `12345678`'].join(newline);
      expect(parseEntryList(`## Errand${newline}${raw}${newline}`, "personal/inbox").success).toBe(false);
      expect(() => writeEntryFields(raw, { Id: "12345678", Created: "2026-02-01" })).toThrow(MALFORMED);
    });
});

it("replaces an identity it writes and leaves the lines of fields it does not write alone", () => {
  const raw = '### **A**\n- _Id:_ `11111111`\n- `WU_Target: first`\n\nProse';
  const canonical = writeEntryFields(raw, { Created: "2026-02-01" });
  expect(canonical).toBe('### **A**\n- _Created:_ `2026-02-01`\n- _Id:_ `11111111`\n- `WU_Target: first`\n\nProse');
  expect(readEntryField(writeEntryFields(raw, { Id: "33333333" }), "Id")).toBe("33333333");
  for (const repeated of ['### **A**\n- _Id:_ `11111111`\n- _Id:_ `22222222`\n\nProse', '### **A**\nIdentity: _Id:_ `11111111`\n- _Id:_ `22222222`\n\nProse']) {
    expect(() => writeEntryFields(repeated, {})).toThrow(MALFORMED);
  }
});

describe("managed fields named in prose", () => {
  const prose = "- _Why:_ an insert quoting the `_Id:_` field mid-sentence, beside `_Created:_` and\n  `_Cites:_` on a wrapped line";

  it("reads a managed field only from a line that starts with it", () => {
    for (const field of ["Id", "Created", "Cites"]) expect(readEntryField(`### **A**\n\n${prose}\n`, field)).toBeUndefined();
    expect(readEntryField("### **A**\n- _Created:_ `2026-01-01`\n", "Created")).toBe("2026-01-01");
    expect(readEntryField("**A:**\n_Remove when: done._\n_Id:_ `12345678`\n\nBody.", "Id", "field-header")).toBe("12345678");
  });

  it("parses and rewrites an entry whose prose names a field before its bullet", () => {
    const raw = `### **A**\n\n${prose}\n- _Id:_ \`12345678\`\n- _Created:_ \`2026-01-01\``;
    expect(parseEntryList(`## Inbound\n${raw}\n`, "work-item/inbound")).toMatchObject({ success: true,
      data: { entries: [{ id: "12345678", fields: { Created: "2026-01-01" } }] } });
    const rewritten = writeEntryFields(raw, { Created: "2026-02-01" });
    expect(readEntryField(rewritten, "Id")).toBe("12345678");
    expect(rewritten).toContain(prose);
  });

  it.each(["-  _Id:_ `12345678`", "-\t_Hold:_ `true`"])("finds an entry malformed when a field's bullet is spaced as ARC never writes it: %j", (line) => {
    const content = `## Errand\n\n### **Entry**\n\n${line}\n`;
    expect(parseEntryList(content, "personal/inbox").success).toBe(false);
    expect(stampEntryIds(content, ENTRY_CONFIGS["personal/inbox"], () => 0.5)).toBe(content);
  });

  it("reads a wrapped memory title that starts a line with a field as title text, and a prose line that does as malformed", () => {
    const memory = "## Memories\n\n**A memory whose title wraps where\n_Id:_ `aaaaaaaa` is cited:**\n_Remove when: done._\n_Id:_ `12345678`\n\nBody.\n";
    expect(parseEntryList(memory, "personal/working-memory")).toMatchObject({ success: true, data: { entries: [{ id: "12345678" }] } });
    const heading = "## Errand\n\n### **Current**\n\nSee the earlier entry where\n_Id:_ `aaaaaaaa` is the example.\n\n- _Id:_ `12345678`\n";
    expect(parseEntryList(heading, "personal/inbox").success).toBe(false);
    const whole = "## Errand\n\n### **Current**\n\n- _Observation:_ The older entry with\n  _Id:_ `aaaaaaaa`\n  describes the error.\n\n- _Id:_ `12345678`\n";
    expect(parseEntryList(whole, "personal/inbox").success).toBe(false);
  });

  it("finds a field whose value sits alone on the next indented line malformed, and stamps no identity", () => {
    const content = "## Errand\n\n### **Current**\n\n- _Id:_\n  `12345678`\n- _Hold:_\n  `true`\n\nBody.\n";
    expect(parseEntryList(content, "personal/inbox").success).toBe(false);
    expect(stampEntryIds(content, ENTRY_CONFIGS["personal/inbox"], () => 0.5)).toBe(content);
  });

  it("refuses to write an entry holding field examples nested under a descriptor", () => {
    const raw = "### **Current**\n\n- _Observation:_ Example for a different unit\n  - _WU_Target:_ `other`\n  - _Hold:_ `true`\n- _WU_Target:_ `real`\n- _Id:_ `12345678`";
    expect(() => writeEntryFields(raw, { Created: "2026-12-15" })).toThrow(MALFORMED);
  });

  it("keeps a comment terminator that shares a line with a field-shaped bullet", () => {
    const raw = "### **A**\n- _Id:_ `12345678`\n\n<!-- keep\n--> - _Hold:_ `true`\n\nImportant prose.";
    const rewritten = writeEntryFields(raw, { Created: "2026-12-15" });
    expect(rewritten).toContain("--> - _Hold:_ `true`");
    const parsed = parseEntryList(`## Errand\n\n${rewritten}\n\n## Work Unit\n\n### **B**\n- _Id:_ \`87654321\`\n`, "personal/inbox");
    expect(parsed).toMatchObject({ success: true, data: { entries: [{ id: "12345678" }, { id: "87654321" }] } });
  });
});

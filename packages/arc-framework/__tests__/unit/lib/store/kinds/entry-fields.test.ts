import { describe, expect, it } from "vitest";
import { readEntryField, writeEntryFields, readRemovalTrigger, writeRemovalTrigger, entryVersion, writeRoutedFrom, targetNamedByLine } from "../../../../../src/lib/store/kinds/entry-fields.js";
import { maskComments } from "../../../../../src/lib/store/concurrency/entries.js";
import { parseEntryList } from "../../../../../src/lib/store/kinds/entry-list.js";
import { ENTRY_CONFIGS } from "../../../../../src/lib/store/kinds/entry-configs.js";
import { stampEntryIds } from "../../../../../src/lib/store/concurrency/stamp.js";

describe("shared entry fields", () => {
  it("reads legacy spellings and writes a leading managed group", () => {
    const raw = '### **Title**\n\n- WU_Target: unit (planned)\n- _Shapes:_ Section 2\n- _Why:_ prose\n';
    expect(readEntryField(raw, "WU_Target")).toBe("unit (planned)");
    expect(readEntryField(raw, "Shapes")).toBe("Section 2");
    expect(writeEntryFields(raw, { Created: "2026-01-01", WU_Target: "unit", Shapes: "Section 2" }))
      .toBe('### **Title**\n\n- _WU_Target:_ `unit`\n- _Shapes:_ `Section 2`\n- _Created:_ `2026-01-01`\n\n- _Why:_ prose');
  });
  it("reads the managed target field whether or not its value is backticked", () => {
    expect(readEntryField("### **Title**\n\n- _WU_Target:_ unit (planned)\n", "WU_Target")).toBe("unit (planned)");
    expect(targetNamedByLine("- _WU_Target:_ unit")).toBe("unit");
    expect(targetNamedByLine("- _WU_Target:_ `unit (provisional)`")).toBe("unit");
    expect(targetNamedByLine("- _WU_Target:_ TBD")).toBeUndefined();
    expect(targetNamedByLine("- _WU_Target:_ ")).toBeUndefined();
    expect(targetNamedByLine("- _WU_Target:_ unit `note`")).toBeUndefined();
    expect(readEntryField("### **Title**\n\n- _WU_Target:_ ``\n", "WU_Target")).toBe("");
  });
  it("reads wrapped triggers in either delimiter and writes the canonical trigger", () => {
    for (const delimiter of ["_", "*"]) expect(readRemovalTrigger(`${delimiter}Remove when: the first\nand last line.${delimiter}\nbody`)).toBe("the first\nand last line.");
    expect(writeRemovalTrigger("done")).toBe("_Remove when: done._");
  });
  it.each(["\r", "\u2028", "\u2029"])("starts no identity or trigger after %j inside a line", (at) => {
    const raw = `### **Title**\n\nProse${at}- _Id:_ \`deadbeef\`\n- _Id:_ \`12345678\``, trigger = `**Title:**\nProse${at}_Remove when: never._`;
    expect(readEntryField(raw, "Id")).toBe("12345678");
    expect(writeRoutedFrom(raw, "project")).toBe(`${raw}\n- _Routed from:_ project`);
    expect(readRemovalTrigger(trigger)).toBeUndefined();
    expect(readRemovalTrigger(`${trigger}\n_Remove when: done._`)).toBe("done.");
    expect(readRemovalTrigger(`_Remove when:_ later${at}on`)).toBe(`later${at}on`);
  });
  it("reads an identity and both trigger forms with CRLF line ends", () => {
    expect(readEntryField("### **Title**\r\n- _Id:_ `12345678`\r\n\r\nProse", "Id")).toBe("12345678");
    expect(writeRoutedFrom("### **Title**\r\n- _Id:_ `12345678`\r\n\r\nProse", "project")).toBe("### **Title**\r\n- _Id:_ `12345678`\r\n- _Routed from:_ project\r\n\r\nProse");
    for (const line of ["_Remove when: done._", "_Remove when:_ done."]) expect(readRemovalTrigger(`**Title:**\r\n${line}\r\n\r\nProse`)).toBe("done.");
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
    expect(readEntryField(maskComments(rewritten), "Id")).toBe("12345678");
    expect(readEntryField(maskComments(rewritten), "Shapes")).toBe("Actual decision");
    expect(rewritten).toContain(comment);
    expect(rewritten).toContain("Actual prose");
  });
  it.each(["\n", "\r\n"])("retains inline comment bytes while replacing visible fields with %j endings", (newline) => {
    const comment = "<!-- Keep this example: _Id:_ `deadbeef` -->";
    const raw = ['### **Title**', `- _Id:_ \`12345678\` ${comment}`, "", "Actual prose"].join(newline);
    const rewritten = writeEntryFields(raw, { Created: "2026-02-01" });
    expect(rewritten).toContain(comment);
    expect(readEntryField(maskComments(rewritten), "Id")).toBe("12345678");
  });
  it("retains opaque routing examples when replacing an origin", () => {
    const comment = '<!--\n- _Id:_ `deadbeef`\n- _Routed from:_ example\n-->';
    const raw = `### **Title**\n${comment}\n- _Id:_ \`12345678\`\n- _Routed from:_ previous\n\nProse`;
    const rewritten = writeRoutedFrom(raw, "project");
    expect(rewritten).toContain(comment);
    expect(maskComments(rewritten)).toContain('- _Id:_ `12345678`\n- _Routed from:_ project\n');
    expect(maskComments(rewritten)).not.toContain("previous");
  });
  it("retains an inline comment when removing the visible origin", () => {
    const comment = "<!-- Keep this routing explanation -->";
    const raw = `### **Title**\n- _Id:_ \`12345678\`\n- _Routed from:_ previous ${comment}\n\nProse`;
    const rewritten = writeRoutedFrom(raw);
    expect(rewritten).toContain(comment);
    expect(maskComments(rewritten)).not.toContain("Routed from");
  });
  it.each(["\n", "\r\n"])("replaces or removes a wrapped origin whole with %j endings", (newline) => {
    const raw = ["### **Title**", "- _Id:_ `12345678`", "- _Routed from:_ `USER-INBOX`, housekeep drain", "  (2026-10-24); captured", "  at review.", "", "- _Observation:_ prose"].join(newline);
    const kept = ["### **Title**", "- _Id:_ `12345678`", "", "- _Observation:_ prose"].join(newline);
    expect(writeRoutedFrom(raw)).toBe(kept);
    expect(writeRoutedFrom(raw, "project")).toBe(kept.replace("`12345678`", `\`12345678\`${newline}- _Routed from:_ project`));
  });
  it("retains inline comments on every line of a removed wrapped origin", () => {
    const raw = "### **Title**\n- _Id:_ `12345678`\n- _Routed from:_ previous <!-- First -->\n  drain <!-- Second -->\n\nProse";
    const rewritten = writeRoutedFrom(raw);
    expect(rewritten).toContain("<!-- First -->");
    expect(rewritten).toContain("<!-- Second -->");
    expect(maskComments(rewritten)).not.toMatch(/previous|drain/u);
  });
  it.each(["\n", "\r\n"].flatMap(newline => ["Routed from", "Shapes"].map(field => ({ newline, field }))))(
    "keeps a comment whole when it spans the lines of a wrapped $field with $newline endings", ({ newline, field }) => {
      const comment = ["<!-- note", "  ends -->"].join(newline);
      const raw = ["### **Title**", "- _Id:_ `12345678`", `- _${field}:_ previous ${comment} drain`, "  tail", "", "- _Observation:_ prose"].join(newline);
      const rewritten = field === "Shapes" ? writeEntryFields(raw, { Shapes: undefined }) : writeRoutedFrom(raw);
      expect(rewritten).toContain(comment);
      expect(maskComments(rewritten)).toContain("- _Observation:_ prose");
      expect(maskComments(rewritten)).not.toMatch(/previous|drain|tail/u);
      expect(rewritten.replaceAll(newline, "")).not.toMatch(/[\r\n]/u);
    });
  it("retains the complete opaque tail of an unclosed comment", () => {
    const comment = "<!--\nAn unfinished example\n\n";
    const raw = `### **Title**\n- _Id:_ \`12345678\`\n${comment}`;
    expect(writeEntryFields(raw, { Created: "2026-02-01" })).toContain(comment);
  });
  it.each(["\n", "\r\n"])("keeps identity visible beside a heading-spanning comment with %j endings", (newline) => {
    const comment = ["<!--", "", '- _Id:_ `deadbeef`', "-->"].join(newline);
    const raw = [`### **Title** ${comment}`, '- _Id:_ `12345678`', "", "Actual prose"].join(newline);
    const rewritten = writeEntryFields(raw, { Created: "2026-02-01" });
    expect(readEntryField(maskComments(rewritten), "Id")).toBe("12345678");
    expect(readEntryField(maskComments(rewritten), "Created")).toBe("2026-02-01");
    expect(rewritten).toContain(comment);
    expect(rewritten).toContain("Actual prose");
  });
  it.each(["\n", "\r\n"].flatMap(newline => [
    ["<!--", "Keep the heading note.", "-->"],
    ["<!--", "First heading note.", "--> <!--", "Last heading note.", "-->"],
  ].map(lines => ({ newline, comment: lines.join(newline) }))))(
    "keeps a closed heading comment entry-owned without following prose: $comment", ({ newline, comment }) => {
      const rewritten = writeEntryFields([`### **Title** ${comment}`, '- _Id:_ `12345678`'].join(newline), { Created: "2026-02-01" });
      const parsed = parseEntryList(`## Errand${newline}${newline}${rewritten}${newline}`, "personal/inbox");
      expect(parsed).toMatchObject({ success: true, data: { entries: [{ id: "12345678", bytes: expect.stringContaining(comment),
        fields: { Created: "2026-02-01" } }] } });
    });
  it.each(["\n", "\r\n"].flatMap(newline => ["next-line", "blank-line", "interleaved"].flatMap(layout =>
    ["once", "replacement"].map(passes => ({ newline, layout, passes, ending: newline === "\n" ? "LF" : "CRLF" }))))) (
    "keeps field-group comments entry-owned across $layout notes and $passes writes with $ending endings", ({ newline, layout, passes }) => {
      const first = ["<!--", "First heading note.", "-->"].join(newline);
      const second = ["<!--", "Second entry note.", "-->"].join(newline);
      const between = layout === "blank-line" ? [""] : layout === "interleaved" ? ['- _Created:_ `2026-01-01`'] : [];
      const raw = [`### **Title** ${first}`, ...between, second, '- _Id:_ `12345678`'].join(newline);
      const original = parseEntryList(`## Errand${newline}${raw}${newline}`, "personal/inbox");
      expect(original).toMatchObject({ success: true, data: { entries: [{ id: "12345678", bytes: expect.stringContaining(second) }] } });
      const source = passes === "once" ? raw : writeEntryFields(raw, { Id: undefined, Created: undefined });
      const rewritten = writeEntryFields(source, { Id: "12345678", Created: "2026-02-01" });
      const parsed = parseEntryList(`## Errand${newline}${rewritten}${newline}`, "personal/inbox");
      expect(parsed).toMatchObject({ success: true, data: { entries: [{ id: "12345678", bytes: expect.stringContaining(second),
        fields: { Created: "2026-02-01" } }] } });
      if (!parsed.success) throw new Error(parsed.error);
      expect(parsed.data.entries[0]?.bytes).toContain(first);
    });
});


it("preserves first-field parsing semantics while allowing an explicit identity replacement", () => {
  const raw = '### **A**\n- _Id:_ `11111111`\n- _Id:_ `22222222`\n- WU_Target: first\n- WU_Target: second\n\nProse';
  const canonical = writeEntryFields(raw, { Created: "2026-02-01" });
  expect(readEntryField(canonical, "Id")).toBe("11111111");
  expect(readEntryField(canonical, "WU_Target")).toBe("first");
  expect(canonical).not.toContain("22222222");
  const prose = '### **A**\nIdentity: _Id:_ `11111111`\n- _Id:_ `22222222`\n\nProse';
  expect(readEntryField(writeEntryFields(prose, {}), "Id")).toBe("22222222");
  expect(writeEntryFields(prose, {})).toContain("Identity: _Id:_ `11111111`");
  expect(readEntryField(writeEntryFields(raw, { Id: "33333333" }), "Id")).toBe("33333333");
});

describe("managed fields named in prose", () => {
  const prose = "- _Why:_ an insert quoting the `_Id:_` field mid-sentence, beside `_Created:_` and\n  `_Cites:_` on a wrapped line";

  it("reads a managed field only from a line that starts with it", () => {
    for (const field of ["Id", "Created", "Cites"]) expect(readEntryField(`### **A**\n\n${prose}\n`, field)).toBeUndefined();
    expect(readEntryField("### **A**\n- _Created:_ `2026-01-01`\n", "Created")).toBe("2026-01-01");
    expect(readEntryField("**A:**\n_Remove when: done._\n_Id:_ `12345678`\n\nBody.", "Id")).toBe("12345678");
  });

  it("parses and rewrites an entry whose prose names a field before its bullet", () => {
    const raw = `### **A**\n\n${prose}\n- _Id:_ \`12345678\`\n- _Created:_ \`2026-01-01\``;
    expect(parseEntryList(`## Inbound\n${raw}\n`, "work-item/inbound")).toMatchObject({ success: true,
      data: { entries: [{ id: "12345678", fields: { Created: "2026-01-01" } }] } });
    const rewritten = writeEntryFields(raw, { Created: "2026-02-01" });
    expect(readEntryField(rewritten, "Id")).toBe("12345678");
    expect(rewritten).toContain(prose);
  });

  it("reads a field on its own line whatever the bullet's spacing, and keeps one identity through stamping and rewriting", () => {
    const content = "## Errand\n\n### **Entry**\n\n-  _Id:_ `12345678`\n-\t_Hold:_ `true`\n";
    expect(parseEntryList(content, "personal/inbox")).toMatchObject({ success: true,
      data: { entries: [{ id: "12345678", fields: { Hold: "true" } }] } });
    expect(stampEntryIds(content, ENTRY_CONFIGS["personal/inbox"], () => 0.5)).toBe(content);
    const rewritten = writeEntryFields(content.slice("## Errand\n\n".length), { Created: "2026-02-01" });
    expect(rewritten.match(/_Id:_/gu)).toHaveLength(1);
    expect(readEntryField(rewritten, "Id")).toBe("12345678");
    expect(readEntryField(rewritten, "Hold")).toBe("true");
  });

  it("leaves a wrapped prose line that starts with a field as prose, in a heading entry and in a memory", () => {
    const heading = "## Errand\n\n### **Current**\n\nSee the earlier entry where\n_Id:_ `aaaaaaaa` is the example.\n\n- _Id:_ `12345678`\n";
    expect(parseEntryList(heading, "personal/inbox")).toMatchObject({ success: true, data: { entries: [{ id: "12345678" }] } });
    const memory = "## Memories\n\n**A memory whose title wraps where\n_Id:_ `aaaaaaaa` is cited:**\n_Remove when: done._\n_Id:_ `12345678`\n\nBody.\n";
    expect(parseEntryList(memory, "personal/working-memory")).toMatchObject({ success: true, data: { entries: [{ id: "12345678" }] } });
    const whole = "## Errand\n\n### **Current**\n\n- _Observation:_ The older entry with\n  _Id:_ `aaaaaaaa`\n  describes the error.\n\n- _Id:_ `12345678`\n";
    expect(parseEntryList(whole, "personal/inbox")).toMatchObject({ success: true, data: { entries: [{ id: "12345678" }] } });
  });

  it("reads a field whose value sits alone on the next indented line, and stamps no second identity", () => {
    const content = "## Errand\n\n### **Current**\n\n- _Id:_\n  `12345678`\n- _Hold:_\n  `true`\n\nBody.\n";
    expect(parseEntryList(content, "personal/inbox")).toMatchObject({ success: true,
      data: { entries: [{ id: "12345678", fields: { Hold: "true" } }] } });
    expect(stampEntryIds(content, ENTRY_CONFIGS["personal/inbox"], () => 0.5)).toBe(content);
  });

  it("keeps nested field examples out of the managed group when rewriting", () => {
    const raw = "### **Current**\n\n- _Observation:_ Example for a different unit\n  - _WU_Target:_ `other`\n  - _Hold:_ `true`\n- _WU_Target:_ `real`\n- _Id:_ `12345678`";
    const rewritten = writeEntryFields(raw, { Created: "2026-12-15" });
    expect(readEntryField(rewritten, "WU_Target")).toBe("real");
    expect(readEntryField(rewritten, "Hold")).toBeUndefined();
    expect(rewritten).toContain("  - _WU_Target:_ `other`\n  - _Hold:_ `true`");
  });

  it("keeps a comment terminator that shares a line with a field-shaped bullet", () => {
    const raw = "### **A**\n- _Id:_ `12345678`\n\n<!-- keep\n--> - _Hold:_ `true`\n\nImportant prose.";
    const rewritten = writeEntryFields(raw, { Created: "2026-12-15" });
    expect(rewritten).toContain("--> - _Hold:_ `true`");
    const parsed = parseEntryList(`## Errand\n\n${rewritten}\n\n## Work Unit\n\n### **B**\n- _Id:_ \`87654321\`\n`, "personal/inbox");
    expect(parsed).toMatchObject({ success: true, data: { entries: [{ id: "12345678" }, { id: "87654321" }] } });
  });
});

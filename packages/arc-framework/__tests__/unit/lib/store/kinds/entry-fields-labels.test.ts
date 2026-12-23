/** Labels, waits, the capturer and the review date read and write by one grammar on every list that keeps them. */
import { describe, expect, it } from "vitest";
import { ENTRY_CONFIGS, type EntryKind } from "../../../../../src/lib/store/kinds/entry-configs.js";
import { ENTRY_FIELD_GRAMMAR, readEntryField, writeEntryFields } from "../../../../../src/lib/store/kinds/entry-fields.js";
import { parseEntryList } from "../../../../../src/lib/store/kinds/entry-list.js";

const labels = { Kind: "Fix", Area: "Storage and sync", "Waits on": "`other-unit`, and then the release", "Captured by": "someone-else", Reviewed: "2026-01-20" };
const lines = ["- _Kind:_ `Fix`", "- _Area:_ `Storage and sync`", "- _Waits on:_ `other-unit`, and then the release", "- _Captured by:_ `someone-else`", "- _Reviewed:_ `2026-01-20`"];
const bare = ["### **Concern**", "- _Id:_ `12345678`"];

function parsed(kind: EntryKind, raw: string) {
  const list = parseEntryList(`## ${ENTRY_CONFIGS[kind].sections[0]}\n\n${raw}\n`, kind);
  if (!list.success || list.data.entries[0] === undefined) throw new Error(list.success ? "No entry" : list.error);
  return list.data.entries[0];
}

describe("the label fields", () => {
  it.each(["personal/inbox", "project-inbox/inbox", "work-item/description"] as const)("read and write in %s", (kind) => {
    const entry = parsed(kind, [...bare, ...lines, "", "Prose"].join("\n"));
    expect(entry.fields).toEqual({ Id: "12345678", ...labels });
    const written = writeEntryFields([...bare, "", "Prose"].join("\n"), labels);
    for (const line of lines) expect(written.split("\n")).toContain(line);
    expect(parsed(kind, written).fields).toEqual({ Id: "12345678", ...labels });
    expect(parsed(kind, writeEntryFields(entry.bytes, {})).fields).toEqual({ Id: "12345678", ...labels });
  });
  it("read only as the capturer and the review date in an inbound list", () => {
    expect(parsed("work-item/inbound", [...bare, ...lines].join("\n")).fields)
      .toEqual({ Id: "12345678", "Captured by": labels["Captured by"], Reviewed: labels.Reviewed });
  });
});

describe("what an entry waits on", () => {
  it.each(["\n", "\r\n"].flatMap(newline => [
    { form: "one name", field: ["- _Waits on:_ `other-unit`"], value: "`other-unit`" },
    { form: "names and words", field: ["- _Waits on:_ `other-unit` and `2027-01-15`, whichever is later"], value: "`other-unit` and `2027-01-15`, whichever is later" },
    { form: "nothing in backticks", field: ["- _Waits on:_ the next release"], value: "the next release" },
    { form: "a wrapped line", field: ["- _Waits on:_ `other-unit` and then", "  `12ab34cd`"], value: "`other-unit` and then `12ab34cd`" },
    { form: "a value on the next line", field: ["- _Waits on:_", "  `other-unit`"], value: "`other-unit`" },
  ].map(form => ({ newline, ...form }))))("reads and writes $form whole with $newline endings", ({ newline, field, value }) => {
    const entry = parsed("project-inbox/inbox", [...bare, ...field, "", "Prose"].join(newline));
    expect(entry.fields["Waits on"]).toBe(value);
    expect(writeEntryFields(entry.bytes, {})).toBe(["### **Concern**", "", `- _Waits on:_ ${value}`, "- _Id:_ `12345678`", "", "Prose"].join(newline));
    expect(writeEntryFields(entry.bytes, { "Waits on": undefined })).toBe(["### **Concern**", "", "- _Id:_ `12345678`", "", "Prose"].join(newline));
  });
});

describe("the values the label fields take", () => {
  const quoted = ["Kind", "Area", "Captured by", "Reviewed"] as const;
  it.each([...quoted, "Waits on"] as const)("accept any one line for %s, listed or not", (field) => {
    const value = "Something no list names";
    expect(parsed("project-inbox/inbox", writeEntryFields(bare.join("\n"), { [field]: value })).fields[field]).toBe(value);
  });
  it.each([
    ...[...quoted, "Waits on"].flatMap(field => [
      { field, flaw: "an empty value", value: "" }, { field, flaw: "a blank value", value: "  " },
      { field, flaw: "two lines", value: "First\nsecond" }, { field, flaw: "two CRLF lines", value: "First\r\nsecond" },
    ]),
    ...quoted.map(field => ({ field, flaw: "a backtick", value: "a `name` in it" })),
  ] as const)("refuse $flaw in $field with the field's rule", ({ field, value }) => {
    expect(() => writeEntryFields(bare.join("\n"), { [field]: value }))
      .toThrow(`${field} takes ${ENTRY_FIELD_GRAMMAR[field as keyof typeof ENTRY_FIELD_GRAMMAR]}.`);
  });
  it.each(quoted)("name the rule when a stored %s is empty or runs over two lines", (field) => {
    for (const value of ["", "First\n  second"]) {
      const list = parseEntryList(`## Inbox\n\n${[...bare, `- _${field}:_ \`${value}\``].join("\n")}\n`, "project-inbox/inbox");
      expect(list).toMatchObject({ success: false, error: expect.stringContaining(`${field} takes ${ENTRY_FIELD_GRAMMAR[field]}.`) });
    }
  });
  it("leave a hand-written line without backticks in the text, and read no value from it", () => {
    for (const field of quoted) {
      const line = `- _${field}:_ Something`;
      const entry = parsed("project-inbox/inbox", [...bare, "", line, "Prose"].join("\n"));
      expect(entry.fields).toEqual({ Id: "12345678" });
      expect(writeEntryFields(entry.bytes, {})).toContain(line);
    }
  });
  it("read beside a hold", () => {
    expect(parsed("personal/inbox", [...bare, "- _Hold:_ `true`", ...lines].join("\n")).fields).toEqual({ Id: "12345678", Hold: "true", ...labels });
  });
});

describe("a field in any spelling the reader accepts", () => {
  const changes = [{ field: "Kind", old: "Fix", value: "Decide" }, { field: "Reviewed", old: "2026-01-20", value: "2026-02-01" },
    { field: "Created", old: "2026-01-01", value: "2026-02-01" }, { field: "WU_Target", old: "other-unit", value: "real-unit" }];
  const spellings = [
    { spelling: "typed without its bullet", spell: (field: string, value: string) => [`_${field}:_ \`${value}\``] },
    { spelling: "with its value on the next line", spell: (field: string, value: string) => [`- _${field}:_`, `  \`${value}\``] },
    { spelling: "with neither", spell: (field: string, value: string) => [`_${field}:_`, `\t\`${value}\``] },
  ];
  it.each(["\n", "\r\n"].flatMap(newline => changes.flatMap(change => spellings.map(form => ({ newline, ...change, ...form })))))(
    "is replaced and removed for $field $spelling with $newline endings", ({ newline, field, old, value, spell }) => {
      const raw = [...bare, ...spell(field, old), "", "Prose"].join(newline);
      expect(readEntryField(raw, field)).toBe(old);
      const canonical = (line: string[]) => ["### **Concern**", "", ...line, "- _Id:_ `12345678`", "", "Prose"].join(newline);
      expect(writeEntryFields(raw, {})).toBe(canonical([`- _${field}:_ \`${old}\``]));
      expect(writeEntryFields(raw, { [field]: value })).toBe(canonical([`- _${field}:_ \`${value}\``]));
      expect(writeEntryFields(raw, { [field]: undefined })).toBe(canonical([]));
    });
  it("keeps the comments beside a value on the next line", () => {
    const raw = [...bare, "- _Kind:_ <!-- first -->", "  `Fix` <!-- second -->", "", "Prose"].join("\n");
    const written = writeEntryFields(raw, { Kind: "Decide" });
    expect(readEntryField(written, "Kind")).toBe("Decide");
    for (const kept of ["<!-- first -->", "<!-- second -->", "Prose"]) expect(written).toContain(kept);
    expect(written).not.toContain("Fix");
  });
  it("leaves prose that only looks like a field", () => {
    const prose = ["_Kind:_ `Fix` is what the older entry says.", "- _Area:_ `Review` or so", "- _Kind:_", "`Fix`", "- _Area:_ `never closed", "Prose` that goes on", "- _Kind:_ `First", "  second`"];
    const raw = [...bare, "", ...prose].join("\n");
    expect(writeEntryFields(raw, { Reviewed: "2026-02-01" })).toContain(prose.join("\n"));
  });
});

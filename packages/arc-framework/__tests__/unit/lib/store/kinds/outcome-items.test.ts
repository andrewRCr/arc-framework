/** what the items of an outcome list say: their titles, their fields by the item they belong to, and what is refused */
import { describe, expect, it } from "vitest";
import { DIRECTION_CONFIG } from "../../../../../src/lib/store/kinds/entry-configs.js";
import { itemFields } from "../../../../../src/lib/store/concurrency/entries.js";
import { ENTRY_FIELD_GRAMMAR, changeEntryFields, splitEntryText } from "../../../../../src/lib/store/kinds/entry-fields.js";
import { parseEntryList, parseListText, readEntryList, writeEntryList, type ParsedListEntry } from "../../../../../src/lib/store/kinds/entry-list.js";

const newlines = ["\n", "\r\n"];

function read(content: string): readonly ParsedListEntry[] {
  const parsed = parseListText(content, DIRECTION_CONFIG);
  if (!parsed.success) throw new Error(parsed.error);
  expect(writeEntryList(parsed.data)).toBe(content);
  return parsed.data.entries;
}

describe("an item of an outcome list", () => {
  it.each(newlines)("needs only a title, which is its heading's text as written (line end %j)", newline => {
    const content = "## Ready by **spring**\n\n### `[ ]` A shared `inbox`, in use <!-- soon -->\n\n- _Id:_ `aaaaaaaa`\n\n## No outcome\n\n### Tidy".replaceAll("\n", newline);
    expect(read(content)).toMatchObject([
      { title: "Ready by **spring**", id: undefined, fields: {} },
      { title: "`[ ]` A shared `inbox`, in use", id: "aaaaaaaa", fields: { Id: "aaaaaaaa" } },
      { title: "Tidy", id: undefined, fields: {} },
    ]);
  });
});

describe("the fields of an item", () => {
  it.each(newlines)("read by the item they belong to, a reason, a test and the names of its work over several lines (line end %j)", newline => {
    const content = `## Ready by spring

- _Id:_ \`aaaaaaaa\`
- _Why here:_ The working deadline:
  it orders \`everything\` until then.
- _By:_ \`2028-02-29\`
- _Done when:_ CI on \`main\` is green,
  \`arc\` and all

### A shared inbox

- _Work:_ \`shared-inbox-model\`,
  \`inbox-2\` ,\`x\`

Text.

- _Why here:_
  A must-have.
`.replaceAll("\n", newline);
    expect(read(content)).toMatchObject([
      { fields: { Id: "aaaaaaaa", "Why here": "The working deadline: it orders `everything` until then.", By: "2028-02-29", "Done when": "CI on `main` is green, `arc` and all" }, work: [] },
      { fields: { Work: "`shared-inbox-model`, `inbox-2` ,`x`", "Why here": "A must-have." }, work: ["shared-inbox-model", "inbox-2", "x"] },
    ]);
  });
});

describe("a value that does not fit its field", () => {
  const refusal = (content: string) => {
    const parsed = parseListText(content, DIRECTION_CONFIG);
    if (parsed.success) throw new Error("Nothing was refused");
    return parsed;
  };

  it.each([
    { field: "Work", value: "shared-inbox", flaw: "a name without backticks" },
    { field: "Work", value: "`one` `two`", flaw: "no comma between names" },
    { field: "Work", value: "`one`,", flaw: "nothing after a comma" },
    { field: "Work", value: "`one`, `Shared Inbox`", flaw: "a name that is no slug" },
    { field: "Work", value: "`one`, the rest", flaw: "words beside a name" },
    { field: "By", value: "2027-02-28", flaw: "a date without backticks" },
    { field: "By", value: "`2027-02-28` or so", flaw: "words beside a date" },
    { field: "By", value: "`2027-02-30`", shown: "2027-02-30", flaw: "a day its month does not have" },
    { field: "By", value: "`2027-2-3`", shown: "2027-2-3", flaw: "a date in another form" },
    { field: "By", value: "`2027-02-28`\n  at the latest", shown: "`2027-02-28` at the latest", flaw: "words wrapped below a date" },
  ] as const)("is refused with the item, the field and the value for $field with $flaw", ({ field, value, ...rest }) => {
    const heading = field === "By" ? "## Goal" : "## Other\n\n### One", name = field === "By" ? "Outcome aaaaaaaa (Goal)" : "Entry aaaaaaaa (Other)";
    const content = `${heading}\n\n- _${field}:_ ${value}\n- _Id:_ \`aaaaaaaa\`\n\n## No outcome\n\n### Fine\n`, refused = refusal(content);
    expect(refused.error).toBe(`${name}: Invalid ${field} entry value: ${"shown" in rest ? rest.shown : value} \u2014 ${field} takes ${ENTRY_FIELD_GRAMMAR[field]}.`);
    expect(refused.readable?.entries.map(({ title }) => title)).toEqual(field === "By" ? ["Fine"] : ["Other", "Fine"]);
  });

  it.each([
    { later: "`2027-02-30`", problem: "2027-02-30" },
    { later: "2027-02-28", problem: "2027-02-28" },
    { later: "`2027-03-01`", problem: "2027-03-01 — By takes one date" },
  ])("refuses a later By value of $later", ({ later, problem }) => {
    const content = ["## Goal", "- _By:_ `2027-02-28`", "- _By:_ " + later, ""].join("\n");
    expect(refusal(content).error).toContain('Outcome "Goal": Invalid By entry value: ' + problem);
    expect(read(content.replace(later + "\n", "`2027-02-28`\n"))[0]?.fields.By).toBe("2027-02-28");
  });

  it("is refused by the item's title where the item has no ID", () => {
    const content = "### Zero\n- _Work:_ zero\n\n## Goal\n- _By:_ soon\n\n### One\n- _Work:_ one\n\n## No outcome\n\n### Two\n- _Work:_ two\n";
    expect(refusal(content).error.split("; ").map(problem => problem.split(": ")[0])).toEqual(["Entry \"Zero\"", "Outcome \"Goal\"", "Entry \"One\" (Goal)", "Entry \"Two\" (No outcome)"]);
  });
});

describe("a field on an item it does not belong to", () => {
  it("is kept as written and reported, whatever its value, and is none of the item's fields", () => {
    expect(read("## Goal\n\n- _Work:_ `one`, and\n  the rest\n- _Why here:_ First.\n\n### One\n\n- _By:_ soon\n- _Work:_ `one`\n- _Done when:_ it is `done`\n- _By:_ `2027-02-28`\n\n### Two\n")).toMatchObject([
      { fields: { "Why here": "First." }, work: [], misplaced: [{ field: "Work", value: "`one`, and the rest" }] },
      { fields: { Work: "`one`" }, work: ["one"], misplaced: [{ field: "By", value: "soon" }, { field: "Done when", value: "it is `done`" }, { field: "By", value: "`2027-02-28`" }] },
      { fields: {}, work: [], misplaced: [] },
    ]);
    expect(Object.keys(read("### One\n- _By:_ `2027-02-28`\n")[0]?.fields ?? {})).toEqual([]);
  });
});

describe("a label with nothing after it", () => {
  const empty = ["- _Why here:_", "- _Work:_  ", "- _By:_ <!-- when? -->", "- _Done when:_"];

  it.each(newlines)("reads as no value on either sort of item, and hides no line that has one (line end %j)", newline => {
    expect(read(["## Goal", ...empty, "", "### One", ...empty, "", "- _Why here:_ Second line."].join(newline))).toMatchObject([
      { fields: {}, work: [], misplaced: [] }, { fields: { "Why here": "Second line." }, work: [], misplaced: [] },
    ]);
  });
});

describe("a line that this list does not read as a field", () => {
  it("is text: another list's field, a field of the top, and a field without its bullet", () => {
    const lines = ["- _Kind:_ `Fix`", "- _Created:_ `soon`", "- _Waits on:_ `other`", "- WU_Target: other", "- _Order confirmed:_ `never`", "_By:_ `never`", "  - _By:_ never"];
    expect(read(["## Goal", ...lines, "", "### One", ...lines].join("\n"))).toMatchObject([{ fields: {}, misplaced: [] }, { fields: {}, misplaced: [] }]);
  });
});

describe("a change of an item's fields", () => {
  const change = (raw: string, changes: Record<string, string | undefined>) => changeEntryFields(raw, changes, itemFields(DIRECTION_CONFIG));
  const id = "- _Id:_ `aaaaaaaa`", outcome = ["## Goal", "", id], entry = ["### One", "", id];

  it.each(newlines.flatMap(newline => [
    { sort: "an outcome", heading: outcome, field: "By", value: "2027-02-28", line: "- _By:_ `2027-02-28`" },
    { sort: "an outcome", heading: outcome, field: "Done when", value: "CI on `main` is green", line: "- _Done when:_ CI on `main` is green" },
    { sort: "an outcome", heading: outcome, field: "Why here", value: "First.", line: "- _Why here:_ First." },
    { sort: "an entry", heading: entry, field: "Why here", value: "`x` first", line: "- _Why here:_ `x` first" },
    { sort: "an entry", heading: entry, field: "Work", value: "`one`, `two`", line: "- _Work:_ `one`, `two`" },
  ].map(each => ({ newline, ...each }))))("writes, replaces and drops $field on $sort, and leaves the rest (line end $newline)", ({ newline, heading, field, value, line }) => {
    const around = (...lines: string[]) => [...heading, ...lines, "", "Text."].join(newline);
    const added = change(around(), { [field]: value });
    expect(added).toBe([...heading.slice(0, 2), line, ...heading.slice(2), "", "Text."].join(newline));
    expect(read(added)).toMatchObject([{ fields: { [field]: value } }]);
    for (const old of [[`- _${field}:_`], [`- _${field}:_ not`, "  what fits"], [`- _${field}:_`, `- _${field}:_ \`old\``]]) {
      expect(change(around(...old), { [field]: value })).toBe(around(line));
      expect(change(around(...old), { [field]: undefined })).toBe(around());
    }
  });

  it("refuses a value that does not fit, and changes no line that is text here", () => {
    for (const [field, value] of [["By", "2027-02-30"], ["Work", "one"], ["Why here", " "], ["Done when", "a\nb"]] as const) expect(() => change(entry.join("\n"), { [field]: value })).toThrow(`Invalid ${field} entry value`);
    const text = [...entry, "- _Kind:_ `Fix`", "- _Order confirmed:_ `2027-02-28`"].join("\n");
    expect(change(text, { Kind: undefined, "Order confirmed": undefined })).toBe(text);
  });

  it("takes only the lines this list reads as fields for an item's fields when its text is set apart", () => {
    const head = [...entry, "- _Work:_ `one`,", "  `two`", "- _By:_ soon", "- _Why here:_"], text = ["- _Kind:_ `Fix`", "- _Routed from:_ personal (a)", "Text."];
    expect(splitEntryText([...head, "", ...text].join("\n"), itemFields(DIRECTION_CONFIG))).toEqual({ head: head.join("\n"), text: text.join("\n") });
  });
});

describe("a comment that is never closed", () => {
  const NEVER = "opens a comment and never closes it, which hides every item below it.";

  it.each(newlines)("is refused by the item it opens in, and no item is read around it (line end %j)", newline => {
    const content = "## Goal\n\n- _Id:_ `aaaaaaaa`\n\n### One\n\n- _Id:_ `11111111`\n\n## No outcome\n\n### Last\n".replaceAll("\n", newline);
    const refused = (from: string, to: string) => parseListText(content.replace(from, to), DIRECTION_CONFIG);
    expect(refused("### One", "### One <!-- soon")).toEqual({ success: false, error: `Entry "One" (Goal) ${NEVER}` });
    expect(refused("`11111111`", `\`11111111\`${newline}<!-- soon`)).toEqual({ success: false, error: `Entry 11111111 (Goal) ${NEVER}` });
    expect(refused("`aaaaaaaa`", `\`aaaaaaaa\`${newline}<!-- one --> two <!-- three`)).toEqual({ success: false, error: `Outcome aaaaaaaa (Goal) ${NEVER}` });
    expect(refused("## Goal", `<!-- soon${newline}## Goal`)).toEqual({ success: false, error: `The text above the first item ${NEVER}` });
    expect(refused("## No outcome", `## No outcome${newline}<!-- soon`)).toEqual({ success: false, error: `The text under "No outcome" ${NEVER}` });
    expect(refused("### One", "### One <!-- soon -->").success).toBe(true);
  });

  it("is named beside a value that does not fit", () => {
    expect(parseListText("## Goal\n\n- _By:_ `soon`\n\n### One <!-- soon\n", DIRECTION_CONFIG))
      .toEqual({ success: false, error: expect.stringMatching(/^Outcome "Goal": .*soon.*; Entry "One" \(Goal\) opens a comment/u) });
  });
});

describe("a heading that cannot be read as an item", () => {
  it.each([
    { kind: "project-vector/direction", before: "## Goal\n- _Id:_ `aaaaaaaa`\n", line: "###  ", place: "Outcome aaaaaaaa (Goal)", remedy: "Give it a title" },
    { kind: "user-vector/direction", before: "# Direction\n", line: "## <!-- give this a name -->", place: "The text above the first item", remedy: "Give it a title" },
    { kind: "project-vector/direction", before: "### One\n- _Id:_ `11111111`\n", line: " ## Goal", place: 'Entry 11111111', remedy: "Start it at the beginning of the line" },
    { kind: "user-vector/direction", before: "## No outcome\n", line: "   ### One", place: 'The text under "No outcome"', remedy: "Start it at the beginning of the line" },
  ] as const)("refuses $line at write and read in $kind", ({ kind, before, line, place, remedy }) => {
    const content = [before, line, "", "Prose.", ""].join("\n");
    const parsed = parseEntryList(content, kind);
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    expect(parsed.error).toContain(place);
    expect(parsed.error).toContain(line);
    expect(parsed.error).toContain(remedy);
    expect(readEntryList(content, kind)).toEqual({ success: false, error: parsed.error });
  });

  it("keeps commented and code-block headings as text", () => {
    const lines = ["### One", "<!--", "##", "   ### Hidden", "-->", "", "    ## Code", "    ###", ""];
    expect(read(lines.join("\n")).map(({ title }) => title)).toEqual(["One"]);
  });
});

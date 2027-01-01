/** the line above a direction document's first item that says when a person last confirmed its order */
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { splitEntryList } from "../../../../../src/lib/store/concurrency/entries.js";
import { DIRECTION_CONFIG } from "../../../../../src/lib/store/kinds/entry-configs.js";
import { parseEntryList } from "../../../../../src/lib/store/kinds/entry-list.js";
import { ENTRY_REGISTRATIONS } from "../../../../../src/lib/store/kinds/entry-registration.js";
import { finishEdit } from "../../../../../src/lib/store/projection/finish-edit.js";
import { confirmEditedOrder, readOrderConfirmed, writeOrderConfirmed } from "../../../../../src/lib/store/kinds/order-confirmed.js";

const newlines = ["\n", "\r\n"];
const label = "- _Order confirmed:_";
const items = "## Goal\n\n- _Id:_ `aaaaaaaa`\n\n### One\n";
const read = (content: string) => readOrderConfirmed(content, DIRECTION_CONFIG);
const write = (content: string, value: string | undefined) => writeOrderConfirmed(content, value, DIRECTION_CONFIG);

describe("when the order was last confirmed", () => {
  it.each(newlines.flatMap(newline => [
    { form: "a date", line: `${label} \`2028-02-29\``, value: "2028-02-29" },
    { form: "a question a merge raised", line: `${label} \`unconfirmed\``, value: "unconfirmed" },
    { form: "a value on the next line, beside a comment", line: `${label} <!-- by all -->\n  \`2026-12-29\``, value: "2026-12-29" },
  ].map(form => ({ newline, ...form }))))("reads as $form above the first item (line end $newline)", ({ newline, line, value }) => {
    for (const below of [items, "## No outcome\n\n### One\n", "### One\n", ""]) expect(read(`# Direction\n\nA note.\n\n${line}\n\n${below}`.replaceAll("\n", newline))).toBe(value);
  });

  it.each([
    { form: "is missing", line: "" },
    { form: "has nothing after its label", line: label },
    { form: "has a day its month does not have", line: `${label} \`2027-02-29\`` },
    { form: "has a date in another form", line: `${label} \`29 December\`` },
    { form: "has another word", line: `${label} \`confirmed\`` },
    { form: "has no backticks", line: `${label} 2026-12-29` },
    { form: "goes on after its value", line: `${label} \`2026-12-29\` by some` },
    { form: "stands in a comment", line: `<!--\n${label} \`2026-12-29\`\n-->` },
    { form: "stands below one that cannot be read", line: `${label} soon\n${label} \`2026-12-29\`` },
  ])("is never when the line $form", ({ line }) => {
    expect(read(`# Direction\n\n${line}\n\n${items}`)).toBeUndefined();
  });

  it("is never when the line stands under an item or in the last list", () => {
    const line = `${label} \`2026-12-29\`\n\n`;
    for (const content of [`# Direction\n\n## Goal\n\n${line}`, `### One\n\n${line}`, `## No outcome\n\n${line}### One\n`]) expect(read(content)).toBeUndefined();
  });
});

describe("writing when the order was confirmed", () => {
  it.each(newlines.flatMap(newline => [
    { form: "over a date", from: `${label} \`2026-12-29\``, to: `${label} \`2027-01-05\`` },
    { form: "over a value on the next line, beside comments", from: `${label} <!-- a -->\n  \`unconfirmed\` <!-- b\nc -->`, to: `${label} <!-- a -->\n  \`2027-01-05\` <!-- b\nc -->` },
    { form: "over a value after a comment with backticks", from: `${label} <!-- not \`x\` --> \`2026-12-29\``, to: `${label} <!-- not \`x\` --> \`2027-01-05\`` },
    { form: "over a word beside a value", from: `${label} since \`2026-12-29\``, to: `${label} \`2027-01-05\`` },
    { form: "over nothing", from: `${label}  `, to: `${label} \`2027-01-05\`` },
    { form: "over words that say no date", from: `${label} soon, <!-- we hope -->\n  or later`, to: `${label} \`2027-01-05\` <!-- we hope -->` },
    { form: "over the first of two lines, dropping the other", from: `${label} soon\n${label} \`2026-12-29\``, to: `${label} \`2027-01-05\`` },
  ].map(each => ({ newline, ...each }))))("goes $form, and changes nothing else (line end $newline)", ({ newline, from, to }) => {
    const around = (line: string) => `# Direction\n\n\nA note. \n${line}\nMore.\n## Goal\n\n${label} \`2026-12-29\`\n\n\n### One`.replaceAll("\n", newline);
    expect(write(around(from), "2027-01-05")).toBe(around(to));
    expect(read(write(around(from), "unconfirmed"))).toBe("unconfirmed");
  });

  it.each(newlines.flatMap(newline => [
    { form: "after the note above the first item", before: `# Direction\n\nA note.\n\n${items}`, after: `# Direction\n\nA note.\n\n${label} \`2027-01-05\`\n\n${items}` },
    { form: "above the last list's heading when that stands first", before: "# Direction\n\n## No outcome\n\n### One\n", after: `# Direction\n\n${label} \`2027-01-05\`\n\n## No outcome\n\n### One\n` },
    { form: "at the start of a document that starts with an item", before: items, after: `${label} \`2027-01-05\`\n\n${items}` },
    { form: "at the end of a document without an item", before: "# Direction\n", after: `# Direction\n\n${label} \`2027-01-05\`\n` },
  ].map(each => ({ newline, ...each }))))("adds a line $form, and taking it out gives the text back (line end $newline)", ({ newline, before, after }) => {
    const [without, written] = [before.replaceAll("\n", newline), after.replaceAll("\n", newline)];
    expect(write(without, "2027-01-05")).toBe(written);
    expect(write(written, undefined)).toBe(without);
    expect(write(without, undefined)).toBe(without);
  });

  it("sets a new line apart from an item that follows with no blank line, and starts an empty document with it", () => {
    expect(write("", "unconfirmed")).toBe(`${label} \`unconfirmed\`\n`);
    expect(write(`# Direction\n${items}`, "unconfirmed")).toBe(`# Direction\n\n${label} \`unconfirmed\`\n\n${items}`);
  });

  it("leaves the blank line below a line it takes out when none stands above it", () => {
    expect(write(`# Direction\n${label} \`2026-12-29\`\n\n${items}`, undefined)).toBe(`# Direction\n\n${items}`);
  });

  it("takes out every line that has the label, and only those above the first item, keeping a comment beside one", () => {
    const below = `## Goal\n${label} \`2026-12-29\`\n`;
    expect(write(`# Direction\n${label} soon <!-- why -->\nA note.\n\n${label} \`2026-12-29\`\n\nMore.\n\n${below}`, undefined)).toBe(`# Direction\n<!-- why -->\nA note.\n\nMore.\n\n${below}`);
  });

  it("refuses a value that is neither a date nor `unconfirmed`", () => {
    for (const value of ["", "2027-02-29", "confirmed", "`unconfirmed`"]) expect(() => write(items, value)).toThrow("Invalid Order confirmed entry value");
  });

  it("reads back in any document, with every item as it was", () => {
    const line = fc.constantFrom("# Direction", "A note.", "## Goal", "## No outcome", "### One", `${label} \`2026-12-29\``, `${label} soon`, label, "  `2026-12-30`", "<!-- note -->", `${label} <!-- why -->`, "", "  ");
    const document = fc.array(fc.tuple(line, fc.constantFrom("\n", "\r\n")), { maxLength: 16 }).map(lines => lines.flat().join(""));
    const items = (content: string) => splitEntryList(content, DIRECTION_CONFIG).parts.filter(part => part.kind === "entry");
    fc.assert(fc.property(document, fc.constantFrom("2027-01-05", "unconfirmed"), (content, value) => {
      const written = write(content, value), without = write(written, undefined);
      expect([read(written), read(without)]).toEqual([value, undefined]);
      for (const changed of [written, without, write(content, undefined)]) expect(items(changed)).toEqual(items(content));
      expect(write(written, value)).toBe(written);
      expect(write(without, undefined)).toBe(without);
    }), { numRuns: 3000 });
  });
});

describe("the day an edited file sets", () => {
  const today = "2027-01-05", day = "2026-12-29";
  const item = (heading: string, id?: string) => `${heading}\n\n${id === undefined ? "" : `- _Id:_ \`${id}\`\n\n`}Text.\n\n`;
  const goal = item("## Goal", "aaaaaaaa"), one = item("### One", "11111111"), two = item("### Two", "22222222"), second = item("## Second", "bbbbbbbb"), three = item("### Three", "33333333");
  const dated = (value: string, body: string) => `# Direction\n\nA note.\n\n${label} \`${value}\`\n\n${body}`;
  const saved = (content: string, before: string) => confirmEditedOrder(content, before, today, DIRECTION_CONFIG);
  const before = goal + one + two + second + three;

  const edits: { edit: string; after: string; from?: string }[] = [
    { edit: "adding an entry", after: goal + one + two + item("### New", "44444444") + second + three },
    { edit: "adding an item that has no ID yet", after: goal + one + two + item("## New") + second + three },
    { edit: "moving an entry within its outcome", after: goal + two + one + second + three },
    { edit: "moving an entry to another outcome", after: goal + one + second + two + three },
    { edit: "moving an outcome with its entries", after: second + three + goal + one + two },
    { edit: "taking an entry out", after: goal + one + second + three },
    { edit: "putting an outcome's heading above entries that had none", after: goal + one + two + second + three, from: one + two + second + three },
    { edit: "deleting an outcome's heading alone", after: before.replace("## Second\n\n", "") },
  ];

  it.each(newlines.flatMap(newline => edits.map(each => ({ newline, ...each }))))("is today after $edit (line end $newline)", ({ newline, after, from = before }) => {
    const [content, base] = [dated(day, after), dated(day, from)].map(text => text.replaceAll("\n", newline));
    expect(saved(content ?? "", base ?? "")).toBe(dated(today, after).replaceAll("\n", newline));
  });

  it("is put on a line of its own where the file had none", () => {
    expect(saved(`# Direction\n\n${goal}${two}${one}`, `# Direction\n\n${goal}${one}${two}`)).toBe(`# Direction\n\n${label} \`${today}\`\n\n${goal}${two}${one}`);
  });

  it.each([
    { edit: "an item's text", after: before.replace("Text.", "Another text.") },
    { edit: "an outcome's heading", after: before.replace("## Goal", "## Another goal") },
    { edit: "the text above the first item", after: `More.\n\n${before}` },
    { edit: "the blank lines", after: before.replaceAll("\n\n", "\n\n\n") },
    { edit: "nothing", after: before },
  ])("is left as it was by a change of $edit alone", ({ after }) => {
    for (const value of [day, "unconfirmed"]) expect(saved(dated(value, after), dated(value, before))).toBe(dated(value, after));
    expect(saved(after, before)).toBe(after);
  });

  it("is left as it was when the last list's heading alone moved, since the list is always last", () => {
    const last = `## No outcome\n\n${three}`;
    expect(saved(dated(day, goal + one + last), dated(day, last + goal + one))).toBe(dated(day, goal + one + last));
  });

  it("does not answer a question that a merge raised, which only a day typed over it does", () => {
    const moved = goal + two + one + second + three;
    expect(saved(dated("unconfirmed", moved), dated("unconfirmed", before))).toBe(dated("unconfirmed", moved));
    expect(saved(dated(day, moved), dated("unconfirmed", before))).toBe(dated(day, moved));
    expect(saved(dated(day, before), dated("unconfirmed", before))).toBe(dated(day, before));
    expect(saved(dated("unconfirmed", moved), dated(day, before))).toBe(dated("unconfirmed", moved));
  });

  it("restores a deleted unconfirmed line and keeps it on the next move", () => {
    const without = saved(before, dated("unconfirmed", before));
    expect(read(without)).toBe("unconfirmed");
    const moved = without.replace(goal + one + two, goal + two + one);
    expect(read(saved(moved, without))).toBe("unconfirmed");
  });

  it.each(["soon", "`2027-02-30`"])("is refused at a write as %s, also when the edit moves an item, and reads as never where it is stored", value => {
    const write = (content: string, kind: string) => ENTRY_REGISTRATIONS.find(each => each.kind === kind)?.parser?.(content);
    const moved = goal + two + one + second + three;
    const edit = [label + " " + value, "", moved].join("\n");
    const prepared = finishEdit(edit, dated("unconfirmed", before), DIRECTION_CONFIG, today);
    expect(write(prepared, "project-vector/direction")).toMatchObject({
      success: false, error: expect.stringMatching(/text above the first item.*Invalid Order confirmed entry value.*(?:soon|2027-02-30)/u),
    });
    expect(write(finishEdit(edit, before, DIRECTION_CONFIG, today), "user-vector/direction")).toMatchObject({ success: false });
    expect(write(`${edit}\n- _Work:_ bare\n`, "project-vector/direction")).toMatchObject({ success: false, error: expect.stringMatching(/Work entry value.*Order confirmed entry value/u) });
    expect(parseEntryList(edit, "project-vector/direction")).toMatchObject({ success: true });
    expect(read(edit)).toBeUndefined();
  });

  it("is today for a first document that holds an item, and is left alone in one that holds none", () => {
    expect(saved(goal, "")).toBe(`${label} \`${today}\`\n\n${goal}`);
    expect(saved(dated(day, item("### One")), "")).toBe(dated(today, item("### One")));
    for (const content of ["", "# Direction\n", "# Direction\n\n## No outcome\n", dated(day, "")]) {
      expect(saved(content, "")).toBe(content);
      expect(saved(content, dated(day, before))).toBe(content);
    }
  });
});

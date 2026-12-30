/** a field or the text of an entry changes by itself, with every other byte as it was written */
import { describe, expect, it } from "vitest";
import { ENTRY_FIELDS, changeEntryFields, joinEntryText, splitEntryText, writeEntryFields } from "../../../../../src/lib/store/kinds/entry-fields.js";

const id = "- _Id:_ `11111111`";
const lines = (...text: string[]): string => text.join("\n");

describe.each(["\n", "\r\n"])("an entry whose lines end in %j", newline => {
  const crlf = (text: string): string => text.replaceAll("\n", newline);

  it.each([
    { name: "over the field's own line", before: lines("### T", "- _Kind:_ `Fix`", "- _Area:_ `A`", id, "", "Text"), changes: { Kind: "Improve" }, after: lines("### T", "- _Kind:_ `Improve`", "- _Area:_ `A`", id, "", "Text") },
    { name: "before the identity when the field is new", before: lines("### T", "", "- _Created:_ `2026-01-01`", id), changes: { Kind: "Fix", Reviewed: "2026-02-01" }, after: lines("### T", "", "- _Created:_ `2026-01-01`", "- _Kind:_ `Fix`", "- _Reviewed:_ `2026-02-01`", id) },
    { name: "over a value that runs onto the next line", before: lines("### T", id, "- _Waits on:_ one", "  and two", "", "Text"), changes: { "Waits on": "three" }, after: lines("### T", id, "- _Waits on:_ three", "", "Text") },
    { name: "over the first of two lines with one field, dropping the second", before: lines("### T", "- _Kind:_ `Fix`", id, "- _Kind:_ `Improve`"), changes: { Kind: "Find out" }, after: lines("### T", "- _Kind:_ `Find out`", id) },
    { name: "keeping a comment on the line", before: lines("### T", "- _Kind:_ `Fix` <!-- why -->", id), changes: { Kind: "Improve" }, after: lines("### T", "- _Kind:_ `Improve`", "<!-- why -->", id) },
    { name: "keeping a line that only names the field", before: lines("### T", id, "", "The _Kind:_ `Fix` is a guess"), changes: { Kind: undefined }, after: lines("### T", id, "", "The _Kind:_ `Fix` is a guess") },
    { name: "over an empty wait line, dropping the wait below it", before: lines("### T", "- _Waits on:_ ", "- _Waits on:_ one", id), changes: { "Waits on": "two" }, after: lines("### T", "- _Waits on:_ two", id) },
    { name: "in no line once an empty wait is dropped", before: lines("### T", "- _Waits on:_", id, "", "Text"), changes: { "Waits on": undefined }, after: lines("### T", id, "", "Text") },
    { name: "in no line when the field to drop is not there", before: lines("### T", "_Created:_ `2026-01-01`", id), changes: { Hold: undefined }, after: lines("### T", "_Created:_ `2026-01-01`", id) },
  ])("changes $name", ({ before, changes, after }) => {
    expect(changeEntryFields(crlf(before), changes)).toBe(crlf(after));
  });

  it.each([
    { name: "a heading with its fields and origin", head: lines("### T", "- _Created:_ `2026-01-01`", "", id, "- _Routed from:_ personal (a)", "  \u00a7 Errand"), text: "Text\n\n#### More\n- point" },
    { name: "an empty wait line", head: lines("### T", "- _Waits on:_", id), text: "Text" },
    { name: "no text", head: lines("### T", id), text: "" },
    { name: "no field", head: "### T", text: "Text" },
    { name: "a comment between two fields", head: lines("### T", "- _Created:_ `2026-01-01`", "<!-- why -->", id), text: "<!-- note -->\nText" },
    { name: "a comment that runs on from the heading", head: lines("### T <!-- a", "note -->", id), text: "Text" },
  ])("splits and joins $name without changing a byte", ({ head, text }) => {
    const raw = joinEntryText(crlf(head), crlf(text));
    expect(splitEntryText(raw)).toEqual({ head: crlf(head), text: crlf(text) });
  });

  it("counts a field below the text as one of the fields", () => {
    expect(splitEntryText(crlf(lines("### T", "", "Text", "", id)))).toEqual({ head: crlf(lines("### T", id)), text: expect.stringMatching(/^Text\s*$/u) });
  });
});

it("leaves the lines that only an outcome list reads as fields, whatever is written or dropped beside them", () => {
  const text = lines("- _Why here:_ it comes first,", "  and `soon`", "- _Work:_ `one`", "- _By:_ `2027-02-28`", "", "- _By:_ never", "- _Done when:_", "- _Order confirmed:_ `unconfirmed`");
  const raw = lines("### T", "", id, "", text), dropped = Object.fromEntries(ENTRY_FIELDS.filter(field => field !== "Id").map(field => [field, undefined]));
  expect(changeEntryFields(raw, { ...dropped, Kind: "Fix" })).toBe(lines("### T", "", "- _Kind:_ `Fix`", id, "", text));
  expect(writeEntryFields(raw, { ...dropped, Kind: "Fix" })).toBe(lines("### T", "", "- _Kind:_ `Fix`", id, "", text));
  expect(splitEntryText(raw)).toEqual({ head: lines("### T", "", id), text });
});

it("keeps an empty wait line when the fields are written anew, unless the wait is what changes", () => {
  const raw = lines("### T", "- _Waits on:_", id, "", "Text");
  expect(writeEntryFields(raw, { Kind: "Fix" })).toBe(lines("### T", "", "- _Kind:_ `Fix`", id, "", "- _Waits on:_", "", "Text"));
  for (const [wait, written] of [[undefined, []], ["`next`", ["- _Waits on:_ `next`"]]] as const) {
    expect(writeEntryFields(raw, { "Waits on": wait })).toBe(lines("### T", "", ...written, id, "", "Text"));
  }
});

it("refuses a value its field does not take, and a new field where there is no identity", () => {
  expect(() => changeEntryFields(lines("### T", id), { Kind: "`Fix`" })).toThrow("Invalid Kind entry value");
  expect(() => changeEntryFields("### T", { Kind: "Fix" })).toThrow("identity");
});

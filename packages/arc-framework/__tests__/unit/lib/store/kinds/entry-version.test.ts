/** The advertised entry version agrees with observed-remove merge's byte comparison. */
import { describe, expect, it } from "vitest";
import { splitEntryList } from "../../../../../src/lib/store/concurrency/entries.js";
import { mergeEntryText } from "../../../../../src/lib/store/concurrency/entry-merge.js";
import { DIRECTION_CONFIG } from "../../../../../src/lib/store/kinds/entry-configs.js";
import { entryVersion } from "../../../../../src/lib/store/kinds/entry-fields.js";
import { parseEntryList, parseListText } from "../../../../../src/lib/store/kinds/entry-list.js";
import { RecordReferenceSchema, RecordVersionSchema } from "../../../../../src/lib/store/identity.js";

it.each([
  { change: "separator", section: "Inbox", body: "base", separator: "\n\n\n", survives: false },
  { change: "bytes", section: "Inbox", body: "base ", separator: "\n\n", survives: true },
  { change: "section", section: "Other", body: "base", separator: "\n\n", survives: true },
])("version equality and observed removal agree on $change", ({ section, body, separator, survives }) => {
  const config = { shape: "heading" as const, sections: ["Inbox", "Other"] };
  const document = (name: string, text: string, trailing: string) => `## ${name}\n\n### **Title**\n- _Id:_ \`12345678\`\n\n${text}${trailing}`;
  const base = document("Inbox", "base", "\n\n");
  const current = document(section, body, separator);
  const first = (content: string) => splitEntryList(content, config).parts.find((part) => part.kind === "entry");
  const a = first(base), b = first(current);
  if (a === undefined || b === undefined) throw new Error("Fixture must contain an entry");
  expect(entryVersion(a) === entryVersion(b)).toBe(!survives);
  const merged = mergeEntryText({ record: RecordReferenceSchema.parse({ owner: { type: "project", name: "inbox" }, kind: "project-inbox/inbox" }),
    baseVersion: RecordVersionSchema.parse("record:fixture:base"), base, current, incoming: "", currentLabel: { actor: "current", time: "2026-01-01T00:00:00Z" }, incomingLabel: { actor: "incoming", time: "2026-01-01T00:00:00Z" } }, config);
  expect(first(merged.content) !== undefined).toBe(survives);
});

it("covers the section of an entry in a stored list, by a value that no build may change", () => {
  const parsed = parseEntryList("## Inbox\n\n### **Title**\n- _Id:_ `12345678`\n\nProse.\n", "project-inbox/inbox");
  expect(parsed).toMatchObject({ success: true, data: { entries: [{ version: "v1:a83d80a48a593ca5" }] } });
});

describe("the version of an item in an outcome list", () => {
  const versions = (content: string): Record<string, string> => {
    const parsed = parseListText(content, DIRECTION_CONFIG);
    if (!parsed.success) throw new Error(parsed.error);
    return Object.fromEntries(parsed.data.entries.map(({ title, version }) => [title, version]));
  };
  const goal = "## Goal\n\nIts reason.", other = "## Other", one = "### One\n\nText.", two = "### Two";
  const before = versions(`${goal}\n\n${one}\n\n${two}\n\n${other}\n`);

  it.each([
    { change: "stands under another outcome", content: `${goal}\n\n${two}\n\n${other}\n\n\n${one}\n` },
    { change: "stands above every outcome", content: `${one}\n\n${goal}\n\n${two}\n\n${other}\n` },
    { change: "stands in the last list", content: `${goal}\n\n${two}\n\n${other}\n\n## No outcome\n\n${one}` },
    { change: "is gone", content: `${goal}\n\n${two}\n\n${other}\n`, without: "One" },
  ])("is the same for every item when an entry $change", ({ content, without }) => {
    expect(versions(content)).toEqual(Object.fromEntries(Object.entries(before).filter(([title]) => title !== without)));
  });

  it("changes with the item's own heading or text, and with nothing else", () => {
    const { Goal, ...others } = before, { Renamed, ...kept } = versions(`${goal.replace("Goal", "Renamed")}\n\n${one}\n\n${two}\n\n${other}\n`);
    expect(kept).toEqual(others);
    expect(Renamed).not.toBe(Goal);
    expect(versions(`${goal} More.\n\n${one}\n\n${two}\n\n${other}\n`)).toEqual({ ...before, Goal: expect.not.stringMatching(before.Goal ?? "") });
    expect(versions(`${goal}\n\n${one} More.\n\n${two}\n\n${other}\n`)).toEqual({ ...before, One: expect.not.stringMatching(before.One ?? "") });
  });
});

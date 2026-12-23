/** a changed list is read back whole before it is written, and the entry at fault is named */
import { describe, expect, it } from "vitest";
import { readBackLists, type WrittenEntry } from "../../../../src/lib/inbox/list-readback.js";
import { resolveEntryList } from "../../../../src/lib/inbox/lists.js";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";

const one = "11111111", two = "22222222", three = "33333333";

async function project() {
  const h = createInboxHarness(); await h.inbox("project", `${entry(one, "One")}\n\n${entry(two, "Two")}`);
  const list = await resolveEntryList("project", h.context);
  if (list.status === "refused") throw new Error(list.refusal.condition);
  const check = (entries: readonly string[], change: { written?: readonly WrittenEntry[]; removed?: readonly string[] }) => readBackLists(
    [{ action: "put", reference: list.result.reference, expected: null, content: `## Inbox\n\n${entries.join("\n\n")}\n` }],
    [{ list: list.result, written: change.written ?? [], removed: change.removed ?? [] }]);
  return { list: list.result, check };
}
const written = (id: string, raw: string, options?: WrittenEntry["options"]): WrittenEntry => ({ id, section: "Inbox", raw, ...(options === undefined ? {} : { options }) });

describe("a list read back before it is written", () => {
  it("passes when it holds what was written, lacks what was taken out, and keeps the rest", async () => {
    const { check } = await project(), added = entry(three, "Three"), edited = entry(one, "One", "Edited");
    expect(check([entry(one, "One"), entry(two, "Two"), added], { written: [written(three, added)] })).toBeNull();
    expect(check([entry(two, "Two")], { removed: [one] })).toBeNull();
    expect(check([edited, entry(two, "Two")], { written: [written(one, edited)] })).toBeNull();
  });

  const added = entry(three, "Three");
  it.each([
    { name: "a written entry is missing", entries: [entry(one, "One"), entry(two, "Two")], change: { written: [written(three, added)] }, id: three },
    { name: "a written entry reads otherwise", entries: [entry(one, "One"), entry(two, "Two"), entry(three, "Three", "Other")], change: { written: [written(three, added)] }, id: three },
    { name: "another entry changed", entries: [entry(one, "One", "Other"), entry(two, "Two"), added], change: { written: [written(three, added)] }, id: three },
    { name: "another entry is lost", entries: [entry(one, "One"), added], change: { written: [written(three, added)] }, id: three },
    { name: "an entry comes to light once one is taken out", entries: [entry(two, "Two"), entry("44444444", "Four")], change: { removed: [one] }, id: one },
    { name: "an entry taken out is still there", entries: [entry(one, "One"), entry(two, "Two")], change: { removed: [one] }, id: one },
    { name: "an entry lacks what was asked for", entries: [entry(one, "One"), entry(two, "Two"), added], change: { written: [written(three, added, { asked: { kind: "Fix" }, since: "2026-02-01" })] }, id: three },
    { name: "an entry's text holds a second entry", entries: [entry(one, "One"), entry(two, "Two"), `${added}\n\n### **Four**`], change: { written: [written(three, `${added}\n\n### **Four**`)] }, id: three },
  ])("names the entry to leave when $name", async ({ entries, change, id }) => {
    const { check } = await project();
    expect(check(entries, change)).toMatchObject({ id, verdict: { status: "refused", refusal: { code: "invalid-text" } } });
  });

  it("does not check a list that the write leaves alone", async () => {
    const { list } = await project();
    expect(readBackLists([], [{ list, written: [written(three, added)], removed: [] }])).toBeNull();
  });
});

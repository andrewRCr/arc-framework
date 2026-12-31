/** what the entry commands say about the project's order: which options it takes, and a next step that works on it */
import { describe, expect, it } from "vitest";
import { editEntries, type EntryEdit } from "../../../../src/lib/inbox/edit.js";
import { removeEntries } from "../../../../src/lib/inbox/remove.js";
import { routeEntry, type RouteResult } from "../../../../src/lib/inbox/route.js";
import { rowsInList } from "../../../../src/lib/inbox/listing.js";
import { resolveAnyList, resolveDirection } from "../../../../src/lib/inbox/lists.js";
import type { InboxContext, InboxOutcome } from "../../../../src/lib/inbox/types.js";
import { DIRECTION, directionItem, directionNow, directionText, idOf, seedDirection } from "../../../helpers/direction-commands.js";
import { directionConflict } from "../../../helpers/direction-document.js";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { listed } from "../../../helpers/inbox-route.js";
import { success } from "../../../helpers/store/suite-tools.js";

async function project(order = "a 1 2", change = (text: string): string => text) {
  const h = createInboxHarness(), text = change(directionText(order)), document = await seedDirection(h, text);
  await h.inbox("project", entry("12345678"));
  const version = async (name: string): Promise<string> => (await directionItem(h.context, name)).version;
  return { h, text, document, version, now: () => directionNow(h) };
}

function read<T>(outcome: InboxOutcome<T>): T {
  if (outcome.status === "refused") throw new Error(outcome.refusal.condition);
  return outcome.result;
}
const refusalOf = (result: RouteResult) => {
  if (result.state !== "refused") throw new Error(`Not refused: ${JSON.stringify(result)}`);
  return result;
};
/** what one named entry was left with, or the refusal of the whole request */
function answered(result: Awaited<ReturnType<typeof editEntries>> | Awaited<ReturnType<typeof removeEntries>>): { code: string; reason: string; remedy: { text: string } } {
  if (result.state === "refused") return result;
  const [first] = result.entries;
  if (first?.outcome !== "left") throw new Error(`Not left: ${JSON.stringify(result)}`);
  return first;
}

describe("an option that belongs to other lists", () => {
  const others: [flag: string, options: Partial<EntryEdit>][] = [["--kind", { kind: "Fix" }], ["--area", { area: "docs" }], ["--waits-on", { waitsOn: "a release" }], ["--shapes", { shapes: "one-unit" }], ["--opening", { opening: "First." }], ["--decided", { decided: true }]];
  it.each(others)("is refused here on an edit and an add: %s", async (flag, options) => {
    const { h, version, now, text } = await project(), refusals = [answered(await editEntries([{ id: idOf("1"), in: DIRECTION, expectedVersion: await version("1"), ...options }], h.context)),
      refusalOf(await routeEntry({ to: DIRECTION, content: "### New\n", options }, h.context))];
    for (const refusal of refusals) expect(refusal).toMatchObject({ code: "invalid-input", reason: `${DIRECTION} does not take ${flag}.`, remedy: { text: expect.stringContaining("Work, Why here, By and Done when") as string } });
    expect(await now()).toBe(text);
  });

  it("is refused here as a field to clear", async () => {
    const { h, version } = await project();
    expect(answered(await editEntries([{ id: idOf("1"), in: DIRECTION, expectedVersion: await version("1"), clear: ["Kind"] }], h.context))).toMatchObject({ code: "invalid-input", reason: expect.stringContaining("Kind") as string, remedy: { text: expect.stringContaining("Work, Why here, By, Done when") as string } });
  });
});

describe("an option that only this list takes", () => {
  const own: [flag: string, options: Partial<EntryEdit>][] = [["--work", { work: "`one-unit`" }], ["--why", { why: "Now." }], ["--by", { by: "2026-06-30" }], ["--done-when", { doneWhen: "it runs" }],
    ["--before", { before: idOf("1") }], ["--after", { after: idOf("1") }], ["--under", { under: "none" }]];
  it.each(own)("is refused in the project inbox: %s", async (flag, options) => {
    const { h } = await project(), before = await listed(h.context, "project"), [{ id = "", version = "" } = {}] = before;
    expect(answered(await editEntries([{ id, in: "project", expectedVersion: version, ...options }], h.context))).toMatchObject({ code: "invalid-input", remedy: { text: expect.stringContaining(flag) as string } });
    if ("before" in options || "after" in options || "under" in options) {
      expect(refusalOf(await routeEntry({ to: "project", content: "### **New**\n", place: options }, h.context))).toMatchObject({ code: "invalid-input", remedy: { text: expect.stringContaining(flag) as string } });
    }
    expect(await listed(h.context, "project")).toEqual(before);
  });
});

describe("a message about an item", () => {
  const hiding = (text: string): string => text.replace("Text of 2.", "Text of 2. <!-- open");
  const why = async (context: InboxContext, name: string, expectedVersion: string) => answered(await editEntries([{ id: idOf(name), in: DIRECTION, expectedVersion, why: "Now." }], context));
  const remove = async (context: InboxContext, name: string, expectedVersion: string) => answered(await removeEntries([{ id: idOf(name), from: DIRECTION, expectedVersion, as: "done", reason: "It is reached" }], context));
  it.each([
    ["has changed", "changed-entry", async () => { const { h } = await project(); return why(h.context, "1", "v1:0000000000000000"); }],
    ["is gone", "entry-gone", async () => { const { h } = await project(); return why(h.context, "9", "v1:0000000000000000"); }],
    ["would take a place beside one that is gone", "place-gone", async () => { const { h, version } = await project(); return answered(await editEntries([{ id: idOf("1"), in: DIRECTION, expectedVersion: await version("1"), after: idOf("9") }], h.context)); }],
    ["can be hidden by another", "record-malformed", async () => { const { h } = await project("a 1 | last 2", hiding); return refusalOf(await routeEntry({ to: DIRECTION, content: "### New\n" }, h.context)); }],
    ["is in conflict", "entry-conflicted", async () => {
      const { h, version, document } = await project(), at = await version("1"), conflict = directionConflict("one", idOf("1"));
      success(await h.fixture.store.write({ action: "put", ...conflict, content: JSON.stringify({ ...JSON.parse(conflict.content) as object, record: document.reference }), expected: null, provenance: { verb: "merge", lifecycleAction: "conflict" } }));
      return remove(h.context, "1", at);
    }],
  ] as const)("names arc direction, and nothing that does not take the document, when it %s", async (_, code, ask) => {
    const { code: found, reason, remedy } = await ask();
    expect(found).toBe(code);
    expect(remedy.text).toContain("`arc direction`");
    expect(`${reason} ${remedy.text}`).not.toMatch(/arc inbox|projected list|\bentry (?:project-direction:|again)/iu);
  });

  it.each([["has no ID", (text: string) => text.replace(/- _Id:_ `11111111`\n/u, "")], ["has the ID of another", (text: string) => text.replace("22222222", "11111111")],
    ["has the ID of another, and one of the two cannot be read", (text: string) => text.replace("22222222", "11111111").replace("- _Why here:_ Reason 2", "- _Work:_ Not A Name")]])("names arc direction when it %s", async (_, change) => {
    const { h, document } = await project(), list = read(await resolveDirection(h.context)), rows = rowsInList({ ...list, saved: { ...document, content: change(document.content) } });
    if (rows.status === "ok") throw new Error("The document was read");
    expect(rows.refusal).toMatchObject({ code: "record-malformed", remedy: { text: expect.stringContaining("`arc direction`") as string } });
    expect(rows.refusal.remedy.text).not.toMatch(/routing|list it again/u);
  });
});

it("still speaks of the entry and its list in any other", async () => {
  const { h } = await project(), list = read(await resolveAnyList("project", h.context));
  if (list.saved === null) throw new Error("The project inbox is not stored");
  const rows = rowsInList({ ...list, saved: { ...list.saved, content: list.saved.content.replace(/- _Id:_ `12345678`\n/u, "") } });
  expect(rows).toMatchObject({ refusal: { condition: "Entry Concern has no valid identity.", remedy: { text: "Persist the list through its store to stamp entry IDs, then list it again." } } });
});

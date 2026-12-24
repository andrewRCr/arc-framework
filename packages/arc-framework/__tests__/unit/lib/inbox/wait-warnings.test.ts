/** every command that can set a wait warns when a value on it matches nothing open, and still writes */
import { describe, expect, it } from "vitest";
import { editEntries } from "../../../../src/lib/inbox/edit.js";
import { routeEntries, routeEntry, RouteResultSchema } from "../../../../src/lib/inbox/route.js";
import { splitEntry } from "../../../../src/lib/inbox/split.js";
import { warnOfWaits } from "../../../../src/lib/inbox/wait-warnings.js";
import { editListed, editOf } from "../../../helpers/entry-in-place.js";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { listedEntry, moveOf, moveRequest } from "../../../helpers/inbox-route.js";
import { openWork, watchOpenWork } from "../../../helpers/store/open-work-watch.js";
import { success } from "../../../helpers/store/suite-tools.js";

const one = "11111111", two = "22222222", three = "33333333";
const misspelled = "`work-item-targt`";
const warned = (list: string, id: string | RegExp, value = misspelled) => ({ code: "wait-not-open",
  reason: expect.stringMatching(new RegExp(`${list}:${typeof id === "string" ? id : id.source}.*${value} matches nothing open`, "u")) });

/** two personal entries, one in the project inbox, an open design unit, and a store that counts its reads of open work */
async function inboxes() {
  const h = createInboxHarness();
  await h.inbox("personal", `${entry(one, "One")}\n\n${entry(two, "Two")}`); await h.inbox("project", entry(three, "Three"));
  const unit = `\`${(await h.workUnit("target")).reference.owner.name}\``, { store, reads } = watchOpenWork(h.context.store);
  return { h, unit, reads, context: { ...h.context, store } };
}

describe("a wait that a command sets", () => {
  it("warns from an edit", async () => {
    const { context, unit } = await inboxes();
    expect(await editListed(context, "project", three, { waitsOn: misspelled })).toMatchObject({ state: "settled", entries: [{ outcome: "edited" }], warnings: [warned("project", three)] });
    expect((await listedEntry(context, "project", three)).fields).toMatchObject({ "Waits on": misspelled });
    expect(await editListed(context, "project", three, { waitsOn: unit })).not.toHaveProperty("warnings");
  });

  it("warns once for each entry of a set of edits, after one read of open work, and not for one that stays as it is", async () => {
    const { context, unit, reads } = await inboxes();
    await editListed(context, "personal", two, { waitsOn: "`gone-unit`" });
    const before = reads();
    const result = await editEntries([await editOf(context, "personal", one, { waitsOn: `${misspelled} and \`gone-unit\`` }), await editOf(context, "personal", two, { waitsOn: "`gone-unit`" }),
      await editOf(context, "project", three, { waitsOn: `${unit}, then ${misspelled}` })], context);
    expect(result).toMatchObject({ warnings: [warned("personal", one), warned("project", three)] });
    expect(result.state === "settled" && result.warnings).toHaveLength(2);
    expect(reads() - before).toBe(1);
  });

  it("warns from a move, alone and in a set", async () => {
    const { context, unit } = await inboxes();
    expect(RouteResultSchema.parse(await routeEntry(await moveRequest(context, "personal", one, "project", { options: { waitsOn: misspelled } }), context))).toMatchObject({ state: "routed", warnings: [warned("project", one)] });
    expect(RouteResultSchema.parse(await routeEntries([await moveOf(context, "personal", two, "project", { options: { waitsOn: misspelled } }),
      await moveOf(context, "project", three, "personal", { section: "Errand", options: { waitsOn: unit } })], context))).toMatchObject({ state: "settled", warnings: [warned("project", two)] });
  });

  it("warns from an added entry, whether an option or its text sets it, and not on a list that keeps no wait", async () => {
    const { context, unit } = await inboxes(), content = entry(one, "New").replace("- _Created:_", `- _Waits on:_ ${misspelled}\n- _Created:_`);
    expect(RouteResultSchema.parse(await routeEntry({ to: "project", content }, context))).toMatchObject({ state: "routed", warnings: [warned("project", /[0-9a-f]{8}/u)] });
    expect(await routeEntry({ to: "project", content: entry(one, "New"), options: { waitsOn: misspelled } }, context)).toMatchObject({ state: "routed", warnings: [warned("project", /[0-9a-f]{8}/u)] });
    expect(await routeEntry({ to: unit.replaceAll("`", ""), content }, context)).not.toHaveProperty("warnings");
  });

  it("warns from a split for a part that brings one, and not for a part that keeps the entry's own", async () => {
    const { context } = await inboxes();
    await editListed(context, "personal", one, { waitsOn: "`gone-unit`" });
    const { version } = await listedEntry(context, "personal", one);
    const result = await splitEntry({ list: "personal", id: one, expectedVersion: version, parts: `### **First**\n- _Waits on:_ \`gone-unit\`\n\nA\n\n### **Second**\n- _Waits on:_ ${misspelled}\n\nB\n` }, context);
    expect(result).toMatchObject({ state: "split", entries: [{ id: one }, {}], warnings: [warned("personal", /[0-9a-f]{8}/u)] });
    expect(result.state === "split" && result.warnings?.[0]?.reason).not.toContain(one);
  });
});

describe("what a warning is about", () => {
  it("is a value that is over or cannot be found or checked, and not one that is open or fits two open items", async () => {
    const { h, context, unit } = await inboxes(), twin = (await h.errand("twin")).reference.owner.name;
    const open = success(await openWork(h.context.store)), { store } = watchOpenWork(h.context.store, async () => ({ status: "ok", result: { ...open, items: [...open.items, ...open.items] } }));
    expect(await warnOfWaits([{ list: "project", id: three, line: `\`${twin}\`` }], { ...context, store })).toEqual([]);
    expect(await warnOfWaits([{ list: "project", id: three, line: `${unit}, \`${one}\`, \`2026-02-01\`, and a reply` }], context)).toEqual([]);
    const [warning, ...rest] = await warnOfWaits([{ list: "project", id: three, line: `${unit}, \`deadbeef\`, \`2025-02-01\` and \`a reply\`` }], context);
    expect(rest).toEqual([]);
    expect(warning?.reason).toMatch(/`deadbeef` is not found.*`2025-02-01` is past; `a reply` is not a date/u);
    expect(warning?.reason).not.toContain(unit);
  });

  it("reads no open work for a write that sets no wait", async () => {
    const { context, reads } = await inboxes();
    expect(await editListed(context, "project", three, { kind: "Fix" })).not.toHaveProperty("warnings");
    expect(await routeEntry({ to: "project", content: entry(one, "New") }, context)).toMatchObject({ state: "routed" });
    expect(reads()).toBe(0);
  });
});

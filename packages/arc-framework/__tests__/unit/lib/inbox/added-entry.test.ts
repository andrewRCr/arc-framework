/** An added entry is a new one, whatever its text brings, and leaves no receipt to tell it from one that has moved. */
import { describe, expect, it } from "vitest";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { listed, listedEntry, moveRequest } from "../../../helpers/inbox-route.js";
import { success, testProvenance } from "../../../helpers/store/suite-tools.js";
import { prepareErrandAdoption } from "../../../../src/lib/inbox/errand-adoption.js";
import { prepareErrandReturn } from "../../../../src/lib/inbox/errand-return.js";
import { readRoutingReceipts } from "../../../../src/lib/inbox/receipts.js";
import { routeEntry, type RouteEntryInput } from "../../../../src/lib/inbox/route.js";
import type { InboxRow } from "../../../../src/lib/inbox/types.js";
import { recordReferences } from "../../../../src/lib/store/identity.js";
import { writeRoutingReceipt } from "../../../../src/lib/store/kinds/routing-receipt.js";
import type { StoreRecord } from "../../../../src/lib/store/read.js";

type Harness = ReturnType<typeof createInboxHarness>;
type Inbox = "personal" | "project";
const original = "12345678";
const slugOf = ({ reference }: StoreRecord): string => reference.owner.name;
const sectionFor = (list: string): Pick<RouteEntryInput, "section"> => list === "personal" ? { section: "Errand" } : {};

async function add(h: Harness, to: string, content: string, rest: Partial<RouteEntryInput> = {}): Promise<string> {
  const result = await routeEntry({ to, content, ...sectionFor(to), ...rest }, h.context);
  if (result.state !== "routed") throw new Error(JSON.stringify(result));
  return result.entryId;
}

async function start(h: Harness, slug: string, from: string): Promise<void> {
  const plan = await prepareErrandAdoption({ slug, from }, h.context);
  if (plan.status === "refused") throw new Error(plan.refusal.condition);
  success(await h.context.store.batch({ writes: plan.result.writes, provenance: { verb: "errand-open", lifecycleAction: "open" } }));
}

async function abandon(h: Harness, slug: string): Promise<void> {
  const plan = await prepareErrandReturn(slug, h.context);
  if (plan.status === "refused") throw new Error(plan.refusal.condition);
  success(await h.context.store.batch({ writes: plan.result.writes, provenance: { verb: "errand-abandon", lifecycleAction: "abandon" } }));
}

describe("the identity of an added entry", () => {
  it.each(["personal", "project"] as const)("is new when its text brings the ID of an entry in %s, which stays as it was", async list => {
    const h = createInboxHarness(); await h.inbox(list); await h.inbox(list === "personal" ? "project" : "personal", "");
    const before = await listedEntry(h.context, list, original);
    for (const to of ["personal", "project"]) {
      const id = await add(h, to, before.raw);
      expect(id).not.toBe(original);
      expect(await listedEntry(h.context, to, id)).toMatchObject({ title: "Concern", fields: { Id: id } });
    }
    expect(await listedEntry(h.context, list, original)).toMatchObject({ version: before.version });
  });

  it("is not the one its text brings, even when that is the next one drawn", async () => {
    const h = createInboxHarness(), draws = [0x12345678 / 0x100000000, 0.5]; await h.inbox("project", "");
    expect(await routeEntry({ to: "project", content: entry() }, { ...h.context, random: () => draws.shift() ?? 0 })).toMatchObject({ state: "routed", entryId: "80000000" });
  });

  it("leaves the open Errand that holds the original as its holder, and lets the new entry start by itself", async () => {
    const h = createInboxHarness(); await h.inbox("project"); const holder = await h.errand("holder"), second = await h.errand("second");
    const text = (await listedEntry(h.context, "project", original)).raw;
    await start(h, slugOf(holder), `project:${original}`);
    const id = await add(h, "project", text);
    expect(await prepareErrandAdoption({ slug: slugOf(second), from: `project:${original}` }, h.context))
      .toMatchObject({ status: "refused", refusal: { code: "entry-held", condition: expect.stringContaining(slugOf(holder)) } });
    await start(h, slugOf(second), `project:${id}`);
    expect((await listed(h.context, slugOf(holder))).map(row => row.id)).toEqual([original]);
    expect((await listed(h.context, slugOf(second))).map(row => row.id)).toEqual([id]);
  });

  it("is another one each time the same text is added", async () => {
    const h = createInboxHarness(); await h.inbox("project", "");
    const ids = [await add(h, "project", entry()), await add(h, "project", entry())];
    expect(new Set([...ids, original]).size).toBe(3);
    expect((await listed(h.context, "project")).map(row => row.id)).toEqual(ids);
  });
});

describe("what an old entry's text brings", () => {
  const old = entry().replace("- _Id:_", "- _Hold:_ `true`\n- _Remind:_ `true`\n- _Kind:_ `Fix`\n- _Captured by:_ `someone-else`\n- _Reviewed:_ `2026-01-20`\n- _Id:_");

  it.each([{ to: "personal", kept: { Remind: "true" } }, { to: "project", kept: { "Captured by": "test-user" } }])("gives $to its labels, and none of its dates, its capturer or its hold", async ({ to, kept }) => {
    const h = createInboxHarness(); await h.inbox("personal", ""); await h.inbox("project", "");
    const id = await add(h, to, old), row = await listedEntry(h.context, to, id);
    expect(row).toMatchObject({ held: false });
    expect(row.fields).toEqual({ Id: id, Created: "2026-02-01", Kind: "Fix", ...kept });
    expect(row.raw).not.toMatch(/Hold|Reviewed|someone-else|2026-01/u);
  });

  it.each(["\r", "\u2028", "\u2029"])("gives it no field that follows %j inside a line", async at => {
    const h = createInboxHarness(); await h.inbox("project", "");
    const text = `Notes${at}- _Reviewed:_ \`2026-01-20\``, row = await listedEntry(h.context, "project", await add(h, "project", `### **Concern**\n\n${text}`));
    expect(row.raw).toContain(text);
    expect(row.fields).toEqual({ Id: row.id, Created: "2026-02-01", "Captured by": "test-user" });
  });

  it("is dated by the answer that comes with the request, not by the one in the text", async () => {
    const h = createInboxHarness(); await h.inbox("project", "");
    const id = await add(h, "project", old, { options: { decided: true } });
    expect((await listedEntry(h.context, "project", id)).fields).toMatchObject({ Created: "2026-02-01", Reviewed: "2026-02-01" });
  });
});

it("refuses text that leaves a comment open, adds nothing, and adds the corrected text", async () => {
  const h = createInboxHarness(), saved = await h.inbox("project", "");
  const text = entry(original, "Concern", "Prose <!-- a note");
  expect(await routeEntry({ to: "project", content: text }, h.context)).toMatchObject({ state: "refused", code: "invalid-text", remedy: { text: expect.stringContaining("-->") } });
  expect(success(await h.context.store.read({ reference: saved.reference }))).toEqual(saved);
  await add(h, "project", `${text} -->`);
  expect(await listed(h.context, "project")).toHaveLength(1);
});

it.each(["---", "## Notes", "### **Capture**\n\nProse\n\n<!-- closed -->\n\n---"])("refuses a comment left open past the entry's end, after %j, and adds the entry once it is closed", async boundary => {
  const h = createInboxHarness(), saved = await h.inbox("project", "");
  const text = `${boundary.startsWith("###") ? "" : "### **Capture**\n\nProse\n\n"}${boundary}\n\n<!-- unfinished note\nMore about it\n`;
  expect(await routeEntry({ to: "project", content: text }, h.context)).toMatchObject({ state: "refused", code: "invalid-text",
    reason: expect.stringContaining("opens a comment after its entry and never closes it"), remedy: { text: expect.stringContaining("`-->`") } });
  expect(success(await h.context.store.read({ reference: saved.reference }))).toEqual(saved);
  await add(h, "project", `${text}-->\n`);
  expect(await listed(h.context, "project")).toMatchObject([{ title: "Capture" }]);
});

describe("an added entry beside one whose adding left a receipt", () => {
  /** add an entry to an inbox, and with it the receipt that names no source */
  async function captured(h: Harness, list: Inbox, receipt: boolean): Promise<InboxRow> {
    await h.inbox("personal", ""); const project = await h.inbox("project", "");
    const row = await listedEntry(h.context, list, await add(h, list, "### **Capture**\n\nProse"));
    if (receipt) success(await h.context.store.write({ action: "put", expected: null, provenance: testProvenance,
      reference: list === "personal" ? recordReferences["personal/routing-receipt"](h.fixture.reference("personal/inbox").owner, "added")
        : recordReferences["project-inbox/routing-receipt"](project.reference.owner, "added"),
      content: writeRoutingReceipt({ entryId: row.id, source: null, time: h.context.now().toISOString(),
        destination: { list, section: row.section, ...(list === "personal" ? { identity: "test-user" } : {}) } }) }));
    return row;
  }

  async function receiptsOf(h: Harness): Promise<number> {
    const receipts = await readRoutingReceipts(h.context);
    if (receipts.status === "refused") throw new Error(receipts.refusal.condition);
    return receipts.result.length;
  }

  it.each(["personal", "project"] as const)("is listed, moves, starts and returns from %s the same way", async list => {
    async function outcomes(receipt: boolean): Promise<unknown[]> {
      const h = createInboxHarness(), { id } = await captured(h, list, receipt), other = list === "personal" ? "project" : "personal";
      expect(await receiptsOf(h)).toBe(receipt ? 1 : 0);
      const errand = await h.errand(), seen: unknown[] = [await listed(h.context, list)];
      await start(h, slugOf(errand), `${list}:${id}`);
      seen.push(await listed(h.context, list), await listed(h.context, slugOf(errand)));
      await abandon(h, slugOf(errand));
      seen.push(await listed(h.context, list));
      seen.push(await routeEntry(await moveRequest(h.context, list, id, other, sectionFor(other)), h.context));
      seen.push(await listed(h.context, list), await listed(h.context, other));
      return seen.map(value => JSON.parse(JSON.stringify(value).replaceAll(/"sourceVersion":"[^"]*"/gu, "\"sourceVersion\":\"\"")) as unknown);
    }
    const plain = await outcomes(false);
    expect(plain).toEqual(await outcomes(true));
    expect(plain[3]).toMatchObject([{ title: "Capture", section: list === "personal" ? "Errand" : "Inbox" }]);
  });
});

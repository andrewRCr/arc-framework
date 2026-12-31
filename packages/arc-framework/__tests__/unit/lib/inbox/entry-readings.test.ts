/** where a receipt says an entry went: the same open item, whether its list is read or only described */
import { describe, expect, it } from "vitest";
import { describeHome, shareEntryReadings } from "../../../../src/lib/inbox/entry-readings.js";
import type { InboxContext } from "../../../../src/lib/inbox/types.js";
import type { OpenWorkItem } from "../../../../src/lib/store/open-work.js";
import type { StoreRefusal } from "../../../../src/lib/store/refusal.js";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { countReads } from "../../../helpers/inbox-triage.js";
import { openWork, watchOpenWork } from "../../../helpers/store/open-work-watch.js";
import { seed, success } from "../../../helpers/store/suite-tools.js";

const refusal: StoreRefusal = { code: "namespace-corrupt", class: "terminal", namespace: "memory", condition: "Its metadata is damaged.", remedy: { text: "Restore it." } };

/** a context whose open items had these names before, and where the metadata of an item of these UIDs cannot be read */
function withOpenWork(context: InboxContext, former: Readonly<Record<string, string>>, damaged: readonly string[] = []): InboxContext {
  const { store } = watchOpenWork(context.store, async () => {
    const { items } = success(await openWork(context.store));
    return { status: "ok", result: { unread: damaged.map(uid => ({ family: "work-item" as const, uid, refusal })),
      items: items.map(item => ({ ...item, formerNames: Object.keys(former).filter(name => former[name] === item.name) as OpenWorkItem["name"][] })) } };
  });
  return { ...context, store };
}

/** both answers about one receipt's destination: the item it is described as, and the item whose list is read */
async function bothAnswers(context: InboxContext, list: string) {
  const readings = shareEntryReadings(context), [described, read] = await Promise.all([describeHome({ list }, readings), readings.home(list)]);
  if (described.status === "refused") throw new Error(described.refusal.condition);
  return { described: described.result.home, read: read.status === "refused" ? read.refusal.condition : read.result?.primary?.reference.owner.name ?? null };
}

describe("a receipt's design unit or Errand", () => {
  it.each(["work-unit", "errand"] as const)("is the open %s by its UID, its name or a name it had before", async type => {
    const h = createInboxHarness(), { reference: { owner } } = type === "errand" ? await h.errand() : await h.workUnit();
    if (owner.type === "person" || owner.uid === undefined) throw new Error("Expected a stored item");
    for (const list of [owner.uid, owner.name, "old-name"]) {
      expect(await bothAnswers(withOpenWork(h.context, { "old-name": owner.name }), list), list)
        .toEqual({ described: { list, state: "open", name: owner.name, type }, read: owner.name });
    }
  });

  it("is the item that has the name now, before one that had it", async () => {
    const h = createInboxHarness(), [now, before] = [await h.workUnit("now"), await h.workUnit("before")].map(({ reference }) => reference.owner.name);
    if (now === undefined || before === undefined) throw new Error("Expected two units");
    expect(await bothAnswers(withOpenWork(h.context, { [now]: before }), now)).toMatchObject({ described: { state: "open", name: now }, read: now });
  });

  it("has its list read once, by whichever of its names receipts give it", async () => {
    const h = createInboxHarness(), { reference: { owner } } = await h.errand("fix", entry());
    if (owner.type === "person" || owner.uid === undefined) throw new Error("Expected a stored item");
    const { store, reads } = countReads(h.context.store), { home } = shareEntryReadings(withOpenWork({ ...h.context, store }, { "old-name": owner.name })), names = [owner.uid, owner.name, "old-name"];
    const lists = await Promise.all(names.map(name => home(name)));
    expect(lists.map(list => list.status === "ok" ? [list.result?.selector, list.result?.saved?.reference.owner.name] : list)).toEqual(names.map(name => [name, owner.name]));
    expect(reads.filter(read => read.includes("work-item"))).toEqual([`read work-item/record of ${owner.name}`, `read work-item/description of ${owner.name}`]);
  });

  it("has ended when nothing open has or had the name, and when a cohort did", async () => {
    const h = createInboxHarness(), cohort = (await seed(h.fixture, h.fixture.reference("cohort/document"))).reference.owner.name;
    const context = withOpenWork(h.context, { "old-cohort": cohort });
    expect(await bothAnswers(context, "gone")).toEqual({ described: { list: "gone", state: "ended" }, read: null });
    for (const list of [cohort, "old-cohort"]) expect((await bothAnswers(context, list)).described, list).toEqual({ list, state: "ended" });
  });

  it("is not known when its receipt has the UID of an item that cannot be read", async () => {
    const h = createInboxHarness(), uid = "6f0a4b0e-5a0c-4d3c-9a53-0f4c2f4f7d11";
    const context = withOpenWork(h.context, {}, [uid]);
    expect(await bothAnswers(context, uid)).toEqual({ described: { list: uid, state: "unknown" }, read: "Its metadata is damaged." });
    // only an old receipt has a name, which the damaged item may have had
    expect(await bothAnswers(context, "gone")).toEqual({ described: { list: "gone", state: "ended" }, read: "Its metadata is damaged." });
  });
});

/** a queue set lands only on the queue its caller listed, and only with entries that are still as the caller saw them */
import { rm, writeFile } from "node:fs/promises";
import { describe, expect, it } from "vitest";
import { appendEntry } from "../../src/lib/inbox/entry-text.js";
import { prepareErrandAdoption } from "../../src/lib/inbox/errand-adoption.js";
import type { QueueReference } from "../../src/lib/inbox/queue-ranks.js";
import { listErrandQueue, setErrandQueue, type ErrandQueueResult } from "../../src/lib/inbox/queue.js";
import { routeEntry } from "../../src/lib/inbox/route.js";
import type { InboxContext } from "../../src/lib/inbox/types.js";
import { resolveWorktreeMarkerPath, writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import type { StoreRecord } from "../../src/lib/store/read.js";
import { entry } from "../helpers/inbox-harness.js";
import { asSeen, personal, queueVersion, seedQueue, setQueue } from "../helpers/inbox-queue.js";
import { createInboxRaceHarness, expectObservationsToRefuse, raceWrites } from "../helpers/inbox-race.js";
import { followRoute, listed, moveRequest, saveLateEdit, saveList } from "../helpers/inbox-route.js";
import { makeGitExec } from "../helpers/integration.js";
import { partialErrandMarker } from "../helpers/primary-checkout-markers.js";
import { success } from "../helpers/store/suite-tools.js";

type Harness = Awaited<ReturnType<typeof createInboxRaceHarness>>;
const one = "11111111", two = "22222222", three = "33333333", four = "44444444";
const project = (...ids: string[]): QueueReference[] => ids.map(id => ({ inbox: "project", id }));
const slugOf = ({ reference }: StoreRecord): string => reference.owner.name;
const other = (h: Harness): InboxContext => ({ ...h.context, store: h.other });

/** two personal entries and one in the project inbox, with the first queued */
async function queued() {
  const h = await createInboxRaceHarness();
  const inbox = await h.inbox("personal", `${entry(one, "One")}\n\n${entry(two, "Two")}`), shared = await h.inbox("project", entry(three, "Three"));
  expect(await setQueue(h.context, personal(one))).toMatchObject({ state: "set" });
  return { h, inbox, shared };
}

function raced(h: Harness, options: Parameters<typeof raceWrites>[1]) {
  const race = raceWrites(h.fixture.store, options);
  return { writes: race.writes, context: { ...h.context, store: race.store } };
}

/** a request built from what the queue and the inboxes show now */
async function requested(h: Harness, members: readonly QueueReference[]) {
  return { schemaVersion: 1, expectedVersion: await queueVersion(h.context), members: await asSeen(h.context, members) };
}

async function queueOf(context: InboxContext): Promise<string[]> {
  const result = await listErrandQueue(context);
  if (result.state !== "listed") throw new Error("Expected the queue to be listed");
  return result.members.map(({ inbox, id }) => `${inbox}:${id}`);
}

function refusalOf(result: ErrandQueueResult): Extract<ErrandQueueResult, { state: "refused" }> {
  if (result.state !== "refused") throw new Error(`Expected a refusal, not ${result.state}`);
  return result;
}

async function capture(h: Harness, record: StoreRecord, id: string): Promise<void> {
  const section = record.reference.kind === "personal/inbox" ? "Work Unit" : "Inbox";
  await saveList(h.other, record.reference, content => appendEntry(content, section, entry(id, `Capture ${id}`)));
}

async function start(context: InboxContext, errand: StoreRecord, from: string): Promise<void> {
  const plan = await prepareErrandAdoption({ slug: slugOf(errand), from }, context);
  if (plan.status === "refused") throw new Error(plan.refusal.condition);
  success(await context.store.batch({ writes: plan.result.writes, provenance: { verb: "errand-open", lifecycleAction: "update" } }));
}

describe("a queue that is not the one listed", () => {
  it("refuses once another session has changed the queue, and lands when it is rebuilt as the refusal says", async () => {
    const { h } = await queued(), stale = await requested(h, [...personal(one), ...project(three)]);
    expect(await setQueue(other(h), personal(two, one))).toMatchObject({ state: "set" });
    const refused = refusalOf(await setErrandQueue(stale, h.context));
    expect(refused).toMatchObject({ code: "queue-changed", remedy: { argv: ["arc", "errand", "queue", "--json"], text: expect.stringMatching(/`version` as `expectedVersion`.*each member that joins its entry's `version`/u) } });
    expect(await queueOf(h.context)).toEqual([`personal:${two}`, `personal:${one}`]);
    expect(await setQueue(h.context, [...personal(two, one), ...project(three)])).toMatchObject({ state: "set", version: await queueVersion(h.context) });
  });

  it("refuses when another set lands after its check, and does not go again", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h } = await queued(), request = await requested(h, [...personal(one), ...project(three)]);
      const { context, writes } = raced(h, { observations, rival: async () => expect(await setQueue(other(h), personal(one, two))).toMatchObject({ state: "set" }) });
      const result = await setErrandQueue(request, context);
      return { writes, assertRefused: async () => {
        expect(result).toMatchObject({ state: "refused", code: "queue-changed" });
        expect(writes).toHaveLength(1);
        expect(await queueOf(h.context)).toEqual([`personal:${one}`, `personal:${two}`]);
        expect(await setQueue(h.context, [...personal(one, two), ...project(three)])).toMatchObject({ state: "set" });
        expect(await queueOf(h.context)).toEqual([`personal:${one}`, `personal:${two}`, `project:${three}`]);
      } };
    });
  });

  it("refuses when another session repairs a damaged queue after its check, and does not go again", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h } = await queued(), saved = await seedQueue(h.context, personal(one));
      const damaged = await saveList(h.other, saved.reference, content => content.replace(/- _Rank:_ `[^`]+`/u, "- _Rank:_ `bad rank`"));
      expect(await listErrandQueue(h.context)).toMatchObject({ state: "refused", code: "record-malformed", foundVersion: damaged.version });
      const repair = async (members: readonly QueueReference[]) => ({ schemaVersion: 1, expectedVersion: damaged.version, members: await asSeen(h.context, members) });
      const theirs = await repair(personal(two)), ours = await repair(project(three));
      const { context, writes } = raced(h, { observations, rival: async () => expect(await setErrandQueue(theirs, other(h))).toMatchObject({ state: "set" }) });
      const result = await setErrandQueue(ours, context);
      return { writes, assertRefused: async () => {
        expect(result).toMatchObject({ state: "refused", code: "queue-changed" });
        expect(writes).toHaveLength(1);
        expect(await queueOf(h.context)).toEqual([`personal:${two}`]);
        expect(await setQueue(h.context, [...personal(two), ...project(three)])).toMatchObject({ state: "set" });
        expect(await queueOf(h.context)).toEqual([`personal:${two}`, `project:${three}`]);
      } };
    });
  });

  it("says that the queue changed when that is what stops its last attempt", async () => {
    const { h, inbox } = await queued(), request = await requested(h, personal(one, two));
    const { context, writes } = raced(h, { on: "every", rival: async attempt => attempt < 3 ? capture(h, inbox, `${attempt}`.repeat(4).padEnd(8, "a"))
      : expect(await setQueue(other(h), [])).toMatchObject({ state: "set" }) });
    expect(await setErrandQueue(request, context)).toMatchObject({ state: "refused", code: "queue-changed" });
    expect(writes).toHaveLength(3);
    expect(await queueOf(h.context)).toEqual([]);
  });
});

describe("an inbox that changes around an entry that joins", () => {
  it.each(["personal", "project"] as const)("goes again and lands over a capture in the %s inbox", async where => {
    const { h, inbox, shared } = await queued(), joins = where === "personal" ? personal(two) : project(three);
    const request = await requested(h, [...joins, ...personal(one)]);
    const { context, writes } = raced(h, { rival: () => capture(h, where === "personal" ? inbox : shared, four) });
    expect(await setErrandQueue(request, context)).toMatchObject({ state: "set", members: [{ id: joins[0]?.id }, { id: one }] });
    expect(writes).toMatchObject([{ landed: false, merged: [] }, { landed: true, merged: [], reads: expect.arrayContaining(["personal/errand-queue", `${where === "personal" ? "personal" : "project-inbox"}/inbox`]) }]);
    expect((await listed(h.context, where)).map(({ id }) => id)).toContain(four);
  });

  it("lands at once over a capture in an inbox that nothing joins from", async () => {
    const { h, shared } = await queued(), request = await requested(h, personal(two, one));
    const { context, writes } = raced(h, { rival: () => capture(h, shared, four) });
    expect(await setErrandQueue(request, context)).toMatchObject({ state: "set" });
    expect(writes).toMatchObject([{ landed: true, merged: [] }]);
  });

  it("gives up after three attempts, writing nothing, and lands when the same request is run again", async () => {
    const { h, inbox } = await queued(), request = await requested(h, personal(two, one));
    const { context, writes } = raced(h, { on: "every", rival: attempt => capture(h, inbox, `${attempt}`.repeat(4).padEnd(8, "a")) });
    expect(await setErrandQueue(request, context)).toMatchObject({ state: "refused", code: "version-conflict", remedy: { text: expect.stringContaining("Run the same request again") } });
    expect(writes).toHaveLength(3);
    expect(await queueOf(h.context)).toEqual([`personal:${one}`]);
    expect(await setErrandQueue(request, h.context)).toMatchObject({ state: "set" });
  });
});

describe("an entry that joins and is not as it was seen", () => {
  it("refuses one that another session edits after the check, and takes it at the version found", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h, inbox } = await queued(), request = await requested(h, personal(one, two));
      const { context, writes } = raced(h, { observations, rival: () => saveList(h.other, inbox.reference, content => content.replace("**Two**", "**Two, edited**")) });
      const result = await setErrandQueue(request, context);
      return { writes, assertRefused: async () => {
        const found = (await listed(h.context, "personal")).find(({ id }) => id === two)?.version;
        expect(result).toMatchObject({ code: "entries-refused", reason: expect.stringContaining(`personal:${two}`), left: [{ inbox: "personal", id: two, code: "changed-entry", foundVersion: found }] });
        expect(await queueOf(h.context)).toEqual([`personal:${one}`]);
        const again = { ...request, members: [...personal(one), { ...personal(two)[0], expectedVersion: found }] };
        expect(await setErrandQueue(again, h.context)).toMatchObject({ state: "set", members: [{ id: one }, { id: two, title: "Two, edited" }] });
      } };
    });
  });

  it("refuses one that another session moves to the project inbox, and takes it from there", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h } = await queued(), request = await requested(h, personal(one, two)), move = await moveRequest(h.context, "personal", two, "project");
      const { context, writes } = raced(h, { observations, rival: async () => expect(await routeEntry(move, other(h))).toMatchObject({ state: "routed" }) });
      const result = await setErrandQueue(request, context);
      return { writes, assertRefused: async () => {
        expect(result).toMatchObject({ code: "entries-refused", left: [{ id: two, code: "entry-gone", home: { list: "project" }, remedy: { text: expect.stringContaining("`arc inbox project`") } }] });
        expect(await queueOf(h.context)).toEqual([`personal:${one}`]);
        expect(await setQueue(h.context, [...personal(one), ...project(two)])).toMatchObject({ state: "set" });
      } };
    });
  });

  it("refuses one that has gone to a design unit, which cannot be queued from there, and lands without it", async () => {
    const { h } = await queued(), unit = await h.workUnit("target"), request = await requested(h, personal(two, one));
    expect(await routeEntry(await moveRequest(h.context, "personal", two, slugOf(unit)), h.context)).toMatchObject({ state: "routed" });
    const refused = refusalOf(await setErrandQueue(request, h.context)), remedy = refused.left?.[0]?.remedy.text ?? "";
    expect(refused).toMatchObject({ code: "entries-refused", left: [{ code: "entry-gone", reason: expect.stringContaining(slugOf(unit)) }] });
    expect(remedy).toMatch(/^Leave it out of the queue/u);
    expect((await listed(h.context, /`arc inbox (\S+)`/u.exec(remedy)?.[1] ?? "")).map(({ id }) => id)).toEqual([two]);
    expect(await setErrandQueue({ ...request, members: request.members.filter(({ id }) => id !== two) }, h.context)).toMatchObject({ state: "set" });
  });

  it("refuses one that another session starts, and names the Errand", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h } = await queued(), errand = await h.errand("fix"), request = await requested(h, personal(one, two));
      const { context, writes } = raced(h, { observations, rival: () => start(other(h), errand, `personal:${two}`) });
      const result = await setErrandQueue(request, context);
      return { writes, assertRefused: async () => {
        expect(result).toMatchObject({ code: "entries-refused", left: [{ id: two, code: "entry-held", errand: slugOf(errand), remedy: { text: expect.stringContaining("leave it out") } }] });
        expect(await queueOf(h.context)).toEqual([`personal:${one}`]);
        const held = await listed(h.context, slugOf(errand)), untouched = await listed(h.context, "personal");
        expect(await setErrandQueue({ ...request, members: request.members.filter(member => member.id !== two) }, h.context))
          .toMatchObject({ state: "set", members: [{ id: one }] });
        expect(await listed(h.context, slugOf(errand))).toEqual(held);
        expect(await listed(h.context, "personal")).toEqual(untouched);
      } };
    });
  });

  it("refuses one that an edit brought back after it moved, and takes it from its new home once the edit is carried", async () => {
    const { h, inbox } = await queued();
    expect(await routeEntry(await moveRequest(h.context, "personal", two, "project"), h.context)).toMatchObject({ state: "routed" });
    await saveLateEdit(h.other, inbox, content => content.replace("**Two**", "**Two, edited late**"));
    const refused = refusalOf(await setQueue(h.context, personal(one, two)));
    expect(refused).toMatchObject({ code: "entries-refused", left: [{ id: two, code: "entry-moved", home: { list: "project" } }] });
    expect(await queueOf(h.context)).toEqual([`personal:${one}`]);
    expect(await followRoute(refused.left?.[0]?.remedy.text ?? "", h.context)).toMatchObject({ state: "routed", carried: "replaced" });
    expect(await setQueue(h.context, [...personal(one), ...project(two)])).toMatchObject({ state: "set", members: [{ id: one }, { id: two, title: "Two, edited late" }] });
  });

  it("names every entry that fails, one without a version among them, and changes nothing", async () => {
    const { h, inbox } = await queued(), before = success(await h.fixture.store.version());
    const request = await requested(h, [...personal(two), ...project(three), ...personal("99999999")]);
    const stale = { ...request, members: request.members.map(member => member.id === two ? { ...member, expectedVersion: "v1:0123456789abcdef" } : member.id === three ? { inbox: member.inbox, id: three } : { ...member, expectedVersion: "v1:0123456789abcdef" }) };
    const refused = refusalOf(await setErrandQueue(stale, h.context));
    expect(refused).toMatchObject({ code: "entries-refused", reason: expect.stringContaining("3 entries"), left: [{ id: two, code: "changed-entry" }, { id: three, code: "invalid-input" }, { id: "99999999", code: "entry-gone" }] });
    expect(success(await h.fixture.store.version())).toBe(before);
    expect(refused.left?.[1]?.remedy.text).toContain("`arc inbox project --json`");
    expect(await setQueue(h.context, [...personal(two), ...project(three)]), "seen again, and without the one that is gone").toMatchObject({ state: "set" });
    expect(success(await h.fixture.store.read({ reference: inbox.reference })).content).toBe(inbox.content);
  });
});

describe("a partial Errand open in this clone", () => {
  async function inClone() {
    const { h } = await queued(), root = h.fixture.root;
    const context: InboxContext = { ...h.context, checkout: { root, exec: makeGitExec(root) } };
    await writeWorktreeMarker(root, partialErrandMarker("small-fix", { originEntry: `personal:${two}`, originEntryVersion: "v1:0123456789abcdef" }));
    return { h, context, marker: resolveWorktreeMarkerPath(root) };
  }

  it("keeps its entry from joining, and lets it join once that Errand is gone", async () => {
    const { h, context, marker } = await inClone();
    expect(await setQueue(context, personal(one, two))).toMatchObject({ state: "refused", code: "entries-refused", left: [{ id: two, code: "entry-in-flight", errand: "small-fix" }] });
    expect(await queueOf(h.context)).toEqual([`personal:${one}`]);
    const another = await setQueue(context, [...personal(one), ...project(three)]);
    expect(another).toMatchObject({ state: "set" });
    expect(another).not.toHaveProperty("warnings");
    await rm(marker);
    expect(await setQueue(context, personal(one, two))).toMatchObject({ state: "set" });
  });

  it("is reported beside a set that something joins when its marker cannot be read", async () => {
    const { context, marker } = await inClone();
    await rm(marker);
    await writeFile(marker, "{ not JSON");
    expect(await setQueue(context, personal(two, one))).toMatchObject({ state: "set", warnings: [{ code: "partial-errand-unread", reason: expect.stringContaining(marker) }] });
    expect(await setQueue(context, personal(one, two)), "nothing joins, so nothing could be in flight").not.toHaveProperty("warnings");
  });
});

describe("a member already in the queue", () => {
  it("needs no version and stays as it is when its entry has changed or gone", async () => {
    const { h, inbox } = await queued();
    expect(await setQueue(h.context, personal(one, two))).toMatchObject({ state: "set" });
    await saveList(h.other, inbox.reference, () => `## Work Unit\n\n${entry(one, "Renamed")}\n\n${entry(four, "Four")}\n`);
    const members = [...personal(two, one), ...await asSeen(h.context, personal(four))];
    const set = await setErrandQueue({ schemaVersion: 1, expectedVersion: await queueVersion(h.context), members }, h.context);
    expect(set, "beside one that joins from the same inbox").toMatchObject({ state: "set", members: [{ id: two, title: "Two" }, { id: one, title: "One" }, { id: four }] });
  });

  it("does not rest on the inbox it is in, which is not read", async () => {
    const { h } = await queued();
    expect(await setQueue(h.context, personal(one, two))).toMatchObject({ state: "set" });
    const { context, writes } = raced(h, { rival: async () => undefined });
    expect(await setErrandQueue({ schemaVersion: 1, expectedVersion: await queueVersion(h.context), members: personal(two) }, context)).toMatchObject({ state: "set", members: [{ id: two }] });
    expect(writes).toMatchObject([{ reads: ["personal/errand-queue", "personal/autonomy-grant", "personal/conflict-record"], landed: true }]);
  });

  it("joins as a new reference when its inbox is another one than the queue names", async () => {
    const { h } = await queued();
    const move = await moveRequest(h.context, "personal", one, "project");
    expect(await setQueue(h.context, [])).toMatchObject({ state: "set", members: [] });
    expect(await routeEntry(move, h.context)).toMatchObject({ state: "routed" });
    await seedQueue(h.context, personal(one));
    const bare = { schemaVersion: 1, expectedVersion: await queueVersion(h.context), members: project(one) };
    expect(await setErrandQueue(bare, h.context)).toMatchObject({ state: "refused", left: [{ inbox: "project", id: one, code: "invalid-input" }] });
    expect(await setQueue(h.context, project(one))).toMatchObject({ state: "set", members: [{ inbox: "project", id: one, title: "One" }] });
  });
});

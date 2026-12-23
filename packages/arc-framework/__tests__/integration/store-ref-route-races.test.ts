/** a move is judged again by the records as they stand when it is written, and an unrelated change never stops it */
import { rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { appendEntry } from "../../src/lib/inbox/entry-text.js";
import { prepareErrandAdoption } from "../../src/lib/inbox/errand-adoption.js";
import { listErrandQueue, setErrandQueue } from "../../src/lib/inbox/queue.js";
import { routeEntry } from "../../src/lib/inbox/route.js";
import type { InboxContext } from "../../src/lib/inbox/types.js";
import { resolveWorktreeMarkerPath, writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { recordPut } from "../../src/lib/store/lifecycle-write.js";
import type { StoreRecord } from "../../src/lib/store/read.js";
import { entry } from "../helpers/inbox-harness.js";
import { createInboxRaceHarness, expectObservationsToRefuse, raceWrites } from "../helpers/inbox-race.js";
import { listed, listedEntry, moveRequest, remedyOf, saveList } from "../helpers/inbox-route.js";
import { makeGitExec } from "../helpers/integration.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { partialErrandMarker } from "../helpers/primary-checkout-markers.js";
import { success, testProvenance } from "../helpers/store/suite-tools.js";

type Harness = Awaited<ReturnType<typeof createInboxRaceHarness>>;
const one = "11111111", two = "22222222", three = "33333333";
const slugOf = ({ reference }: StoreRecord): string => reference.owner.name;
const ids = async (context: InboxContext, list: string): Promise<string[]> => (await listed(context, list)).map(({ id }) => id);

async function inboxes() {
  const h = await createInboxRaceHarness();
  const personal = await h.inbox("personal", `${entry(one, "One")}\n\n${entry(two, "Two")}`), project = await h.inbox("project", entry(three, "Three"));
  return { h, personal: personal.reference, project: project.reference, unit: await h.workUnit("target") };
}

function raced(h: Harness, options: Parameters<typeof raceWrites>[1]) {
  const race = raceWrites(h.fixture.store, options);
  return { ...race, context: { ...h.context, store: race.store } };
}

const other = (h: Harness): InboxContext => ({ ...h.context, store: h.other });

async function setQueue(context: InboxContext, members: readonly string[]): Promise<void> {
  const queue = await listErrandQueue(context);
  if (queue.state === "refused") throw new Error(queue.reason);
  expect(await setErrandQueue({ schemaVersion: 1, expectedVersion: queue.version, members: members.map(id => ({ inbox: "personal", id })) }, context)).toMatchObject({ state: "set" });
}

describe("an unrelated change after a move's check", () => {
  it.each(["source", "destination"] as const)("goes again and lands over a capture in its %s", async where => {
    const { h, personal, project, unit } = await inboxes();
    const target = where === "source" ? personal : project, section = where === "source" ? "Work Unit" : "Inbox";
    const { context, writes } = raced(h, { rival: () => saveList(h.other, target, content => appendEntry(content, section, entry("44444444", "Capture"))) });
    expect(await routeEntry(await moveRequest(h.context, "personal", one, "project"), context)).toMatchObject({ state: "routed", entryId: one, destination: { list: "project" } });
    expect(new Set([...await ids(h.context, "personal"), ...await ids(h.context, "project")])).toEqual(new Set([one, two, three, "44444444"]));
    expect(writes).toMatchObject([{ landed: false, merged: [] }, { landed: true, merged: [], reads: expect.arrayContaining(["personal/inbox", "project-inbox/inbox", "personal/errand-queue"]) }]);
    expect(await ids(h.context, slugOf(unit))).toEqual([]);
  });

  it("goes again and lands when another session changes the queue without this entry", async () => {
    const { h } = await inboxes();
    const { context, writes } = raced(h, { rival: () => setQueue(other(h), [two]) });
    expect(await routeEntry(await moveRequest(h.context, "personal", one, "project"), context)).toMatchObject({ state: "routed" });
    expect(writes).toMatchObject([{ landed: false, merged: [] }, { landed: true, merged: [], reads: expect.arrayContaining(["personal/errand-queue"]) }]);
  });

  it("leaves the work item's own record as it was, and goes again when another session edits that record", async () => {
    const { h, unit } = await inboxes();
    const edit = makeMetaFixture(slugOf(unit), { state: "Active", owner: "test-user", priority: "P2" });
    const { context, writes } = raced(h, { rival: async () => success(await h.other.write({ ...recordPut(unit, { content: edit }), provenance: testProvenance })) });
    expect(await routeEntry(await moveRequest(h.context, "personal", one, slugOf(unit)), context)).toMatchObject({ state: "routed" });
    expect(success(await h.fixture.store.read({ reference: unit.reference })).content).toBe(edit);
    expect(writes).toMatchObject([{ landed: false, merged: [] }, { landed: true, merged: [] }]);
  });
});

describe("a change after a move's check that decides it otherwise", () => {
  it("refuses an entry that another session moved elsewhere, and names the new home", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h, unit } = await inboxes(), request = await moveRequest(h.context, "personal", one, "project");
      const { context, writes } = raced(h, { observations, rival: async () => expect(await routeEntry({ ...request, to: slugOf(unit) }, other(h))).toMatchObject({ state: "routed" }) });
      const result = await routeEntry(request, context);
      return { writes, assertRefused: async () => {
        expect(result).toMatchObject({ state: "refused", code: "entry-gone", reason: expect.stringContaining(slugOf(unit)), home: { section: "Inbound" } });
        expect(await ids(h.context, "project")).toEqual([three]);
        const home = /`arc inbox (\S+)`/u.exec(remedyOf(result))?.[1] ?? "";
        expect(await routeEntry(await moveRequest(h.context, home, one, "project"), h.context), "named at its new home, it moves").toMatchObject({ state: "routed" });
      } };
    });
  });

  it("refuses a personal entry that another session queued, and leaves the entry and the queue as they were", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h } = await inboxes(), request = await moveRequest(h.context, "personal", one, "project");
      const { context, writes } = raced(h, { observations, rival: () => setQueue(other(h), [two, one]) });
      const result = await routeEntry(request, context);
      return { writes, assertRefused: async () => {
        expect(result).toMatchObject({ state: "refused", code: "entry-queued" });
        expect(await listedEntry(h.context, "personal", one)).toMatchObject({ version: request.expectedVersion });
        expect(await listErrandQueue(h.context)).toMatchObject({ members: [{ id: two }, { id: one }] });
        await setQueue(h.context, [two]);
        expect(await routeEntry(request, h.context), "off the queue, it moves").toMatchObject({ state: "routed" });
        expect(await listErrandQueue(h.context)).toMatchObject({ members: [{ id: two }] });
      } };
    });
  });

  it("refuses to fold an entry that someone has started meanwhile, before any of its text is copied", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h, unit } = await inboxes(), errand = await h.errand("fix");
      const { context, writes } = raced(h, { observations, rival: async () => {
        const started = await prepareErrandAdoption({ slug: slugOf(errand), from: `personal:${one}` }, other(h));
        if (started.status === "refused") throw new Error(started.refusal.condition);
        success(await h.other.batch({ writes: started.result.writes, provenance: { verb: "errand-open", lifecycleAction: "update" } }));
      } });
      const result = await routeEntry(await moveRequest(h.context, "personal", one, slugOf(unit)), context);
      return { writes, assertRefused: async () => {
        expect(result).toMatchObject({ state: "refused", code: "entry-held", errand: slugOf(errand) });
        expect([await ids(h.context, slugOf(unit)), await ids(h.context, slugOf(errand))]).toEqual([[], [one]]);
      } };
    });
  });

  it("refuses a destination that has stopped taking entries, and moves the entry to another", async () => {
    await expectObservationsToRefuse(async observations => {
      const { h, unit } = await inboxes(), request = await moveRequest(h.context, "personal", one, slugOf(unit));
      const { context, writes } = raced(h, { observations, rival: async () => success(await h.other.write({ ...recordPut(unit, {
        content: makeMetaFixture(slugOf(unit), { state: "Integrating", owner: "test-user" }) }), provenance: testProvenance })) });
      const result = await routeEntry(request, context);
      return { writes, assertRefused: async () => {
        expect(result).toMatchObject({ state: "refused", code: "destination-refused" });
        expect(await ids(h.context, "personal")).toEqual([one, two]);
        expect(await routeEntry({ ...request, to: "project" }, h.context)).toMatchObject({ state: "routed" });
      } };
    });
  });

  it("refuses to take an entry from a unit's list once someone else has started the unit", async () => {
    await expectObservationsToRefuse(async observations => {
      const h = await createInboxRaceHarness(); await h.inbox("project", entry(three, "Three"));
      const unit = await h.workUnit("backlogged", "alice", "backlog", entry(one, "One"), "Planning");
      const { context, writes } = raced(h, { observations, rival: async () => success(await h.other.write({ ...recordPut(unit, { placement: { kind: "active" },
        content: makeMetaFixture(slugOf(unit), { state: "Planning", owner: "alice", currentWorkflow: "draft-design" }) }), provenance: testProvenance })) });
      const result = await routeEntry(await moveRequest(h.context, slugOf(unit), one, "project"), context);
      return { writes, assertRefused: async () => {
        expect(result).toMatchObject({ state: "refused", code: "owner-required", reason: expect.stringContaining("alice") });
        expect([await ids(h.context, slugOf(unit)), await ids(h.context, "project")]).toEqual([[one], [three]]);
      } };
    });
  });
});

describe("an entry that a partial Errand holds in this clone", () => {
  async function heldInClone(origin: Parameters<typeof partialErrandMarker>[1]) {
    const { h } = await inboxes(), root = h.fixture.root;
    const context: InboxContext = { ...h.context, checkout: { root, exec: makeGitExec(root) } };
    await writeWorktreeMarker(root, partialErrandMarker("small-fix", origin));
    return { h, root, context };
  }

  it.each([["by its ID", (version: string) => ({ originEntry: `personal:${one}`, originEntryVersion: version })],
    ["by its title alone", () => ({ originEntry: "One", originEntrySourceDigest: `sha256:${"a".repeat(64)}` })]] as const)("is left where it is when the marker names it %s, and moves once that Errand is gone", async (_how, origin) => {
    const { h, root, context } = await heldInClone(origin("v1:0123456789abcdef"));
    const request = await moveRequest(h.context, "personal", one, "project");
    expect(await routeEntry(request, context)).toMatchObject({ state: "refused", code: "entry-in-flight", errand: "small-fix", reason: expect.stringContaining("small-fix") });
    expect(await routeEntry(await moveRequest(h.context, "personal", two, "project"), context), "another entry moves").toEqual(expect.not.objectContaining({ warnings: expect.anything() }));
    expect(await ids(h.context, "personal")).toEqual([one]);
    await rm(resolveWorktreeMarkerPath(root));
    expect(await routeEntry(request, context)).toMatchObject({ state: "routed" });
  });

  it("is moved with a warning beside the result when the marker cannot be read", async () => {
    const { h, root, context } = await heldInClone({ originEntry: `personal:${one}`, originEntryVersion: "v1:0123456789abcdef" });
    await rm(resolveWorktreeMarkerPath(root));
    await writeFile(resolveWorktreeMarkerPath(root), "{ not JSON");
    expect(await routeEntry(await moveRequest(h.context, "personal", one, "project"), context)).toMatchObject({ state: "routed",
      warnings: [{ code: "partial-errand-unread", reason: expect.stringContaining(resolveWorktreeMarkerPath(root)) }] });
    const lost: InboxContext = { ...h.context, checkout: { root: join(root, "missing"), exec: makeGitExec(root) } };
    expect(await routeEntry(await moveRequest(h.context, "personal", two, "project"), lost)).toMatchObject({ state: "routed",
      warnings: [{ code: "partial-errand-unread", reason: expect.stringContaining("primary checkout") }] });
  });
});

it("lets only an open Errand's owner route an entry out of its description, and anyone add a copy", async () => {
  const { h } = await inboxes(), errand = await h.errand("fix", entry("55555555", "Held"));
  h.fixture.identity("bob");
  const bob: InboxContext = { ...h.context, identity: "bob" }, request = await moveRequest(bob, slugOf(errand), "55555555", "project");
  const refused = await routeEntry(request, bob);
  expect(refused).toMatchObject({ state: "refused", code: "owner-required", reason: expect.stringContaining("test-user"), remedy: { text: expect.stringContaining("on stdin") } });
  expect(await ids(bob, slugOf(errand))).toEqual(["55555555"]);
  expect(await routeEntry({ to: "project", content: entry("55555555", "Held").replace(/- _Id:_.*\n/u, "") }, bob)).toMatchObject({ state: "routed" });
  h.fixture.identity("test-user");
  expect(await routeEntry(request, h.context), "its owner may").toMatchObject({ state: "routed" });
});

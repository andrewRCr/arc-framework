/** two sessions, or two clones, that each delete old receipts never stand in each other's way */
import { expect, it } from "vitest";
import { routeEntry } from "../../src/lib/inbox/route.js";
import type { InboxContext } from "../../src/lib/inbox/types.js";
import type { Store } from "../../src/lib/store/contract.js";
import { OwnerIdentitySchema, recordReferences, type OwnerIdentity, type RecordReference } from "../../src/lib/store/identity.js";
import { writeRoutingReceipt } from "../../src/lib/store/kinds/routing-receipt.js";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";
import { entry } from "../helpers/inbox-harness.js";
import { createInboxRaceHarness, raceWrites } from "../helpers/inbox-race.js";
import { listed, moveRequest } from "../helpers/inbox-route.js";
import { capturedEntries } from "../helpers/store/ref-fixture-plant.js";
import { plantRef } from "../helpers/store/ref-plant.js";
import { refSyncFixture } from "../helpers/store/ref-sync.js";
import { success, testProvenance } from "../helpers/store/suite-tools.js";
import { timeLimit } from "../helpers/time-limit.js";

const one = "11111111", two = "22222222", old = "old-one";
const now = new Date("2026-02-01T12:00:00Z");

/** save a receipt, 40 days old, of an entry that no list has any more */
async function plantOld(store: Store, owner: OwnerIdentity): Promise<RecordReference> {
  const reference = owner.type === "person" ? recordReferences["personal/routing-receipt"](owner, old) : recordReferences["project-inbox/routing-receipt"](owner, old);
  success(await store.write({ action: "put", expected: null, provenance: testProvenance, reference, content: writeRoutingReceipt({ entryId: "aaaaaaaa",
    source: { list: "project", section: "Inbox" }, destination: { list: "00000000-0000-4000-8000-00000000abcd", section: "Inbound" }, time: "2025-12-23T12:00:00.000Z" }) }));
  return reference;
}

async function inboxes() {
  const h = await createInboxRaceHarness();
  await h.inbox("personal", `${entry(one, "One")}\n\n${entry(two, "Two")}`);
  return { h, receipt: await plantOld(h.fixture.store, (await h.inbox("project", "")).reference.owner) };
}

it("goes again and lands when another session deletes the same receipt after the move's check", async () => {
  const { h, receipt } = await inboxes();
  const race = raceWrites(h.fixture.store, { rival: async () => {
    const { version } = success(await h.other.read({ reference: receipt }));
    success(await h.other.write({ action: "remove", reference: receipt, expected: version, provenance: testProvenance }));
  } });
  expect(await routeEntry(await moveRequest(h.context, "personal", one, "project"), { ...h.context, store: race.store })).toMatchObject({ state: "routed" });
  expect(race.writes).toMatchObject([{ landed: false, merged: [] },
    { landed: true, merged: [], reads: expect.arrayContaining(["personal/inbox", "project-inbox/inbox", "personal/routing-receipt", "project-inbox/routing-receipt"]) }]);
  expect(await listed(h.context, "project")).toMatchObject([{ id: one }]);
});

it("deletes nothing while one item's stored metadata is damaged, and the move lands", async () => {
  const { h, receipt } = await inboxes(), unit = await h.workUnit("damaged");
  const { ref, metadataPath } = expandStoredPath(unit.reference, { registry: h.fixture.ports.registry }), entries = await capturedEntries(h.fixture, ref);
  await plantRef(h.fixture.root, ref, entries.map(file => file.path === metadataPath ? { path: metadataPath, content: "not JSON" } : file));
  expect(await routeEntry(await moveRequest(h.context, "personal", one, "project"), h.context)).toMatchObject({ state: "routed" });
  expect(await h.fixture.store.read({ reference: receipt })).toMatchObject({ status: "ok" });
});

it("syncs two clones that each moved an entry and deleted the same receipts, without a conflict", async () => {
  const h = await refSyncFixture(), person = OwnerIdentitySchema.parse({ type: "person", name: "andrew" });
  const clone = (store: Store): InboxContext => ({ store, identity: "andrew", now: () => now }), a = clone(h.a.store), b = clone(h.b.store);
  const put = (reference: RecordReference, content: string) => h.a.store.write({ action: "put", reference, expected: null, content, provenance: testProvenance });
  const personal = recordReferences["personal/inbox"](person);
  success(await put(personal, `## Work Unit\n\n${entry(one, "One")}\n\n${entry(two, "Two")}\n`));
  const owner = OwnerIdentitySchema.parse({ type: "project", name: "project" });
  success(await put(recordReferences["project-registry/identity"](owner), JSON.stringify({ projectId: "34567890-1234-4234-8234-123456789abc" })));
  const { reference: project } = success(await put(recordReferences["project-inbox/inbox"](owner), "## Inbox\n"));
  const receipts = [await plantOld(h.a.store, person), await plantOld(h.a.store, project.owner)];
  success(await h.a.store.push()); success(await h.b.store.pull());
  expect(await routeEntry(await moveRequest(a, "personal", one, "project"), a)).toMatchObject({ state: "routed" });
  expect(await routeEntry(await moveRequest(b, "personal", two, "project"), b)).toMatchObject({ state: "routed" });
  success(await h.a.store.push()); success(await h.b.store.pull()); success(await h.b.store.push()); success(await h.a.store.pull());
  for (const context of [a, b]) {
    expect((await listed(context, "project")).map(({ id }) => id).sort()).toEqual([one, two]);
    expect(await listed(context, "personal")).toEqual([]);
    for (const reference of [personal, project]) expect(success(await context.store.read({ reference })).conflicts).toEqual([]);
    for (const reference of receipts) expect(await context.store.read({ reference })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
  }
}, timeLimit("derived147790ms"));

/** a queue set preserves unchanged ranks and bytes, and replaces only the queue it was built from */
import { describe, expect, it } from "vitest";
import { createInboxHarness, entry } from "../../../helpers/inbox-harness.js";
import { asSeen, personal, queueVersion as listedVersion, seedQueue, setQueue } from "../../../helpers/inbox-queue.js";
import { createCountingStore } from "../../../helpers/store/counting-store.js";
import { success } from "../../../helpers/store/suite-tools.js";
import { listErrandQueue, setErrandQueue } from "../../../../src/lib/inbox/queue.js";
import { recordReferences, OwnerIdentitySchema } from "../../../../src/lib/store/identity.js";
import { resolveQueueExecutionOffer } from "../../../../src/lib/inbox/offer.js";
import type { Store } from "../../../../src/lib/store/contract.js";
import type { InboxContext } from "../../../../src/lib/inbox/types.js";

/** members of the personal inbox as they are listed now, for a set at a version the test names */
const request = async (context: InboxContext, ...ids: string[]) => ({ schemaVersion: 1, members: await asSeen(context, personal(...ids)) });
const setListed = (context: InboxContext, ...ids: string[]) => setQueue(context, personal(...ids));
describe("identity Errand queue", () => {
  it.each(["\n", "\r\n"])("retains heading-spanning comments when reranking a queue member with %j endings", async (newline) => {
    const h = createInboxHarness();
    await h.inbox("personal", [entry("11111111", "One"), entry("22222222", "Two"), entry("33333333", "Three")].join("\n\n"));
    expect(await setListed(h.context, "11111111", "22222222", "33333333")).toMatchObject({ state: "set" });
    const ref = recordReferences["personal/errand-queue"](OwnerIdentitySchema.parse({ type: "person", name: "test-user" }));
    const prior = success(await h.context.store.read({ reference: ref }));
    const comment = "<!--\n- _Id:_ `deadbeef`\nKeep this heading note.\n-->";
    success(await h.context.store.write({ action: "put", reference: ref, expected: prior.version,
      content: prior.content.replace("### **Two**", `### **Two** ${comment}`).replaceAll("\n", newline),
      provenance: { verb: "edit", lifecycleAction: "edit" } }));
    expect(await setListed(h.context, "22222222", "11111111", "33333333")).toMatchObject({ state: "set" });
    const saved = success(await h.context.store.read({ reference: ref }));
    expect(saved.content).toContain(comment.replaceAll("\n", newline));
    expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed", members: [{ id: "22222222" }, { id: "11111111" }, { id: "33333333" }] });
  });
  it("repairs an admitted malformed rank through the whole-queue setter without overwriting a lost version", async () => {
    const h = createInboxHarness();
    await h.inbox("personal", [entry("11111111", "One"), entry("22222222", "Two")].join("\n\n"));
    await setListed(h.context, "11111111", "22222222");
    const ref = recordReferences["personal/errand-queue"](OwnerIdentitySchema.parse({ type: "person", name: "test-user" }));
    const prior = success(await h.context.store.read({ reference: ref }));
    const outside = "Queue instructions.\n<!-- Preserve this note. -->\n";
    success(await h.context.store.write({ action: "put", reference: ref, expected: prior.version,
      content: outside + prior.content.replace(/- _Rank:_ `[^`]+`/u, '- _Rank:_ `bad rank`'), provenance: { verb: "edit", lifecycleAction: "edit" } }));
    const malformed = await listErrandQueue(h.context);
    expect(malformed).toMatchObject({ state: "refused", code: "record-malformed",
      remedy: { text: expect.stringContaining("foundVersion") }, foundVersion: success(await h.context.store.read({ reference: ref })).version });
    if (malformed.state !== "refused" || malformed.foundVersion === undefined) throw new Error("Expected a malformed queue's version.");
    const malformedVersion = success(await h.context.store.version());
    expect(await setErrandQueue({ schemaVersion: 1, members: [{ inbox: "wrong", id: "11111111" }], expectedVersion: malformed.foundVersion }, h.context)).toMatchObject({ state: "refused", code: "invalid-input" });
    expect(success(await h.context.store.version())).toBe(malformedVersion);
    const repaired = await setErrandQueue({ ...await request(h.context, "22222222", "11111111"), expectedVersion: malformed.foundVersion }, h.context);
    expect(repaired).toMatchObject({ state: "set", members: [{ id: "22222222" }, { id: "11111111" }] });
    const saved = success(await h.context.store.read({ reference: ref }));
    expect(saved.content).toContain(outside);
    expect(saved.content).not.toContain("bad rank");
    expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed", members: [{ id: "22222222" }, { id: "11111111" }] });
    expect(await resolveQueueExecutionOffer(h.context)).toMatchObject({ status: "ok", result: { nextOffer: { key: "personal:22222222" } } });
    const racing = Object.create(h.context.store) as Store;
    racing.batch = async input => {
      success(await h.context.store.write({ action: "remove", reference: ref, expected: saved.version, provenance: { verb: "edit", lifecycleAction: "edit" } }));
      return h.context.store.batch(input);
    };
    expect(await setErrandQueue({ ...await request(h.context, "11111111"), expectedVersion: saved.version }, { ...h.context, store: racing }))
      .toMatchObject({ state: "refused", code: "queue-changed", remedy: { argv: ["arc", "errand", "queue", "--json"], text: expect.stringContaining("rebuild the members") } });
    expect(await h.context.store.read({ reference: ref })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
    expect(await setListed(h.context, "11111111")).toMatchObject({ state: "set", members: [{ id: "11111111" }] });
  });
  it("sets, shows rank order, and moves only the member outside the earliest longest subsequence", async () => {
    const h = createInboxHarness(); await h.inbox("personal", [entry("11111111", "One"), entry("22222222", "Two"), entry("33333333", "Three")].join("\n\n"));
    const initial = await setListed(h.context, "11111111", "22222222", "33333333");
    expect(initial).toMatchObject({ state: "set", members: [{ id: "11111111" }, { id: "22222222" }, { id: "33333333" }] });
    if (initial.state === "refused") return;
    const changed = await setListed(h.context, "22222222", "11111111", "33333333");
    if (changed.state === "refused") throw new Error(changed.reason);
    expect(changed.members.map(({ id }) => id)).toEqual(["22222222", "11111111", "33333333"]);
    expect(changed.members.find(({ id }) => id === "11111111")?.rank).toBe(initial.members[0]?.rank);
    expect(changed.members.find(({ id }) => id === "33333333")?.rank).toBe(initial.members[2]?.rank);
    expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed", members: changed.members });
  });
  it("refuses both inboxes' entries of one ID; choosing one then succeeds", async () => {
    const h = createInboxHarness(); await h.inbox("personal"); await h.inbox("project");
    const members = await asSeen(h.context, [{ inbox: "personal", id: "12345678" }, { inbox: "project", id: "12345678" }]);
    expect(await setErrandQueue({ schemaVersion: 1, members, expectedVersion: null }, h.context)).toMatchObject({ state: "refused", reason: expect.stringContaining("personal:12345678"), remedy: { text: expect.stringContaining("project:12345678") } });
    expect(await setErrandQueue({ schemaVersion: 1, members: members.slice(0, 1), expectedVersion: null }, h.context)).toMatchObject({ state: "set", members: [{ inbox: "personal", id: "12345678" }] });
  });
  it("keeps ranks in the stored bytes of untouched queue entries", async () => {
    const h = createInboxHarness(); await h.inbox("personal", [entry("11111111"), entry("22222222")].join("\n\n"));
    await setListed(h.context, "11111111");
    const ref = recordReferences["personal/errand-queue"](OwnerIdentitySchema.parse({ type: "person", name: "test-user" }));
    const before = success(await h.context.store.read({ reference: ref }));
    await setListed(h.context, "11111111", "22222222");
    const after = success(await h.context.store.read({ reference: ref }));
    expect(after.content).toContain(before.content.trim());
  });
});

it("reads the receipts once, however many entries join", async () => {
  const h = createInboxHarness(), ids = ["11111111", "22222222", "33333333"];
  await h.inbox("personal", ids.map(id => entry(id, id)).join("\n\n"));
  const members = await asSeen(h.context, personal(...ids)), counting = createCountingStore(h.context.store);
  expect(await setErrandQueue({ schemaVersion: 1, members, expectedVersion: null }, { ...h.context, store: counting.store })).toMatchObject({ state: "set" });
  const listed = counting.observations().flatMap(({ operation, input }) => operation === "list" ? [input.kind] : []);
  expect(listed.filter(kind => kind?.endsWith("routing-receipt")).sort()).toEqual(["personal/routing-receipt", "project-inbox/routing-receipt"]);
});

it("lands one of two sets built from one listing and refuses the other whole, though they move different members", async () => {
  const h = createInboxHarness();
  await h.inbox("personal", ["11111111", "22222222", "33333333", "44444444"].map((id) => entry(id, id)).join("\n\n"));
  await setListed(h.context, "11111111", "22222222", "33333333", "44444444");
  const listed = await listedVersion(h.context), orders = [["22222222", "11111111", "33333333", "44444444"], ["11111111", "22222222", "44444444", "33333333"]];
  const results = await Promise.all(orders.map(ids => setErrandQueue({ schemaVersion: 1, members: personal(...ids), expectedVersion: listed }, h.context)));
  expect(results.map(result => result.state === "refused" ? result.code : result.state).sort()).toEqual(["queue-changed", "set"]);
  const landed = orders[results.findIndex(({ state }) => state === "set")];
  expect(await listErrandQueue(h.context)).toMatchObject({ state: "listed", members: landed?.map(id => ({ id })) });
});

it("offers a member again once the conflict about its queue place or its entry is settled", async () => {
  const h = createInboxHarness();
  const inbox = await h.inbox("personal", ["11111111", "44444444"].map((id) => entry(id, id)).join("\n\n"));
  const queue = await seedQueue(h.context, personal("11111111", "44444444"));
  const listed = await listErrandQueue(h.context), rank = listed.state === "listed" ? listed.members[1]?.rank ?? "" : "";
  for (const suffix of ["1", "2"]) success(await h.context.store.write({ action: "put", reference: queue.reference, expected: queue.version,
    content: queue.content.replace(`\`${rank}\``, `\`${rank}${suffix}\``), provenance: { verb: "edit", lifecycleAction: "edit" } }));
  expect(success(await h.context.store.read({ reference: queue.reference })).conflicts).toHaveLength(1);
  const shown = await listErrandQueue(h.context), settles = shown.state === "listed" ? shown.conflicts.map(({ id }) => id) : [];
  expect(await setQueue(h.context, personal("44444444"), { settles })).toMatchObject({ state: "set" });
  expect(success(await h.context.store.read({ reference: queue.reference })).conflicts).toEqual([]);
  expect(await resolveQueueExecutionOffer(h.context)).toMatchObject({ result: { nextOffer: { key: "personal:44444444" } } });
  const source = success(await h.context.store.read({ reference: inbox.reference }));
  await Promise.all(["First edit", "Second edit"].map(prose => h.context.store.write({ action: "put", reference: source.reference,
    expected: source.version, content: source.content.replace(entry("44444444", "44444444"), entry("44444444", "44444444", prose)),
    provenance: { verb: "edit", lifecycleAction: "edit" } })));
  const conflicted = success(await h.context.store.read({ reference: source.reference }));
  expect(conflicted.conflicts).toHaveLength(1);
  expect(await setListed(h.context, "44444444")).toMatchObject({ state: "set" });
  expect(success(await h.context.store.read({ reference: source.reference })).conflicts).toEqual(conflicted.conflicts);
  expect(await resolveQueueExecutionOffer(h.context)).toMatchObject({ result: { nextOffer: null, skipped: [{ id: "44444444" }] } });
  success(await h.context.store.write({ action: "put", reference: conflicted.reference, expected: conflicted.version,
    content: conflicted.content, resolves: conflicted.conflicts, provenance: { verb: "resolve", lifecycleAction: "edit" } }));
  expect(await resolveQueueExecutionOffer(h.context)).toMatchObject({ result: { nextOffer: { key: "personal:44444444" } } });
});

describe("Errand queue replacement against a listed version", () => {
  it("refuses a set that names no listed version and writes nothing, so another session's member survives", async () => {
    const h = createInboxHarness();
    await h.inbox("personal", [entry("11111111", "One"), entry("22222222", "Two"), entry("33333333", "Three")].join("\n\n"));
    expect(await setListed(h.context, "11111111", "22222222")).toMatchObject({ state: "set" });
    const before = success(await h.context.store.version());
    expect(await setErrandQueue(await request(h.context, "11111111", "33333333"), h.context)).toMatchObject({ state: "refused", code: "invalid-input",
      remedy: { argv: ["arc", "errand", "queue", "--json"], text: expect.stringMatching(/`arc errand queue --json`, rebuild the members from that listing[^.]*`version` as `expectedVersion`/u) } });
    expect(success(await h.context.store.version())).toBe(before);
    expect(await listErrandQueue(h.context)).toMatchObject({ members: [{ id: "11111111" }, { id: "22222222" }] });
  });

  it("refuses members built from a superseded listing, then accepts them rebuilt from the current one", async () => {
    const h = createInboxHarness();
    await h.inbox("personal", [entry("11111111", "One"), entry("22222222", "Two"), entry("33333333", "Three")].join("\n\n"));
    const empty = await listErrandQueue(h.context);
    expect(empty).toMatchObject({ state: "listed", members: [], version: null });
    const first = await setErrandQueue({ ...await request(h.context, "11111111"), expectedVersion: null }, h.context);
    if (first.state === "refused") throw new Error(first.reason);
    const read = await listErrandQueue(h.context);
    expect(read).toMatchObject({ state: "listed", version: first.version });
    if (read.state === "refused" || read.version === null) throw new Error("Expected a listed queue version.");

    const other = await setListed(h.context, "11111111", "22222222");
    expect(other).toMatchObject({ state: "set", members: [{ id: "11111111" }, { id: "22222222" }] });
    const stale = await setErrandQueue({ ...await request(h.context, "11111111", "33333333"), expectedVersion: read.version }, h.context);
    expect(stale).toMatchObject({ state: "refused", code: "queue-changed",
      remedy: { argv: ["arc", "errand", "queue", "--json"], text: expect.stringContaining("expectedVersion") } });
    expect(await listErrandQueue(h.context)).toMatchObject({ members: [{ id: "11111111" }, { id: "22222222" }] });
    expect(await setErrandQueue({ ...await request(h.context, "11111111"), expectedVersion: null }, h.context))
      .toMatchObject({ state: "refused", code: "queue-changed" });

    const reread = await listErrandQueue(h.context);
    if (reread.state === "refused") throw new Error(reread.reason);
    const rebuilt = [...reread.members.map(({ id }) => id), "33333333"];
    const accepted = await setErrandQueue({ ...await request(h.context, ...rebuilt), expectedVersion: reread.version }, h.context);
    expect(accepted).toMatchObject({ state: "set", members: [{ id: "11111111" }, { id: "22222222" }, { id: "33333333" }] });
    expect(accepted.state === "set" && accepted.version !== reread.version).toBe(true);
  });

  it("refuses a first creation that another session's creation beat at write time, then keeps both entries rebuilt", async () => {
    const h = createInboxHarness();
    await h.inbox("personal", [entry("11111111", "One"), entry("22222222", "Two")].join("\n\n"));
    expect(await listedVersion(h.context)).toBeNull();
    const store = h.context.store, batch = store.batch.bind(store);
    let competed = false;
    const racing = { ...h.context, store: Object.assign(Object.create(store) as typeof store, { batch: async (...args: Parameters<typeof batch>) => {
      if (!competed) {
        competed = true;
        expect(await setErrandQueue({ ...await request(h.context, "11111111"), expectedVersion: null }, h.context)).toMatchObject({ state: "set" });
      }
      return batch(...args);
    } }) };
    const beaten = await setErrandQueue({ ...await request(h.context, "22222222"), expectedVersion: null }, racing);
    expect(competed).toBe(true);
    expect(beaten).toMatchObject({ state: "refused", code: "queue-changed",
      remedy: { argv: ["arc", "errand", "queue", "--json"], text: expect.stringContaining("rebuild the members from that listing") } });
    expect(JSON.stringify(beaten)).not.toContain("retry the whole batch");
    const listed = await listErrandQueue(h.context);
    if (listed.state === "refused") throw new Error(listed.reason);
    expect(listed.members.map(({ id }) => id)).toEqual(["11111111"]);
    const rebuilt = await setErrandQueue({ ...await request(h.context, ...listed.members.map(({ id }) => id), "22222222"), expectedVersion: listed.version }, h.context);
    expect(rebuilt).toMatchObject({ state: "set", members: [{ id: "11111111" }, { id: "22222222" }] });
  });

  it("refuses a set that raced another session's, then accepts it rebuilt from the queue as stored", async () => {
    const h = createInboxHarness();
    await h.inbox("personal", [entry("11111111", "One"), entry("22222222", "Two"), entry("33333333", "Three")].join("\n\n"));
    const first = await setErrandQueue({ ...await request(h.context, "11111111"), expectedVersion: null }, h.context);
    if (first.state === "refused") throw new Error(first.reason);
    const store = h.context.store, batch = store.batch.bind(store);
    let competed = false;
    const racing = { ...h.context, store: Object.assign(Object.create(store) as typeof store, { batch: async (...args: Parameters<typeof batch>) => {
      if (!competed) {
        competed = true;
        expect(await setErrandQueue({ ...await request(h.context, "11111111", "22222222"), expectedVersion: first.version }, h.context)).toMatchObject({ state: "set" });
      }
      return batch(...args);
    } }) };
    const raced = await setErrandQueue({ ...await request(h.context, "22222222", "11111111"), expectedVersion: first.version }, racing);
    expect(competed).toBe(true);
    expect(raced).toMatchObject({ state: "refused", code: "queue-changed",
      remedy: { argv: ["arc", "errand", "queue", "--json"] } });
    const listed = await listErrandQueue(h.context);
    if (listed.state === "refused") throw new Error(listed.reason);
    expect(listed.members.map(({ id }) => id)).toEqual(["11111111", "22222222"]);
    const rebuilt = await setErrandQueue({ ...await request(h.context, "11111111", "22222222", "33333333"), expectedVersion: listed.version }, h.context);
    expect(rebuilt).toMatchObject({ state: "set", members: [{ id: "11111111" }, { id: "22222222" }, { id: "33333333" }] });
    const settled = await listErrandQueue(h.context);
    expect(rebuilt.state === "set" && settled.state === "listed" && rebuilt.version === settled.version).toBe(true);
  });
});

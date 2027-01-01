/** the queue's own write takes back the approval of every entry that is in the queue no longer, and changes nothing else */
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { closeErrands, openErrands } from "../helpers/store/finished-errand-fixture.js";
import { raceWrites } from "../helpers/inbox-race.js";
import { seedQueue } from "../helpers/inbox-queue.js";
import { approve, clash, grantReference, member, ONE, openConflicts, queuedEntries, queueReference, standingOf, takeBack, THREE, TWO, writtenTogether } from "../helpers/store/queued-entries.js";
import { newerBuild, put } from "../helpers/store/shared-errand.js";
import { plantRef } from "../helpers/store/ref-plant.js";
import { success, testProvenance } from "../helpers/store/suite-tools.js";
import { wholeEntryGrant } from "../fixtures/autonomy-grant.js";
import { setErrandQueue } from "../../src/lib/inbox/queue.js";
import { SlugSchema } from "../../src/lib/kernel/schema/slug.js";
import { decodeChannel } from "../../src/lib/store/diagnostics.js";
import { createRefStore } from "../../src/lib/store/index.js";
import { writeEntryGrant } from "../../src/lib/store/kinds/autonomy/index.js";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";

const QUEUE = "personal/errand-queue", GRANT = "personal/autonomy-grant", CONFLICT = "personal/conflict-record";
afterEach(() => { vi.unstubAllEnvs(); });

describe("an approved entry that a set drops", () => {
  it("loses its grant in the same write, and the entries that stay keep theirs", async () => {
    const q = await queuedEntries(), { h: { a } } = q;
    for (const id of [ONE, TWO]) await approve(a, id);
    const kept = await standingOf(a, ONE);
    expect(await writtenTogether(a, () => q.queue(a, THREE, ONE))).toEqual([GRANT, QUEUE]);
    expect(await q.queued(a)).toEqual([THREE, ONE]);
    expect(await standingOf(a, TWO)).toEqual({ status: "none" });
    expect(await standingOf(a, ONE)).toEqual(kept);
  });
  it("has no grant when it is queued again", async () => {
    const q = await queuedEntries(), { h: { a } } = q;
    await approve(a, TWO);
    await q.queue(a, ONE);
    await q.queue(a, TWO, ONE);
    expect(await q.queued(a)).toEqual([TWO, ONE]);
    expect(await standingOf(a, TWO)).toEqual({ status: "none" });
  });
  it.each([["the grant that stands", "grant", [GRANT, CONFLICT, QUEUE]], ["no grant beside it", "nothing", [CONFLICT, QUEUE]]] as const)(
    "takes a conflict with it that has %s, in one write that reaches the other clone", async (_case, keeps, written) => {
      const q = await queuedEntries(), { h: { a, b } } = q;
      await clash(q, TWO, keeps);
      expect(await writtenTogether(b, () => q.queue(b, ONE))).toEqual(written);
      await q.share(b, a);
      for (const client of [a, b]) {
        expect(await standingOf(client, TWO)).toEqual({ status: "none" });
        expect(await openConflicts(client.store)).toBe(0);
      }
    });
  it("loses a grant that only a newer build can read", async () => {
    const q = await queuedEntries(), { h: { a } } = q;
    const newer = JSON.stringify({ ...JSON.parse(writeEntryGrant(wholeEntryGrant())) as object, formatVersion: 2 });
    for (const id of [ONE, TWO]) await put(newerBuild(a), grantReference(id), newer);
    expect(await writtenTogether(a, () => q.queue(a, ONE, THREE))).toEqual([GRANT, QUEUE]);
    expect(await standingOf(a, TWO)).toEqual({ status: "none" });
    expect(await standingOf(a, ONE)).toMatchObject({ status: "unreadable" });
  });
});

describe("an approved entry that left the queue some other way", () => {
  it("loses its grant at the next set, whatever that set changes", async () => {
    const q = await queuedEntries(), { h: { a } } = q;
    for (const id of [ONE, TWO]) await approve(a, id);
    await seedQueue(q.contextOf(a), [ONE, THREE].map(member));
    expect(await standingOf(a, TWO)).toMatchObject({ status: "usable" });
    expect(await writtenTogether(a, () => q.queue(a, THREE, ONE))).toEqual([GRANT, QUEUE]);
    expect(await standingOf(a, TWO)).toEqual({ status: "none" });
    expect(await standingOf(a, ONE)).toMatchObject({ status: "usable" });
  });
  it("loses it when that set queues it again", async () => {
    const q = await queuedEntries(), { h: { a } } = q;
    await approve(a, TWO);
    await seedQueue(q.contextOf(a), [member(ONE)]);
    await q.queue(a, ONE, TWO);
    expect(await standingOf(a, TWO)).toEqual({ status: "none" });
  });
});

describe("a grant that changes while a set is being written", () => {
  it("goes too where it was given for an entry the set drops", async () => {
    const q = await queuedEntries(), { h: { a } } = q, request = await q.request(a, ONE), other = { store: createRefStore(a.ports) };
    const { store, writes } = raceWrites(a.store, { rival: () => approve(other, TWO) });
    expect(await setErrandQueue(request, { ...q.contextOf(a), store })).toMatchObject({ state: "set", members: [{ id: ONE }] });
    expect(writes).toMatchObject([{ landed: false }, { landed: true }]);
    expect(await standingOf(a, TWO)).toEqual({ status: "none" });
  });
  it.each([["took it back", takeBack], ["approved its entry again", approve]] as const)("goes with its conflict where another session %s, which had no grant beside it", async (_case, meanwhile) => {
    const q = await queuedEntries(), { h: { b } } = q, other = { store: createRefStore(b.ports) };
    await clash(q, TWO, "nothing");
    const request = await q.request(b, ONE), { store } = raceWrites(b.store, { rival: () => meanwhile(other, TWO) });
    expect(await setErrandQueue(request, { ...q.contextOf(b), store })).toMatchObject({ state: "set" });
    expect(await standingOf(b, TWO)).toEqual({ status: "none" });
    expect(await openConflicts(b.store)).toBe(0);
  });
  it("does not hold up the set where its entry stays", async () => {
    const q = await queuedEntries(), { h: { a } } = q, request = await q.request(a, THREE, TWO, ONE), other = { store: createRefStore(a.ports) };
    const { store, writes } = raceWrites(a.store, { rival: () => approve(other, TWO) });
    expect(await setErrandQueue(request, { ...q.contextOf(a), store })).toMatchObject({ state: "set" });
    expect(writes).toMatchObject([{ landed: true }]);
    expect(await standingOf(a, TWO)).toMatchObject({ status: "usable" });
  });
  it("is left alone under another identity, and so is the queue", async () => {
    const q = await queuedEntries(), { h: { a } } = q;
    await approve(a, TWO);
    const request = await q.request(a, ONE), before = success(await a.store.version());
    const asBeth = createRefStore({ ...a.ports, identity: async () => SlugSchema.parse("beth") });
    expect(await setErrandQueue(request, { ...q.contextOf(a), store: asBeth })).toMatchObject({ state: "refused" });
    expect(success(await a.store.version())).toBe(before);
  });
});

describe("a set with no approval to take back", () => {
  it("writes the queue alone, and compares no more than it read before", async () => {
    const q = await queuedEntries(), { h: { a } } = q;
    await approve(a, ONE);
    for (const ids of [[THREE, ONE, TWO], [THREE, ONE, TWO]]) {
      const batch = vi.spyOn(a.store, "batch");
      await q.queue(a, ...ids);
      expect(batch.mock.calls.map(([{ writes, observations }]) => ({ writes: writes.map(({ action, reference }) => [action, reference]), observed: observations?.map(({ reference }) => reference) })))
        .toEqual([{ writes: [["put", queueReference]], observed: [queueReference] }]);
      expect(batch.mock.calls[0]?.[0].writes[0]).not.toHaveProperty("resolves");
      batch.mockRestore();
    }
  });
});

describe("a person's records that can't be read", () => {
  it.each([["have no metadata", null], ["have metadata that is no JSON", "not JSON"]] as const)("refuse a set as a read of the queue does, where they %s", async (_case, metadata) => {
    const q = await queuedEntries(), { h: { a } } = q, request = await q.request(a, ONE), { ref, metadataPath } = expandStoredPath(queueReference);
    const stored = (await a.exec("git", ["ls-tree", "-r", ref])).stdout.split("\n").flatMap(line => {
      const [, oid, path] = /^100644 blob (\S+)\t(.+)$/u.exec(line) ?? [];
      return oid === undefined || path === undefined || path === metadataPath ? [] : [{ path, oid, mode: "100644" as const }];
    });
    await plantRef(a.root, ref, [...stored, ...metadata === null ? [] : [{ path: metadataPath, content: metadata }]]);
    const store = createRefStore(a.ports), read = await store.read({ reference: queueReference });
    if (read.status === "ok") throw new Error("The queue was read");
    expect(await setErrandQueue(request, { ...q.contextOf(a), store })).toMatchObject({ state: "refused", code: read.refusal.code, reason: read.refusal.condition, remedy: read.refusal.remedy });
  });
});

describe("what a set costs", () => {
  it.each([["a queue that stands", false], ["the first queue", true]] as const)("is one listing of the queue and the grants together, for %s", async (_case, first) => {
    const q = await queuedEntries(), { h: { a } } = q;
    if (first) success(await a.store.write({ action: "remove", reference: queueReference, expected: success(await a.store.read({ reference: queueReference })).version, provenance: testProvenance }));
    const request = await q.request(a, THREE), { store, writes } = raceWrites(a.store, { rival: async () => undefined });
    expect(await setErrandQueue(request, { ...q.contextOf(a), store })).toMatchObject({ state: "set" });
    const [{ reads } = { reads: [] }] = writes;
    expect(reads.filter(kind => [QUEUE, GRANT, CONFLICT].includes(kind))).toEqual([QUEUE, GRANT, CONFLICT]);
  });
  /** set the queue through a store that has read nothing yet, and count the Git processes it starts and the grants its listing decodes */
  async function cost(q: Awaited<ReturnType<typeof queuedEntries>>, name: string, ids: readonly string[]) {
    const { root, ports } = q.h.a, trace = join(root, `${name}.json`), request = await q.request(q.h.a, ...ids);
    let grants = 0;
    const listen = (event: unknown): void => {
      const { key } = event as { key?: string }, read = key === undefined ? null : JSON.parse(key) as { mode?: string; reference?: { kind: string } };
      if (read?.mode === "listing" && read.reference?.kind === GRANT) grants += 1;
    };
    decodeChannel.subscribe(listen);
    vi.stubEnv("GIT_TRACE2_EVENT", trace);
    try { expect(await setErrandQueue(request, { ...q.contextOf(q.h.a), store: createRefStore(ports) })).toMatchObject({ state: "set" }); }
    finally { vi.unstubAllEnvs(); decodeChannel.unsubscribe(listen); }
    const events = (await readFile(trace, "utf8")).split("\n").filter(Boolean).map(line => JSON.parse(line) as { event: string });
    return { processes: events.filter(({ event }) => event === "start").length, grants };
  }
  it("grows with the person's open grants by one decode each, and with no finished work", async () => {
    const q = await queuedEntries(), { h: { a } } = q, ids = Array.from({ length: 12 }, (_, at) => (0xa0 + at).toString(16).padStart(8, "0"));
    await seedQueue(q.contextOf(a), ids.map(member));
    const turned = [...ids].reverse(), none = await cost(q, "none", turned);
    for (const id of ids.slice(0, 3)) await approve(a, id);
    const three = await cost(q, "three", ids);
    for (const id of ids.slice(3)) await approve(a, id);
    const twelve = await cost(q, "twelve", turned);
    await closeErrands(a.store, await openErrands(a.store, ["first-done", "second-done", "third-done"], true));
    const finished = await cost(q, "finished", ids);
    expect([none, three, twelve, finished].map(({ grants }) => grants)).toEqual([0, 3, 12, 12]);
    expect(new Set([none, three, twelve, finished].map(({ processes }) => processes)).size).toBe(1);
  }, 60_000);
});

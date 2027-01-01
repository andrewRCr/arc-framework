import { channel, subscribe, unsubscribe } from "node:diagnostics_channel";
import { expect, it, onTestFinished, vi } from "vitest";
import { createRefFixture, type RefConformanceFixture } from "../helpers/store/ref-fixture.js";
import { seed, success, update } from "../helpers/store/suite-tools.js";

import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { ConflictRecordSchema } from "../../src/lib/store/conflict.js";
import { RecordReferenceSchema, type RecordReference, type StateVersion } from "../../src/lib/store/identity.js";
import type { StoreResult } from "../../src/lib/store/refusal.js";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";
import { plantRef } from "../helpers/store/ref-plant.js";
import { capturedEntries } from "../helpers/store/ref-fixture-plant.js";

function observe(name: string): unknown[] {
  const events: unknown[] = [];
  const listener = (event: unknown) => { events.push(event); };
  subscribe(name, listener);
  onTestFinished(() => { unsubscribe(name, listener); });
  return events;
}

it("publishes each listing record decode and each blob parse", async () => {
  const f = await createRefFixture();
  const first = await seed(f, f.reference("work-item/meta", "first"));
  const second = await seed(f, f.reference("work-item/meta", "second"));
  const decodes = observe("arc:store:decode");
  const metadata = observe("arc:store:metadata-parse");
  const content = observe("arc:store:content-parse");

  const listing = success(await f.store.list({ family: "work-item" }));
  expect(listing).toMatchObject({ status: "complete", records: expect.arrayContaining([first, second]) });
  expect(decodes).toEqual(Array.from({ length: 2 }, () => ({ key: expect.any(String), session: null })));
  expect(new Set(decodes.map(event => JSON.stringify(event))).size).toBe(2);
  expect(metadata).toEqual(Array.from({ length: 2 }, () => ({ blobId: expect.stringMatching(/^[a-f0-9]{40}$/u), session: null })));
  expect(content).toEqual(Array.from({ length: 2 }, () => ({ blobId: expect.stringMatching(/^[a-f0-9]{40}$/u),
    kind: "work-item/meta", kept: false, session: null })));
});

it("publishes the name and size of each object it reads, once for each read", async () => {
  const f = await createRefFixture();
  const { reference } = await seed(f, f.reference("work-item/meta"));
  const { ref, path } = expandStoredPath(reference);
  const [blob] = (await f.ports.exec("git", ["rev-parse", `${ref}:${path}`])).stdout.trim().split("\n");
  const events = observe("arc:store:object-read") as { count: number; objects: { name: string; size: number }[] }[];

  for (let read = 0; read < 2; read += 1) success(await f.store.read({ reference }));

  const objects = events.flatMap(event => event.objects);
  expect(events.map(({ count }) => count)).toEqual(events.map(event => event.objects.length));
  expect(objects.filter(({ name }) => name === blob)).toHaveLength(2);
  for (const { name, size } of objects) expect((await f.ports.exec("git", ["cat-file", "-s", name])).stdout.trim()).toBe(String(size));
});

interface LogCase { finished: boolean; read: (f: RefConformanceFixture, meta: RecordReference, from: StateVersion, to: StateVersion) => Promise<StoreResult<unknown>> }
const besideLog: Record<string, LogCase> = {
  "a comparison of a live item's named kinds": { finished: false, read: (f, _, from, to) => f.store.changes({ from, to, kinds: ["work-item/meta"] }) },
  "a comparison of a finished item's named kinds": { finished: true, read: (f, _, from, to) => f.store.changes({ from, to, kinds: ["work-item/meta"] }) },
  "a read of a finished item's own record": { finished: true, read: (f, reference) => f.store.read({ reference }) },
  "a saved read of a live item's own record": { finished: false, read: (f, reference, _, asOf) => f.store.read({ reference, asOf }) },
  "a saved read of a finished item's own record": { finished: true, read: (f, reference, _, asOf) => f.store.read({ reference, asOf }) },
  "a saved listing of a live item's named kinds": { finished: false, read: (f, _, from, asOf) => f.store.list({ family: "work-item", kinds: ["work-item/meta"], asOf }) },
};

it.each(Object.entries(besideLog))("%s leaves the item's log unread", async (_, { finished, read }) => {
  const f = await createRefFixture(), from = await f.settle();
  const meta = await seed(f, f.reference("work-item/meta"));
  const log = await seed(f, RecordReferenceSchema.parse({ kind: "work-item/autonomy-log", owner: meta.reference.owner }));
  if (finished) success(await f.store.write({ ...update(f, meta, meta.content), placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } }));
  const to = await f.settle();
  const { stdout } = await f.ports.exec("git", ["hash-object", "--stdin"], { input: log.content });
  const events = observe("arc:store:object-read") as { objects: { name: string }[] }[];
  const logReads = () => events.splice(0).flatMap(({ objects }) => objects).filter(({ name }) => name === stdout.trim()).length;

  expect(JSON.stringify(success(await read(f, meta.reference, from, to)))).toContain(JSON.stringify(meta.content));
  expect(logReads()).toBe(0);
  success(await f.store.read({ reference: log.reference, asOf: to }));
  expect(logReads()).toBe(1);
});

it("publishes the stored ID parse during Errand claim lookup", async () => {
  const f = await createRefFixture({ "work-item/record": { parser: null } });
  const record = await seed(f, f.reference("work-item/record"));
  const events = observe("arc:store:content-parse");

  expect(success(await f.store.lookup({ kind: "claim", claim: {
    kind: "errand", slug: record.reference.owner.name, claimId: "1".repeat(32),
  } }))).toEqual({ reference: record.reference });
  const blobId = expect.stringMatching(/^[a-f0-9]{40}$/u);
  expect(events).toEqual([
    { blobId, kind: record.reference.kind, session: null, kept: false },
    { blobId, check: "claim-id", session: null, kept: false },
  ]);
});

it("publishes the two identity checks apart from the identity record parse", async () => {
  const f = await createRefFixture();
  const record = await seed(f, f.reference("project-registry/identity"));
  const events = observe("arc:store:content-parse");
  const listing = success(await f.store.list({ family: "project-registry", kind: "project-registry/identity" }));

  expect(listing).toMatchObject({ status: "complete", records: [record] });
  const blobId = expect.stringMatching(/^[a-f0-9]{40}$/u);
  expect(events).toEqual([
    { blobId, check: "project-identity", session: null, kept: false },
    { blobId, kind: record.reference.kind, session: null, kept: false },
    { blobId, check: "project-identity", session: null, kept: false },
  ]);
  expect(new Set(events.map(event => (event as { blobId: string }).blobId)).size).toBe(1);
});

it("publishes a sibling conflict target parse and an archive folder decode", async () => {
  const f = await createRefFixture();
  const live = await seed(f, f.reference("work-item/meta", "live"));
  const archived = await seed(f, f.reference("work-item/meta", "archived"));
  success(await f.store.write({ ...update(f, archived, archived.content),
    placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } }));
  const { ref } = expandStoredPath(live.reference);
  const conflict = RecordReferenceSchema.parse({ owner: live.reference.owner, kind: "work-item/conflict-record", key: "deadbeef" });
  const path = "conflicts/deadbeef.json";
  const label = { actor: "andrew@clone", time: "2026-10-16T00:00:00.000Z" };
  const planted = await plantRef(f.root, ref, [...await capturedEntries(f, ref), {
    path, content: JSON.stringify(ConflictRecordSchema.parse({
      record: live.reference, location: { kind: "hunk", start: 0, end: 1 }, base: "base",
      current: { content: "ours", label }, incoming: { content: "theirs", label },
      baseVersion: null, currentLines: 1, incomingLines: 1,
    })),
  }]);
  const decodes = observe("arc:store:decode");
  const content = observe("arc:store:content-parse");

  const listing = success(await f.store.list({ family: "work-item", kind: "work-item/meta" }));
  expect(listing).toMatchObject({ status: "complete", records: expect.arrayContaining([
    expect.objectContaining({ reference: live.reference, conflicts: [conflict] }),
    expect.objectContaining({ reference: archived.reference, placement: expect.objectContaining({ kind: "completed" }) }),
  ]) });
  expect.soft(content.filter(event => "check" in (event as object))).toEqual([
    { blobId: planted.blobs.get(path), check: "conflict-target", session: null, kept: false },
  ]);
  expect.soft(decodes).toHaveLength(3);
  expect.soft(decodes).toContainEqual({ key: expect.stringContaining('"type":"archive-folder"'), session: null });
});

it("publishes change window replay content reads as decodes without a session", async () => {
  const f = await createRefFixture();
  const first = await seed(f, f.reference("project-registry/counter"));
  const from = await f.settle();
  const next = success(await f.store.write(update(f, first)));
  const to = await f.settle();
  const decodes = observe("arc:store:decode");
  const content = observe("arc:store:content-parse");

  expect(success(await f.store.changes({ from, to, references: [first.reference] }))).toMatchObject([
    { reference: first.reference, version: next.version },
  ]);
  expect(decodes).toEqual(Array.from({ length: 2 }, () => ({
    blobId: expect.stringMatching(/^[a-f0-9]{40}$/u), kind: first.reference.kind, session: null,
  })));
  expect(new Set(decodes.map(event => (event as { blobId: string }).blobId)).size).toBe(2);
  expect(content).toEqual([]);
});

it("reports an unavailable blob without publishing its decode", async () => {
  const f = await createRefFixture();
  const record = await seed(f, f.reference("work-item/meta"));
  await f.plant(record.reference, "unreadable");
  const decodes = observe("arc:store:decode");
  const content = observe("arc:store:content-parse");

  const listing = success(await f.store.list({ family: "work-item" }));
  expect(listing).toMatchObject({ status: "complete", records: [], diagnostics: [{ kind: "unreadable" }] });
  expect(decodes).toEqual([]);
  expect(content).toEqual([]);
});

function watchInactiveReadChannels() {
  const publications: string[] = [];
  for (const name of ["arc:store:decode", "arc:store:metadata-parse", "arc:store:content-parse"]) {
    const inactive = channel(name);
    expect(inactive.hasSubscribers).toBe(false);
    const publish = vi.spyOn(inactive, "publish").mockImplementation(() => { publications.push(name); });
    onTestFinished(() => { publish.mockRestore(); });
  }
  const keys: unknown[] = [];
  const stringify = JSON.stringify;
  const probe = vi.spyOn(JSON, "stringify").mockImplementation((...args: unknown[]) => {
    const [value] = args;
    if (typeof value === "object" && value !== null && "contentBlob" in value && "metadataBlob" in value) keys.push(value);
    return Reflect.apply(stringify, JSON, args) as string;
  });
  onTestFinished(() => { probe.mockRestore(); });
  return { publications, keys };
}

it("does no diagnostic work when no read channel has a subscriber", async () => {
  const f = await createRefFixture();
  const record = await seed(f, f.reference("work-item/meta"));
  const work = watchInactiveReadChannels();

  expect(success(await f.store.list({ family: "work-item" }))).toMatchObject({ status: "complete", records: [record] });
  expect(work).toEqual({ publications: [], keys: [] });
});

it("does no decode or parse diagnostic work for projection and pull subscribers alone", async () => {
  const f = await createRefFixture();
  const record = await seed(f, f.reference("work-item/meta"));
  observe("arc:store:projection-start");
  observe("arc:store:pull");
  const work = watchInactiveReadChannels();

  expect(success(await f.store.list({ family: "work-item" }))).toMatchObject({ status: "complete", records: [record] });
  expect(work).toEqual({ publications: [], keys: [] });
});

it.each([false, true])("publishes one canonical JSON parse with a kind parser present = %s", async withParser => {
  const f = await createRefFixture({ "work-item/record": { parser: withParser
    ? (text: string) => ({ success: true as const, data: JSON.parse(text) as unknown }) : null } });
  const record = await seed(f, f.reference("work-item/record"));
  const content = observe("arc:store:content-parse");

  expect(success(await f.store.list({ family: "work-item", kind: "work-item/record" }))).toMatchObject({
    status: "complete", records: [record],
  });
  expect(content).toEqual([{ blobId: expect.stringMatching(/^[a-f0-9]{40}$/u), kind: record.reference.kind,
    kept: false, session: null }]);
});

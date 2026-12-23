import { expect, it, onTestFinished } from "vitest";
import type { Channel } from "node:diagnostics_channel";
import type { GitBatchReadScope } from "../../src/lib/git/batch-reader.js";
import { withRefReadSession } from "../../src/lib/store/create.js";
import { contentParseChannel, metadataParseChannel, type ContentParseEvent, type MetadataParseEvent } from "../../src/lib/store/diagnostics.js";
import { ConflictRecordSchema } from "../../src/lib/store/conflict.js";
import { RecordReferenceSchema } from "../../src/lib/store/identity.js";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";
import { capturedEntries } from "../helpers/store/ref-fixture-plant.js";
import { createRefFixture } from "../helpers/store/ref-fixture.js";
import { plantRef } from "../helpers/store/ref-plant.js";
import { seed, success } from "../helpers/store/suite-tools.js";

function observe<T>(channel: Channel): T[] {
  const events: T[] = [];
  const collect = (event: unknown) => { events.push(event as T); };
  channel.subscribe(collect);
  onTestFinished(() => { channel.unsubscribe(collect); });
  return events;
}

it("parses the shared registry metadata once when reading two transitions", async () => {
  const f = await createRefFixture();
  const first = await seed(f, f.reference("lineage/transition", "first"));
  const second = await seed(f, f.reference("lineage/transition", "second"));
  const events = observe<MetadataParseEvent>(metadataParseChannel);
  await withRefReadSession(f.ports, async store => {
    for (const { reference, content } of [first, second]) {
      expect(success(await store.read({ reference })).content).toBe(content);
    }
  });
  expect(events.filter(event => event.session !== null)).toEqual([
    { blobId: expect.stringMatching(/^[a-f0-9]{40}$/u), session: expect.any(String) },
  ]);
});

it("checks the slug requirement per namespace for one parsed metadata blob", async () => {
  const f = await createRefFixture();
  const counter = await seed(f, f.reference("project-registry/counter"));
  const work = await seed(f, f.reference("work-item/meta"));
  const registry = expandStoredPath(counter.reference);
  const metadata = (await capturedEntries(f, registry.ref)).find(entry => entry.path === registry.metadataPath);
  if (!metadata || !("oid" in metadata)) throw new Error("Missing registry metadata fixture");
  const { ref, metadataPath } = expandStoredPath(work.reference);
  const entries = await capturedEntries(f, ref);
  await plantRef(f.root, ref, entries.map(entry => entry.path === metadataPath ? { ...metadata, path: metadataPath } : entry));

  const events = observe<MetadataParseEvent>(metadataParseChannel);
  await withRefReadSession(f.ports, async store => {
    expect(await store.read({ reference: work.reference })).toMatchObject({ status: "refused", refusal: { code: "namespace-corrupt" } });
    expect(success(await store.read({ reference: counter.reference }))).toEqual(counter);
  });
  expect(events).toEqual([{ blobId: metadata.oid, session: expect.any(String) }]);
});

it("runs the backend identity check once when listing the project identity", async () => {
  const f = await createRefFixture();
  const identity = await seed(f, f.reference("project-registry/identity"));
  const events = observe<ContentParseEvent>(contentParseChannel);
  await withRefReadSession(f.ports, async store => {
    expect(success(await store.list({ family: "project-registry", kind: "project-registry/identity" })))
      .toMatchObject({ records: [identity], diagnostics: [] });
  });
  expect(events.filter(event => "check" in event && event.check === "project-identity")).toEqual([
    { blobId: expect.stringMatching(/^[a-f0-9]{40}$/u), check: "project-identity", kept: true, session: expect.any(String) },
  ]);
});

it("parses one sibling conflict target across three records", async () => {
  const f = await createRefFixture();
  const primary = await seed(f, f.reference("work-item/meta"));
  const records = [primary];
  for (const key of ["first", "second"]) {
    records.push(await seed(f, RecordReferenceSchema.parse({ owner: primary.reference.owner, kind: "work-item/companion", key })));
  }
  const { ref } = expandStoredPath(primary.reference);
  const conflict = RecordReferenceSchema.parse({ owner: primary.reference.owner, kind: "work-item/conflict-record", key: "deadbeef" });
  const path = "conflicts/deadbeef.json";
  const label = { actor: "andrew@clone", time: "2026-10-16T00:00:00.000Z" };
  const planted = await plantRef(f.root, ref, [...await capturedEntries(f, ref), {
    path, content: JSON.stringify(ConflictRecordSchema.parse({
      record: primary.reference, location: { kind: "hunk", start: 0, end: 1 }, base: "base",
      current: { content: "ours", label }, incoming: { content: "theirs", label },
      baseVersion: null, currentLines: 1, incomingLines: 1,
    })),
  }]);
  const events = observe<ContentParseEvent>(contentParseChannel);
  await withRefReadSession(f.ports, async store => {
    for (const record of records) {
      expect(success(await store.read({ reference: record.reference })))
        .toEqual({ ...record, conflicts: record === primary ? [conflict] : [] });
    }
  });
  expect(events.filter(event => "check" in event && event.check === "conflict-target")).toEqual([
    { blobId: planted.blobs.get(path), check: "conflict-target", kept: true, session: expect.any(String) },
  ]);
});

it("parses the stored claim ID once across two Errand claim lookups", async () => {
  const f = await createRefFixture({ "work-item/record": { parser: null } });
  const record = await seed(f, f.reference("work-item/record"));
  const input = { kind: "claim", claim: { kind: "errand", slug: record.reference.owner.name, claimId: "1".repeat(32) } } as const;
  const events = observe<ContentParseEvent>(contentParseChannel);
  await withRefReadSession(f.ports, async store => {
    expect(success(await store.lookup(input))).toEqual({ reference: record.reference });
    expect(success(await store.lookup(input))).toEqual({ reference: record.reference });
  });
  expect(events.filter(event => "check" in event && event.check === "claim-id")).toEqual([
    { blobId: expect.stringMatching(/^[a-f0-9]{40}$/u), check: "claim-id", kept: true, session: expect.any(String) },
  ]);
});

it("canonicalizes a transition blob once across a point read and a listing", async () => {
  const f = await createRefFixture();
  const transition = await seed(f, f.reference("lineage/transition"));
  const { reference, content, fields } = transition;
  const { ref, path } = expandStoredPath(reference);
  const entries = await capturedEntries(f, ref);
  const noncanonical = JSON.stringify(JSON.parse(content) as unknown, null, 2);
  const planted = await plantRef(f.root, ref, entries.map(entry => entry.path === path ? { path, content: noncanonical } : entry));
  const events = observe<ContentParseEvent>(contentParseChannel);
  await withRefReadSession(f.ports, async store => {
    expect(success(await store.read({ reference }))).toMatchObject({ content, fields });
    expect(success(await store.list({ family: "lineage", kind: "lineage/transition" })))
      .toMatchObject({ records: [expect.objectContaining({ content, fields })], diagnostics: [] });
  });
  expect(events.filter(event => "kind" in event && event.kind === reference.kind)).toEqual([
    { blobId: planted.blobs.get(path), kind: reference.kind, kept: true, session: expect.any(String) },
  ]);
});

it("keeps text and parsed fields together when a replacement arrives before a second mode reads", async () => {
  const f = await createRefFixture();
  const record = await seed(f, f.reference("work-item/meta"));
  const { reference } = record;
  const { ref, path } = expandStoredPath(reference);
  const original = (await capturedEntries(f, ref)).find(entry => entry.path === path);
  if (!original || !("oid" in original)) throw new Error("Missing original record fixture");
  let reader: GitBatchReadScope | undefined;
  const ports: typeof f.ports = { ...f.ports, rawExec: (args, options) => {
    reader = options?.batchReader ?? reader;
    return f.ports.rawExec(args, options);
  } };
  const events = observe<ContentParseEvent>(contentParseChannel);
  await withRefReadSession(ports, async store => {
    expect(success(await store.read({ reference }))).toEqual(record);
    const content = f.content(reference, "changed");
    const { stdout } = await f.ports.rawExec(["hash-object", "-w", "--stdin"], { input: Buffer.from(content) });
    await f.ports.exec("git", ["update-ref", `refs/replace/${original.oid}`, Buffer.from(stdout).toString().trim()], { cwd: f.root });
    if (!reader) throw new Error("The point read did not open a reader");
    await reader.reset();
    expect(success(await f.store.read({ reference }))).toMatchObject({ content, fields: JSON.parse(content) as unknown });
    expect(success(await store.list({ family: "work-item" }))).toMatchObject({ records: [record], diagnostics: [] });
  });
  expect(events.filter(event => event.session !== null && "kind" in event && event.kind === reference.kind)).toEqual([
    { blobId: original.oid, kind: reference.kind, kept: true, session: expect.any(String) },
  ]);
});

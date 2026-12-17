import { expect, it, onTestFinished } from "vitest";
import { ArchiveQuarterSchema, ArchiveSequenceSchema, SlugSchema } from "../../src/lib/kernel/index.js";
import { ArchiveFolderMemo } from "../../src/lib/store/archive-folder-memo.js";
import { withRefReadSession } from "../../src/lib/store/create.js";
import { contentParseChannel, type ContentParseEvent } from "../../src/lib/store/diagnostics.js";
import { OwnerIdentitySchema } from "../../src/lib/store/identity.js";
import type { ArchivedFolder } from "../../src/lib/store/ref/archive-read.js";
import { createRefFixture } from "../helpers/store/ref-fixture.js";
import { seed, success } from "../helpers/store/suite-tools.js";

const quarter = ArchiveQuarterSchema.parse("2026-q1");
const archive = `refs/arc/archive/${quarter}`;

function observeContent(): ContentParseEvent[] {
  const events: ContentParseEvent[] = [];
  const collect = (event: unknown) => { events.push(event as ContentParseEvent); };
  contentParseChannel.subscribe(collect);
  onTestFinished(() => { contentParseChannel.unsubscribe(collect); });
  return events;
}

function archiveFolder(): ArchivedFolder {
  const uid = "12345678-1234-4234-8234-123456789abc", slug = SlugSchema.parse("ended");
  const placement = { kind: "completed" as const, quarter };
  const sequence = ArchiveSequenceSchema.parse("01");
  const metadataBlob = "a".repeat(40);
  return { ref: archive, root: `${sequence}_${slug}/`, owner: OwnerIdentitySchema.parse({ type: "work-item", name: slug, uid }),
    liveRef: `refs/arc/work/${uid}`, placement: { ...placement, sequence }, metadataBlob,
    metadata: { formatVersion: 1, slug, primary: { role: "work-item/meta", placement }, formats: {} },
    entries: [{ path: `metadata-${uid}.json`, oid: metadataBlob, mode: "100644" }],
  };
}

function readFolder(memo: ArchiveFolderMemo, decode: () => ArchivedFolder): ArchivedFolder {
  const folder = memo.read("archive-folder", decode);
  if (!folder || !("entries" in folder)) throw new Error("Missing decoded folder");
  return folder;
}

it("freezes returned records, nested fields, archive metadata and entries", async () => {
  const f = await createRefFixture({ "work-item/meta": { parser: () => ({ success: true, data: { detail: { value: 1 } } }) } });
  const live = await seed(f, f.reference("work-item/meta", "live"));
  const folder = readFolder(new ArchiveFolderMemo(), archiveFolder);
  const [entry] = folder.entries;
  if (!entry) throw new Error("Missing archive fixture entry");
  expect.soft(() => Object.assign(folder.metadata.formats, { changed: 3 })).toThrow(TypeError);
  expect.soft(() => folder.entries.pop()).toThrow(TypeError);
  expect.soft(() => Object.assign(entry, { path: "changed" })).toThrow(TypeError);
  await withRefReadSession(f.ports, async store => {
    const point = success(await store.read({ reference: live.reference }));
    expect.soft(() => Object.assign(point, { content: "changed" })).toThrow(TypeError);
    const fields = point.fields as { detail: { value: number } };
    expect.soft(() => Object.assign(fields.detail, { value: 3 })).toThrow(TypeError);
    const listing = success(await store.list({ family: "work-item", owner: live.reference.owner }));
    const listed = listing.status === "complete" ? listing.records[0] : undefined;
    if (!listed) throw new Error("Missing listed fixture record");
    expect.soft(() => Object.assign(listed, { content: "changed" })).toThrow(TypeError);
  });
});

it("gives each archive reader its own copy of a non-UTF-8 path", () => {
  const memo = new ArchiveFolderMemo();
  const folder = archiveFolder(), rawPath = Uint8Array.of(255);
  folder.entries.push({ path: new TextDecoder().decode(rawPath), rawPath, invalidName: true, oid: "b".repeat(40), mode: "100644" });
  const readPath = () => readFolder(memo, () => folder).entries.find(entry => entry.invalidName)?.rawPath;
  const firstPath = readPath();
  if (!firstPath) throw new Error("Missing raw path from archive fixture");
  expect(firstPath).toEqual(Uint8Array.of(255));
  firstPath[0] = 97;
  expect(readPath()).toEqual(Uint8Array.of(255));
});

it("runs a Map-valued parser for every read and reports that it did not keep the parse", async () => {
  const f = await createRefFixture({ "work-item/meta": { parser: () => ({ success: true, data: new Map([["value", 1]]) }) } });
  const { reference } = await seed(f, f.reference("work-item/meta"));
  const events = observeContent();
  await withRefReadSession(f.ports, async store => {
    const first = success(await store.read({ reference }));
    if (!(first.fields instanceof Map)) throw new Error("Expected Map fields");
    first.fields.set("value", 2);
    const second = success(await store.read({ reference }));
    expect.soft(second.fields).toEqual(new Map([["value", 1]]));
  });
  expect(events).toEqual(Array.from({ length: 2 }, () => ({
    blobId: expect.stringMatching(/^[a-f0-9]{40}$/u), kind: reference.kind, kept: false, session: expect.any(String),
  })));
});

it("keeps a successful parse with undefined fields across read modes", async () => {
  const f = await createRefFixture({ "work-item/meta": { parser: () => ({ success: true, data: undefined }) } });
  const record = await seed(f, f.reference("work-item/meta"));
  const events = observeContent();
  await withRefReadSession(f.ports, async store => {
    expect(success(await store.read({ reference: record.reference }))).toStrictEqual(record);
    expect(success(await store.list({ family: "work-item" }))).toMatchObject({ records: [record], diagnostics: [] });
    expect(success(await store.read({ reference: record.reference }))).toStrictEqual(record);
  });
  expect(events).toEqual([
    { blobId: expect.stringMatching(/^[a-f0-9]{40}$/u), kind: record.reference.kind, kept: true, session: expect.any(String) },
  ]);
});

it("runs a Map-valued parser again for each listing that excludes its record by placement", async () => {
  const f = await createRefFixture({ "work-item/meta": { parser: () => ({ success: true, data: new Map([["value", 1]]) }) } });
  const { reference } = await seed(f, f.reference("work-item/meta"));
  const events = observeContent();
  await withRefReadSession(f.ports, async store => {
    for (let listing = 0; listing < 2; listing++) {
      expect.soft(success(await store.list({ family: "work-item", filter: { locations: ["completed"] } })))
        .toMatchObject({ status: "absent" });
    }
  });
  expect(events).toEqual(Array.from({ length: 2 }, () => ({
    blobId: expect.stringMatching(/^[a-f0-9]{40}$/u), kind: reference.kind, kept: false, session: expect.any(String),
  })));
});

it("freezes an unreadable namespace's refusal that the session returns to each later lookup", async () => {
  const f = await createRefFixture();
  const record = await seed(f, f.reference("work-item/meta"));
  await f.plant(record.reference, "family-unreadable");
  const slug = SlugSchema.parse(record.reference.owner.name);
  await withRefReadSession(f.ports, async store => {
    const first = await store.lookup({ kind: "slug", slug });
    if (first.status !== "refused") throw new Error("Expected the unreadable namespace to refuse the lookup");
    const { condition } = first.refusal;
    expect.soft(() => Object.assign(first.refusal, { condition: "changed" })).toThrow(TypeError);
    expect(await store.lookup({ kind: "slug", slug })).toMatchObject({ status: "refused", refusal: { condition } });
  });
});

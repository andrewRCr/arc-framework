import { expect, it, onTestFinished } from "vitest";
import { withRefReadSession } from "../../src/lib/store/create.js";
import { decodeChannel, type DecodeEvent } from "../../src/lib/store/diagnostics.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import type { GitBatchReadScope } from "../../src/lib/git/batch-reader.js";
import type { ListInput } from "../../src/lib/store/index.js";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";
import { capturedEntries } from "../helpers/store/ref-fixture-plant.js";
import { removeLooseObject } from "../helpers/store/ref-plant.js";
import { createRefFixture } from "../helpers/store/ref-fixture.js";
import { seed, success, update } from "../helpers/store/suite-tools.js";

function observeDecodes(): DecodeEvent[] {
  const events: DecodeEvent[] = [];
  const collect = (event: unknown) => { events.push(event as DecodeEvent); };
  decodeChannel.subscribe(collect);
  onTestFinished(() => { decodeChannel.unsubscribe(collect); });
  return events;
}

it("decodes repeated point reads and repeated listings once per mode", async () => {
  const f = await createRefFixture();
  const record = await seed(f, f.reference("work-item/meta"));
  const events = observeDecodes();
  await withRefReadSession(f.ports, async store => {
    for (let read = 0; read < 2; read++) {
      expect(success(await store.read({ reference: record.reference }))).toEqual(record);
      expect(success(await store.list({ family: "work-item" }))).toMatchObject({ records: [record] });
    }
  });
  expect(events).toEqual([
    { session: expect.any(String), key: expect.stringContaining('"mode":"point"') },
    { session: expect.any(String), key: expect.stringContaining('"mode":"listing"') },
  ]);
});

it("preserves the point, listing, validation and saved-state answers for the same malformed blob", async () => {
  const f = await createRefFixture();
  const { reference } = await seed(f, f.reference("work-item/record"));
  await f.plant(reference, "malformed");
  const asOf = await f.settle();
  const live = await f.store.read({ reference });
  const list: ListInput = { family: "work-item", kind: "work-item/record" };
  const excluded: ListInput = { ...list, filter: { locations: ["planned"] } };
  const listing = await f.store.list(list);
  const validation = await f.store.list(excluded);
  const saved = await f.store.read({ reference, asOf });
  expect(live).toMatchObject({ status: "refused", refusal: { code: "record-malformed", remedy: { text: expect.stringContaining("Repair") } } });
  expect(listing).toMatchObject({ status: "ok", result: { status: "complete", records: [], diagnostics: [{ kind: "malformed" }], missed: true } });
  expect(validation).toEqual(listing);
  expect(saved).toMatchObject({ status: "refused", refusal: { code: "record-malformed", remedy: { text: expect.stringContaining("saved") } } });
  const events = observeDecodes();
  await withRefReadSession(f.ports, async store => {
    for (let read = 0; read < 2; read++) {
      expect(await store.read({ reference })).toEqual(live);
      expect(await store.list(list)).toEqual(listing);
      expect(await store.list(excluded)).toEqual(validation);
      expect(await store.read({ reference, asOf })).toEqual(saved);
    }
  });
  expect(events).toEqual([
    { session: expect.any(String), key: expect.stringContaining('"mode":"point"') },
    { session: events[0]?.session, key: expect.stringContaining('"mode":"listing"') },
    { session: events[0]?.session, key: expect.stringContaining('"mode":"validation"') },
    { session: events[0]?.session, key: expect.stringMatching(/"mode":"point".*"source":"saved"/u) },
  ]);
});

it("decodes an archive folder once its missing metadata blob is restored", async () => {
  const f = await createRefFixture();
  const record = await seed(f, f.reference("work-item/meta"));
  const quarter = ArchiveQuarterSchema.parse("2026-q1");
  success(await f.store.write({ ...update(f, record, record.content), placement: { kind: "completed", quarter } }));
  const { metadataPath } = expandStoredPath(record.reference);
  const metadata = (await capturedEntries(f, `refs/arc/archive/${quarter}`)).find(entry => entry.path.endsWith(`/${metadataPath}`));
  if (!metadata || !("oid" in metadata)) throw new Error("Missing archive metadata fixture");
  const { stdout: bytes } = await f.ports.rawExec(["cat-file", "blob", metadata.oid]);
  await removeLooseObject(f.root, metadata.oid);
  const events = observeDecodes();
  const folderEvents = () => events.filter(event => "key" in event && event.key.includes('"type":"archive-folder"'));
  await withRefReadSession(f.ports, async store => {
    const list = () => store.list({ family: "work-item" });
    expect(await list()).toMatchObject({ status: "ok", result: { records: [], diagnostics: [{ kind: "unreadable" }] } });
    expect(folderEvents()).toEqual([]);
    await f.ports.rawExec(["hash-object", "-w", "--stdin"], { input: bytes });
    const restored = success(await list());
    expect(restored).toMatchObject({ records: [{ reference: record.reference, placement: { kind: "completed" } }], diagnostics: [] });
    expect(success(await list())).toEqual(restored);
    expect(folderEvents()).toHaveLength(1);
  });
});

it("reports a previously decoded blob that is gone when the reader reopens", async () => {
  const f = await createRefFixture();
  const record = await seed(f, f.reference("work-item/meta"));
  const { ref, path } = expandStoredPath(record.reference);
  const entry = (await capturedEntries(f, ref)).find(entry => entry.path === path);
  if (!entry || !("oid" in entry)) throw new Error("Missing record fixture");
  let reader: GitBatchReadScope | undefined;
  const ports: typeof f.ports = { ...f.ports, rawExec: (args, options) => {
    reader = options?.batchReader ?? reader;
    return f.ports.rawExec(args, options);
  } };
  const events = observeDecodes();
  const input = { reference: record.reference };
  await withRefReadSession(ports, async store => {
    expect(success(await store.read(input))).toEqual(record);
    expect(success(await store.read(input))).toEqual(record);
    expect(events).toHaveLength(1);
    await removeLooseObject(f.root, entry.oid);
    if (!reader) throw new Error("The read did not open a reader");
    await reader.reset();
    const live = await f.store.read(input);
    expect(live).toMatchObject({ status: "refused", refusal: { code: "state-unresolvable" } });
    expect(await store.read(input)).toEqual(live);
    expect(events).toHaveLength(1);
  });
});

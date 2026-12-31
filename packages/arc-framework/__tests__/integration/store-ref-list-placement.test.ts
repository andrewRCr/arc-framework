import { expect, it, onTestFinished } from "vitest";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { withRefReadSession } from "../../src/lib/store/create.js";
import { contentParseChannel, decodeChannel, type ContentParseEvent, type DecodeEvent } from "../../src/lib/store/diagnostics.js";
import type { ListInput } from "../../src/lib/store/index.js";
import { createRefFixture } from "../helpers/store/ref-fixture.js";
import { seed, success } from "../helpers/store/suite-tools.js";

function observeRecordDecodes(): Extract<DecodeEvent, { key: string }>[] {
  const events: Extract<DecodeEvent, { key: string }>[] = [];
  const collect = (message: unknown) => {
    const event = message as DecodeEvent;
    if ("key" in event && event.key.includes('"type":"record"')) events.push(event);
  };
  decodeChannel.subscribe(collect);
  onTestFinished(() => { decodeChannel.unsubscribe(collect); });
  return events;
}

it.each(["live", "saved"] as const)("decodes only selected records in a %s listing", async source => {
  const f = await createRefFixture();
  const active = await seed(f, f.reference("work-item/meta", "active"));
  const planned = await seed(f, f.reference("work-item/meta", "planned"), undefined, { kind: "backlog", commitment: "planned" });
  const completed = await seed(f, f.reference("work-item/meta", "completed"), undefined,
    { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") });
  const asOf = source === "saved" ? await f.settle() : undefined;
  const events = observeRecordDecodes();
  for (const [location, selected] of [["active", active], ["planned", planned], ["completed", completed]] as const) {
    events.length = 0;
    expect(success(await f.store.list({ family: "work-item", kind: "work-item/meta", asOf, filter: { locations: [location] } })))
      .toMatchObject({ status: "complete", records: [selected], diagnostics: [], missed: false });
    const modes = events.map(({ key }) => {
      const { mode, reference } = JSON.parse(key) as { mode: string; reference: typeof selected.reference };
      return [reference.owner.name, mode];
    });
    // a live listing leaves an excluded finished item unread; one of a saved state still validates it
    const read = [active, planned, completed].filter(record => record === selected || record !== completed || source === "saved");
    expect(modes.sort()).toEqual(read.map(record => [
      record.reference.owner.name, record === selected ? "listing" : "validation",
    ]).sort());
  }
});

it.each(["active", "completed"] as const)("preserves the listing status when its only %s unit is excluded", async kind => {
  const f = await createRefFixture();
  const record = await seed(f, f.reference("work-item/meta"), undefined, kind === "active" ? { kind }
    : { kind, quarter: ArchiveQuarterSchema.parse("2026-q1") });
  const asOf = await f.settle();
  const input: ListInput = { family: "work-item", kind: "work-item/meta", owner: record.reference.owner,
    filter: { locations: ["planned"] } };
  expect(success(await f.store.list(input))).toEqual({ status: "absent", asOf });
  expect(success(await f.store.list({ ...input, asOf }))).toEqual({ status: "complete", records: [], diagnostics: [], missed: false, asOf });
});

it.each(["validation", "listing"] as const)("keeps both answers when the %s of a blob runs first", async firstMode => {
  const f = await createRefFixture();
  const record = await seed(f, f.reference("work-item/meta"));
  const asOf = await f.settle();
  const events = observeRecordDecodes();
  const parses: ContentParseEvent[] = [];
  const collect = (message: unknown) => { parses.push(message as ContentParseEvent); };
  contentParseChannel.subscribe(collect);
  onTestFinished(() => { contentParseChannel.unsubscribe(collect); });
  const modes = firstMode === "validation" ? ["validation", "listing"] : ["listing", "validation"];
  await withRefReadSession(f.ports, async store => {
    for (let read = 0; read < 2; read++) {
      for (const mode of modes) {
        const input: ListInput = { family: "work-item", kind: "work-item/meta",
          filter: { locations: [mode === "validation" ? "planned" : "active"] } };
        const result = mode === "validation" ? { status: "absent", asOf }
          : { status: "complete", records: [record], diagnostics: [], missed: false, asOf };
        expect(success(await store.list(input))).toEqual(result);
      }
    }
  });
  expect(events.map(({ key }) => (JSON.parse(key) as { mode: string }).mode)).toEqual(modes);
  expect(parses).toEqual([{ blobId: expect.any(String), kind: "work-item/meta", kept: true, session: events[0]?.session }]);
});

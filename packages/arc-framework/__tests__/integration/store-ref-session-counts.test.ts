import type { Channel } from "node:diagnostics_channel";
import { expect, it, onTestFinished } from "vitest";
import { withRefReadSession } from "../../src/lib/store/create.js";
import { contentParseChannel, decodeChannel, metadataParseChannel } from "../../src/lib/store/diagnostics.js";
import { RecordReferenceSchema } from "../../src/lib/store/identity.js";
import { compareStoreLatencyCounts, type StoreLatencyRun } from "../../src/lib/store/projection/latency-bounds.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { createRefReadFixture } from "../helpers/store/ref-read.js";
import { success } from "../helpers/store/suite-tools.js";

function observeStoreCounts() {
  type Event = StoreLatencyRun["events"][number];
  const events: Event[] = [];
  const observe = (channel: Channel, name: Event["channel"]) => {
    const collect = (payload: unknown) => { events.push({ channel: name, payload } as Event); };
    channel.subscribe(collect);
    onTestFinished(() => { channel.unsubscribe(collect); });
  };
  observe(decodeChannel, "decode");
  observe(metadataParseChannel, "metadata-parse");
  observe(contentParseChannel, "content-parse");
  return events;
}

it("checks repeated point reads against an exact decode and parse row", async () => {
  const f = await createRefReadFixture();
  const requested = RecordReferenceSchema.parse({ owner: { type: "work-item", name: "alpha" }, kind: "work-item/meta" });
  const content = makeMetaFixture("alpha");
  const { reference } = success(await f.store.write({ action: "put", expected: null, reference: requested, content,
    placement: { kind: "active" }, provenance: { verb: "test", lifecycleAction: "create" } }));
  const events = observeStoreCounts();
  const gitStarts = await withRefReadSession(f.ports, async store => {
    const before = f.processes();
    expect(success(await store.read({ reference })).content).toBe(content);
    expect(success(await store.read({ reference })).content).toBe(content);
    return f.processes() - before;
  });
  const location = { command: "read a work item twice", case: "caught-up", size: "small" } as const;
  const counts = { gitStarts: 0, decodes: 1, metadataParses: 1, contentParses: 1 };
  const failures = compareStoreLatencyCounts({ ...location, gitStarts, events }, {
    rows: { [location.command]: { "caught-up": { small: { counts } } } }, notKeptKinds: [],
  });
  expect(failures.filter(failure => failure.metric !== "decodes")).toEqual([]);
  expect(failures).toEqual([]);
});

import type { Channel } from "node:diagnostics_channel";
import { expect, it, onTestFinished, vi } from "vitest";
import { withRefReadSession } from "../../src/lib/store/create.js";
import { contentParseChannel, decodeChannel, metadataParseChannel } from "../../src/lib/store/diagnostics.js";
import { RecordReferenceSchema } from "../../src/lib/store/identity.js";
import { compareStoreLatencyCounts, type StoreLatencyRun } from "../../src/lib/store/projection/latency-bounds.js";
import type { RefReadSessionMemo as SessionMemo } from "../../src/lib/store/ref/read-session-memo.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { createRefReadFixture } from "../helpers/store/ref-read.js";
import { success } from "../helpers/store/suite-tools.js";

const decodeCache = vi.hoisted(() => ({ kept: true }));

// a seeded regression: a session whose decode cache keeps nothing, while its parse caches are untouched
vi.mock("../../src/lib/store/ref/read-session-memo.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/ref/read-session-memo.js")>();
  class SeededRecords<Key, Value> extends Map<Key, Value> {
    override set(key: Key, value: Value): this {
      return decodeCache.kept ? super.set(key, value) : this;
    }
  }
  class RefReadSessionMemo extends original.RefReadSessionMemo {
    override readonly records: SessionMemo["records"] = new SeededRecords();
  }
  return { ...original, RefReadSessionMemo };
});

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

const location = { command: "read a work item twice", case: "caught-up", size: "small" } as const;
const counts = { gitStarts: 0, decodes: 1, metadataParses: 1, contentParses: 1 };

/** read one work item twice through one session and compare the run with an exact row */
async function readTwiceAgainstRow() {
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
  return compareStoreLatencyCounts({ ...location, gitStarts, events }, {
    rows: { [location.command]: { "caught-up": { small: { counts } } } }, notKeptKinds: [],
  });
}

it("checks repeated point reads against an exact decode and parse row", async () => {
  expect(await readTwiceAgainstRow()).toEqual([]);
});

it("fails the decode rule for a session without its decode cache while its parse counts hold", async () => {
  decodeCache.kept = false;
  onTestFinished(() => { decodeCache.kept = true; });
  const failures = await readTwiceAgainstRow();
  expect(failures).toEqual([
    expect.objectContaining({ reason: "count-mismatch", metric: "decodes" }),
    expect.objectContaining({ reason: "repeated-in-session", metric: "decodes" }),
  ]);
});

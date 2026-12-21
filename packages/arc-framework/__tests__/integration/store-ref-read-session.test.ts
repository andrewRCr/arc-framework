import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SlugSchema } from "../../src/lib/kernel/schema/slug.js";
import { contentParseChannel, decodeChannel, metadataParseChannel, type DecodeEvent } from "../../src/lib/store/diagnostics.js";
import { RecordReferenceSchema } from "../../src/lib/store/identity.js";
import { withRefReadSession } from "../../src/lib/store/create.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { createRefReadFixture } from "../helpers/store/ref-read.js";
import { success } from "../helpers/store/suite-tools.js";

const content = makeMetaFixture("alpha");
const provenance = { verb: "test-read", lifecycleAction: "update" };
const inputReference = RecordReferenceSchema.parse({ owner: { type: "work-item", name: "alpha" }, kind: "work-item/meta" });

async function fixture(layout: "default" | "separate") {
  const f = await createRefReadFixture();
  if (layout === "separate") await f.exec("git", ["config", "remote.origin.arc-state", "off"]);
  const written = success(await f.store.write({ action: "put", expected: null, reference: inputReference,
    content, placement: { kind: "active" }, provenance }));
  return { ...f, written };
}

interface TraceEvent { event: string; sid: string; argv?: string[] }

async function trace(path: string): Promise<TraceEvent[]> {
  return (await readFile(path, "utf8")).split("\n").filter(Boolean).map((line) => JSON.parse(line) as TraceEvent);
}

afterEach(() => vi.unstubAllEnvs());

describe.each(["default", "separate"] as const)("read session (%s)", (layout) => {
  it("shares one tip listing and reader across two reads and a listing", async () => {
    const f = await fixture(layout);
    const path = join(f.root, "session-trace.json");
    vi.stubEnv("GIT_TRACE2_EVENT", path);
    await withRefReadSession(f.ports, async (store) => {
      const { reference } = f.written;
      expect(success(await store.read({ reference })).content).toBe(content);
      expect(success(await store.read({ reference })).content).toBe(content);
      expect(success(await store.list({ family: "work-item" }))).toMatchObject({ status: "complete", records: [{ reference, content }] });
    });
    const starts = (await trace(path)).filter(({ event }) => event === "start");
    expect.soft(starts.filter(({ argv }) => argv?.includes("for-each-ref"))).toHaveLength(1);
    expect(starts.filter(({ argv }) => argv?.includes("cat-file") && argv.includes("--batch"))).toHaveLength(1);
  });

  it("starts no Git process for a point read or slug lookup after opening", async () => {
    const f = await fixture(layout);
    await f.exec("git", ["config", "arc.identity", "andrew"]);
    const identity = async () => SlugSchema.parse((await f.ports.exec("git", ["config", "--get", "arc.identity"], { cwd: f.root })).stdout.trim());
    await withRefReadSession({ ...f.ports, identity }, async (store) => {
      const { reference } = f.written;
      let before = f.processes();
      expect(success(await store.read({ reference })).content).toBe(content);
      expect.soft(f.processes() - before, "point-read starts").toBe(0);
      before = f.processes();
      const slug = SlugSchema.parse(reference.owner.name);
      expect(success(await store.lookup({ kind: "slug", slug })).reference).toEqual(reference);
      expect(f.processes() - before, "slug-lookup starts").toBe(0);
    });
  });

  it("reads the opening tip after a separate Git writer advances the store", async () => {
    const f = await fixture(layout);
    const { reference, version } = f.written;
    if (!version) throw new Error("The seeded record has no version");
    const changed = content + "\nWritten after opening.\n";
    await withRefReadSession(f.ports, async (store) => {
      success(await f.store.write({ action: "put", expected: version, reference, content: changed,
        placement: { kind: "active" }, provenance }));
      expect(success(await f.store.read({ reference })).content).toBe(changed);
      expect(success(await store.read({ reference })).content).toBe(content);
    });
  });

  it("rejects mutation and synchronization without changing the store", async () => {
    const f = await fixture(layout);
    const { reference, version } = f.written;
    if (!version) throw new Error("The seeded record has no version");
    const mutation = { action: "put", expected: version, reference, content: content + "\nUnwanted update.\n",
      placement: { kind: "active" } } as const;
    const original = await f.store.read({ reference });
    await withRefReadSession(f.ports, async (store) => {
      const before = f.processes();
      const operations = {
        write: () => store.write({ ...mutation, provenance }),
        batch: () => store.batch({ provenance, writes: [mutation] }),
        push: () => store.push(),
        pull: () => store.pull(),
        maintain: () => store.maintain(),
      };
      for (const [name, operation] of Object.entries(operations)) {
        await expect.soft(async () => operation(), name).rejects.toThrow(/read-only/u);
      }
      expect.soft(store.readMany).toBeUndefined();
      expect.soft(store.lookupSlugs).toBeUndefined();
      expect.soft(f.processes() - before).toBe(0);
    });
    expect(await f.store.read({ reference })).toEqual(original);
  });

  it.each(["return", "throw"] as const)("closes the open reader when the callback ends by %s", async (outcome) => {
    const f = await fixture(layout);
    const path = join(f.root, "closure-trace.json");
    vi.stubEnv("GIT_TRACE2_EVENT", path);
    const failure = new Error("Read callback failed");
    let sid: string | undefined;
    const result = withRefReadSession(f.ports, async (store) => {
      const record = success(await store.read({ reference: f.written.reference }));
      const events = await trace(path);
      sid = events.find(({ event, argv }) => event === "start" && argv?.includes("cat-file") && argv.includes("--batch"))?.sid;
      expect(sid).toBeDefined();
      expect(events.some((entry) => entry.event === "exit" && entry.sid === sid)).toBe(false);
      if (outcome === "throw") throw failure;
      return record.content;
    });
    if (outcome === "throw") await expect(result).rejects.toBe(failure);
    else await expect(result).resolves.toBe(content);
    expect((await trace(path)).some((entry) => entry.event === "exit" && entry.sid === sid)).toBe(true);
  });

  it("attributes snapshot reads to the session and history replay to each call", async () => {
    const f = await fixture(layout);
    const { reference, version } = f.written;
    if (!version) throw new Error("The seeded record has no version");
    const from = success(await f.store.version());
    const changed = content + "\nSecond version.\n";
    success(await f.store.write({ action: "put", expected: version, reference, content: changed,
      placement: { kind: "active" }, provenance }));
    const to = success(await f.store.version());
    const interval = { from, to, references: [reference], limit: 2 };
    const changes = success(await f.store.changes(interval));
    expect(changes.map((entry) => entry.content)).toEqual([changed]);
    const lookup = { kind: "slug", slug: SlugSchema.parse(reference.owner.name) } as const;
    success(await f.store.lookup(lookup));

    const channels = [decodeChannel, metadataParseChannel, contentParseChannel];
    const events: { channel: string | symbol; session: DecodeEvent["session"] }[] = [];
    const replays: (typeof events)[] = [];
    const collect = (event: unknown, channel: string | symbol) => events.push({ channel, session: (event as DecodeEvent).session });
    channels.forEach((channel) => channel.subscribe(collect));
    try {
      let liveStart = 0;
      await withRefReadSession(f.ports, async (store) => {
        expect(success(await store.version())).toBe(to);
        expect(success(await store.lookup(lookup)).reference).toEqual(reference);
        expect(success(await store.read({ reference, asOf: from })).content).toBe(content);
        expect(success(await store.list({ family: "work-item", asOf: from }))).toMatchObject({ records: [{ content }] });
        const beforeReplay = events.length;
        expect(success(await store.history({ reference })).map((entry) => entry.content)).toEqual([changed, content]);
        replays.push(events.splice(beforeReplay));
        expect(success(await store.changes(interval))).toEqual(changes);
        replays.push(events.splice(beforeReplay));
        liveStart = events.length;
        success(await f.store.read({ reference }));
      });
      const live = events.splice(liveStart);
      for (const channel of channels) {
        expect.soft(events.some((event) => event.channel === channel.name), String(channel.name)).toBe(true);
        expect.soft(live.some((event) => event.channel === channel.name), String(channel.name)).toBe(true);
      }
      const [session] = events;
      expect.soft(session?.session).toEqual(expect.any(String));
      expect(new Set(events.map((event) => event.session))).toEqual(new Set([session?.session]));
      for (const [index, replay] of replays.entries()) {
        const call = index === 0 ? "history" : "changes";
        expect.soft(replay.filter(event => event.channel === decodeChannel.name), call).toHaveLength(2);
        expect.soft(replay.some(event => event.channel === metadataParseChannel.name), call).toBe(true);
        expect.soft(new Set(replay.map(event => event.session)), call).toEqual(new Set([null]));
      }
      expect(new Set(live.map((event) => event.session))).toEqual(new Set([null]));
    } finally {
      channels.forEach((channel) => channel.unsubscribe(collect));
    }
  });
});

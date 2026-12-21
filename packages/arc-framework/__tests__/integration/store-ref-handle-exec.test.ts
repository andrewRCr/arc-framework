import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SlugSchema } from "../../src/lib/kernel/schema/slug.js";
import { createStoreHandle } from "../../src/lib/store/create.js";
import { createDefaultStorePorts } from "../../src/lib/store/default-ports.js";
import { metadataParseChannel, type MetadataParseEvent } from "../../src/lib/store/diagnostics.js";
import { RecordReferenceSchema } from "../../src/lib/store/identity.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { createRefReadFixture } from "../helpers/store/ref-read.js";
import { success } from "../helpers/store/suite-tools.js";

const slug = SlugSchema.parse("alpha");
const reference = RecordReferenceSchema.parse({ owner: { type: "work-item", name: slug }, kind: "work-item/meta" });
const content = makeMetaFixture(slug);
const provenance = { verb: "test-read", lifecycleAction: "update" };
const landingFetch = ["-c", "fetch.prune=false", "fetch", "--no-write-fetch-head", "--refmap=", ".", "HEAD"];

interface TraceEvent { event: string; sid: string; argv?: string[] }

async function trace(path: string): Promise<TraceEvent[]> {
  return (await readFile(path, "utf8")).split("\n").filter(Boolean).map((line) => JSON.parse(line) as TraceEvent);
}

function starts(event: TraceEvent, ...args: string[]): boolean {
  return event.event === "start" && args.every(arg => event.argv?.includes(arg));
}

async function fixture() {
  const f = await createRefReadFixture();
  const written = success(await f.store.write({ action: "put", expected: null, reference, content,
    placement: { kind: "active" }, provenance }));
  const path = join(f.root, "handle-exec-trace.json");
  await writeFile(path, "");
  vi.stubEnv("GIT_TRACE2_EVENT", path);
  const ports = createDefaultStorePorts({ checkoutRoot: f.root, identity: SlugSchema.parse("andrew") });
  return { ...f, ports, written, path };
}

beforeEach(() => vi.stubEnv("ARC_IN_REPO_STORE", ""));
afterEach(() => vi.unstubAllEnvs());

it("passes the Git call through without opening a read session", async () => {
  const f = await fixture();
  const handle = createStoreHandle(f.ports);
  const exec = handle.wrapExec(f.exec);
  try {
    const result = await exec("git", ["rev-parse", "--is-bare-repository"], { cwd: f.remote, preserveOutput: true });
    expect(result.stdout).toBe("true\n");
    expect((await trace(f.path)).filter(event => event.event === "start")).toHaveLength(1);
  } finally {
    await handle.close();
  }
});

it("waits for the open object reader to exit before starting the fetch", async () => {
  const f = await fixture();
  const handle = createStoreHandle(f.ports);
  const exec = handle.wrapExec(f.exec);
  try {
    expect(success(await handle.store.read({ reference: f.written.reference })).content).toBe(content);
    const before = await trace(f.path);
    const reader = before.find(event => starts(event, "cat-file", "--batch"));
    expect(reader).toBeDefined();
    expect(before.some(event => event.event === "exit" && event.sid === reader?.sid)).toBe(false);

    await exec("git", landingFetch, { cwd: f.root });
    const events = await trace(f.path);
    const fetch = events.findIndex(event => starts(event, "fetch", "--refmap="));
    expect(fetch).toBeGreaterThanOrEqual(0);
    expect(events.slice(0, fetch).some(event => event.event === "exit" && event.sid === reader?.sid)).toBe(true);
  } finally {
    await handle.close();
  }
});

it("reopens the reader over the original tips and keeps decoded lookup metadata", async () => {
  const f = await fixture();
  const handle = createStoreHandle(f.ports);
  const exec = handle.wrapExec(f.exec);
  const lookup = { kind: "slug", slug } as const;
  const { reference, version } = f.written;
  if (version === undefined) throw new Error("The stored record has no version");
  const metadata: MetadataParseEvent[] = [];
  const collect = (event: unknown) => metadata.push(event as MetadataParseEvent);
  metadataParseChannel.subscribe(collect);
  try {
    expect(success(await handle.store.lookup(lookup)).reference).toEqual(reference);
    expect(metadata.filter(event => event.session !== null)).toHaveLength(1);

    vi.stubEnv("GIT_TRACE2_EVENT", "0");
    const changed = content + "\nWritten by another store.\n";
    success(await f.store.write({ action: "put", expected: version, reference, content: changed,
      placement: { kind: "active" }, provenance }));
    expect(success(await f.store.read({ reference })).content).toBe(changed);
    vi.stubEnv("GIT_TRACE2_EVENT", f.path);

    await exec("git", landingFetch, { cwd: f.root });
    expect(success(await handle.store.lookup(lookup)).reference).toEqual(reference);
    expect(metadata.filter(event => event.session !== null)).toHaveLength(1);
    expect(success(await handle.store.read({ reference })).content).toBe(content);

    const events = await trace(f.path);
    expect(events.filter(event => starts(event, "for-each-ref"))).toHaveLength(1);
    const fetch = events.findIndex(event => starts(event, "fetch", "--refmap="));
    expect(fetch).toBeGreaterThanOrEqual(0);
    expect(events.slice(0, fetch).filter(event => starts(event, "cat-file", "--batch"))).toHaveLength(1);
    expect(events.slice(fetch + 1).filter(event => starts(event, "cat-file", "--batch"))).toHaveLength(1);
  } finally {
    metadataParseChannel.unsubscribe(collect);
    await handle.close();
  }
});

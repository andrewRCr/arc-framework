import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SlugSchema } from "../../src/lib/kernel/schema/slug.js";
import { resolveArcPath } from "../../src/lib/layout/index.js";
import type { Store } from "../../src/lib/store/contract.js";
import { createStore, createStoreHandle } from "../../src/lib/store/create.js";
import { createDefaultStorePorts } from "../../src/lib/store/default-ports.js";
import { RecordReferenceSchema, StateVersionSchema } from "../../src/lib/store/identity.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { createRefReadFixture } from "../helpers/store/ref-read.js";
import { success } from "../helpers/store/suite-tools.js";

const reference = RecordReferenceSchema.parse({ owner: { type: "work-item", name: "alpha" }, kind: "work-item/meta" });
const content = makeMetaFixture("alpha");
interface TraceEvent { event: string; sid: string; argv?: string[] }

async function trace(path: string): Promise<TraceEvent[]> {
  return (await readFile(path, "utf8")).split("\n").filter(Boolean).map((line) => JSON.parse(line) as TraceEvent);
}

async function fixture() {
  const f = await createRefReadFixture();
  const ports = createDefaultStorePorts({ checkoutRoot: f.root, identity: SlugSchema.parse("andrew") });
  return { ...f, ports };
}

beforeEach(() => vi.stubEnv("ARC_IN_REPO_STORE", ""));
afterEach(() => vi.unstubAllEnvs());

it("starts no Git process for a command that never reads", async () => {
  const f = await fixture();
  const path = join(f.root, "handle-trace.json");
  vi.stubEnv("GIT_TRACE2_EVENT", path);

  const handle = createStoreHandle(f.ports);
  expect(handle.store.capabilities.stateOffBranch).toBe(true);
  await handle.close();

  await expect(readFile(path, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
});

it("shares one capture and reader when the first reads arrive together", async () => {
  const f = await fixture();
  const written = success(await f.store.write({ action: "put", expected: null, reference, content,
    placement: { kind: "active" }, provenance: { verb: "test-read", lifecycleAction: "update" } }));
  const path = join(f.root, "handle-trace.json");
  vi.stubEnv("GIT_TRACE2_EVENT", path);
  const handle = createStoreHandle(f.ports);
  try {
    const [read, list] = await Promise.all([
      handle.store.read({ reference: written.reference }), handle.store.list({ family: "work-item" }),
    ]);
    expect(success(read).content).toBe(content);
    expect(success(list)).toMatchObject({ status: "complete", records: [{ reference: written.reference, content }] });
  } finally {
    await handle.close();
  }
  const events = await trace(path), starts = events.filter(({ event }) => event === "start");
  const readers = starts.filter(({ argv }) => argv?.includes("cat-file") && argv.includes("--batch"));
  expect.soft(starts.filter(({ argv }) => argv?.includes("for-each-ref"))).toHaveLength(1);
  expect.soft(readers).toHaveLength(1);
  expect(events.some(({ event, sid }) => event === "exit" && sid === readers[0]?.sid)).toBe(true);
});

it("returns the operational store's tracked-state refusal from every read after one tree check", async () => {
  const f = await fixture();
  await mkdir(join(f.root, ".arc/active/alpha"), { recursive: true });
  await writeFile(join(f.root, ".arc/active/alpha/meta-alpha.md"), content);
  await f.exec("git", ["add", ".arc/active"]);
  await f.exec("git", ["commit", "-m", "Track ARC state"]);
  const refusal = await createStore(f.ports).read({ reference });
  expect(refusal).toMatchObject({ status: "refused", refusal: { code: "tracked-state" } });

  const path = join(f.root, "handle-trace.json");
  vi.stubEnv("GIT_TRACE2_EVENT", path);
  const handle = createStoreHandle(f.ports);
  const { store } = handle;
  const anchor = StateVersionSchema.parse("unused");
  try {
    const results = await Promise.all([
      store.read({ reference }), store.list({ family: "work-item" }), store.version(), store.history({ reference }),
      store.changes({ from: anchor, to: anchor }), store.lookup({ kind: "slug", slug: SlugSchema.parse("alpha") }),
      store.maintain(),
    ]);
    for (const result of results) expect(result).toEqual(refusal);
  } finally {
    await handle.close();
  }
  const starts = (await trace(path)).filter(({ event }) => event === "start");
  expect(starts.filter(({ argv }) => argv?.includes("HEAD^{tree}"))).toHaveLength(1);
  expect(starts.filter(({ argv }) => argv?.includes("for-each-ref"))).toHaveLength(0);
});

it("reads the in-repository record without opening a ref session when overridden", async () => {
  vi.stubEnv("ARC_IN_REPO_STORE", "1");
  const f = await fixture();
  const meta = resolveArcPath({ kind: "work-unit-artifact", artifact: "meta", slug: SlugSchema.parse("alpha"),
    placement: { kind: "active", scope: { kind: "project" } } });
  await mkdir(join(f.root, ".arc/active"), { recursive: true });
  await writeFile(join(f.root, meta), content);
  const live = await createStore(f.ports).read({ reference });
  expect(success(live).content).toBe(content);

  const path = join(f.root, "handle-trace.json");
  await writeFile(path, "");
  vi.stubEnv("GIT_TRACE2_EVENT", path);
  const handle = createStoreHandle(f.ports);
  try {
    expect(handle.store.capabilities.stateOffBranch).toBe(false);
    expect.soft(await handle.store.read({ reference })).toEqual(live);
  } finally {
    await handle.close();
  }
  const starts = (await trace(path)).filter(({ event }) => event === "start");
  expect(starts.filter(({ argv }) => argv?.includes("for-each-ref") || (argv?.includes("cat-file") && argv.includes("--batch")))).toHaveLength(0);
});

it("rejects a push through the handle without starting Git", async () => {
  const f = await fixture();
  const path = join(f.root, "handle-trace.json");
  vi.stubEnv("GIT_TRACE2_EVENT", path);
  const handle = createStoreHandle(f.ports);
  try {
    await expect(async () => handle.store.push()).rejects.toThrow("The store handle cannot push.");
  } finally {
    await handle.close();
  }
  await expect(readFile(path, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
});

async function seedWriteBasis(store: Store) {
  const written = success(await store.write({ action: "put", expected: null, reference, content,
    placement: { kind: "active" }, provenance: { verb: "test-read", lifecycleAction: "update" } }));
  if (written.version === undefined) throw new Error("The stored work item has no version");
  return { ...written, version: written.version };
}

function gate() {
  let release!: () => void;
  const promise = new Promise<void>(resolve => { release = resolve; });
  return { promise, release };
}

it("reads its own write after the live write settles", async () => {
  const f = await fixture();
  const written = await seedWriteBasis(f.store);
  const handle = createStoreHandle(f.ports);
  const read = () => handle.store.read({ reference: written.reference });
  try {
    expect(success(await read()).content).toBe(content);
    const changed = content + "\nWritten through the handle.\n";
    const writing = handle.store.write({ action: "put", expected: written.version, reference: written.reference, content: changed,
      placement: { kind: "active" }, provenance: { verb: "test-read", lifecycleAction: "update" } });
    const reading = read();
    success(await writing);
    expect(success(await reading).content).toBe(changed);
  } finally { await handle.close(); }
});

it("opens a fresh session after a refused write", async () => {
  const f = await fixture();
  const written = await seedWriteBasis(f.store);
  const handle = createStoreHandle(f.ports);
  const read = () => handle.store.read({ reference: written.reference });
  const update = { action: "put", expected: written.version, reference: written.reference, content: content + "\nNew state.\n",
    placement: { kind: "active" }, provenance: { verb: "test-read", lifecycleAction: "update" } } as const;
  try {
    expect(success(await read()).content).toBe(content);
    success(await f.store.write(update));
    expect(await handle.store.write(update)).toMatchObject({ status: "refused", refusal: { code: "version-conflict" } });
    expect(success(await read()).content).toBe(update.content);
  } finally { await handle.close(); }
});

it("opens a fresh session after a thrown write", async () => {
  const f = await fixture();
  const written = await seedWriteBasis(f.store);
  const failure = new Error("Cannot write a commit");
  const handle = createStoreHandle({ ...f.ports, exec: async (command, args, options) => {
    if (args.includes("commit-tree")) throw failure;
    return f.ports.exec(command, args, options);
  } });
  const read = () => handle.store.read({ reference: written.reference });
  const update = { action: "put", expected: written.version, reference: written.reference, content: content + "\nNew state.\n",
    placement: { kind: "active" }, provenance: { verb: "test-read", lifecycleAction: "update" } } as const;
  try {
    expect(success(await read()).content).toBe(content);
    const advanced = success(await f.store.write(update));
    if (advanced.version === undefined) throw new Error("The updated work item has no version");
    await expect(handle.store.write({ ...update, expected: advanced.version, content })).rejects.toBe(failure);
    expect(success(await read()).content).toBe(update.content);
  } finally { await handle.close(); }
});

it("finishes an in-flight read on the snapshot that the write ended", async () => {
  const f = await fixture();
  const written = await seedWriteBasis(f.store);
  const started = gate(), release = gate();
  const handle = createStoreHandle({ ...f.ports, exec: async (command, args, options) => {
    if (args.includes("rev-list") && args.includes("--full-history")) {
      started.release();
      await release.promise;
    }
    return f.ports.exec(command, args, options);
  } });
  const reading = handle.store.history({ reference: written.reference });
  try {
    await started.promise;
    const changed = content + "\nNew state.\n";
    success(await handle.store.write({ action: "put", expected: written.version, reference: written.reference, content: changed,
      placement: { kind: "active" }, provenance: { verb: "test-read", lifecycleAction: "update" } }));
    release.release();
    expect(success(await reading).map(entry => entry.content)).toEqual([content]);
    expect(success(await handle.store.read({ reference: written.reference })).content).toBe(changed);
  } finally { release.release(); await handle.close(); }
});

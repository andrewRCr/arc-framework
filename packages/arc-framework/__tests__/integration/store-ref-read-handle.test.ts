import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SlugSchema } from "../../src/lib/kernel/schema/slug.js";
import { resolveArcPath } from "../../src/lib/layout/index.js";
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

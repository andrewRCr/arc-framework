import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SlugSchema } from "../../src/lib/kernel/schema/slug.js";
import { createStoreHandle } from "../../src/lib/store/create.js";
import { createDefaultStorePorts } from "../../src/lib/store/default-ports.js";
import { RecordReferenceSchema } from "../../src/lib/store/identity.js";
import { createStoreSyncPort } from "../../src/lib/store/operational-sync.js";
import { StoreRefusalSchema } from "../../src/lib/store/refusal.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { moveReadStore } from "../helpers/store/move-read-store.js";
import { createRefReadFixture } from "../helpers/store/ref-read.js";
import { success } from "../helpers/store/suite-tools.js";

const content = makeMetaFixture("alpha");
const provenance = { verb: "test-read", lifecycleAction: "update" };
const reference = RecordReferenceSchema.parse({ owner: { type: "work-item", name: "alpha" }, kind: "work-item/meta" });
const placement = { kind: "active" } as const;

async function fixture(layout: "default" | "separate") {
  const f = await createRefReadFixture();
  if (layout === "separate") await f.exec("git", ["config", "remote.origin.arc-state", "off"]);
  const written = success(await f.store.write({ action: "put", expected: null, reference, content, placement, provenance }));
  if (written.version === undefined) throw new Error("The stored work item has no version");
  const ports = createDefaultStorePorts({ checkoutRoot: f.root, identity: SlugSchema.parse("andrew"), exec: f.exec });
  const directory = join(f.root, ".git", "arc", "store");
  const keeper = async (gitDir?: string) => (await f.exec("git", [...gitDir ? [`--git-dir=${gitDir}`] : [],
    "for-each-ref", "--format=%(objectname)", "refs/arc/tmp/version"])).stdout;
  return { ...f, ports, directory, keeper, written, version: written.version, input: { reference: written.reference },
    move: () => moveReadStore(f.root, f.exec, layout) };
}

const locationRefusal = {
  code: "store-moved", class: "recoverable", condition: expect.stringMatching(/location moved/iu),
  remedy: { text: expect.stringMatching(/run the command again/iu) },
};
const refused = { status: "refused", refusal: locationRefusal };

beforeEach(() => vi.stubEnv("ARC_IN_REPO_STORE", ""));
afterEach(() => vi.unstubAllEnvs());

describe.each(["default", "separate"] as const)("store location from the %s layout", layout => {
  it("refuses a moved location before retaining a version, then retains on a rerun", async () => {
    const f = await fixture(layout);
    const handle = createStoreHandle(f.ports);
    try {
      expect(success(await handle.store.read(f.input)).content).toBe(content);
      const before = await f.keeper(layout === "separate" ? f.directory : undefined);
      const moved = await f.move();
      const version = await handle.store.version();
      expect(version).toMatchObject(refused);
      if (version.status === "refused") expect(StoreRefusalSchema.parse(version.refusal)).toMatchObject(locationRefusal);
      expect(await f.keeper(layout === "separate" ? moved : undefined)).toBe(before);
    } finally { await handle.close(); }
    const rerun = createStoreHandle(f.ports);
    try {
      expect(success(await rerun.store.read(f.input)).content).toBe(content);
      expect(await rerun.store.version()).toMatchObject({ status: "ok" });
    } finally { await rerun.close(); }
  });

  it("refuses at the end if the location moved after retention, then opens the new location on a rerun", async () => {
    const f = await fixture(layout);
    const handle = createStoreHandle(f.ports);
    let version;
    try {
      version = success(await handle.store.version());
      await f.move();
      expect(success(await handle.store.version())).toBe(version);
      expect(await handle.close()).toMatchObject(locationRefusal);
    } finally { await handle.close(); }
    const rerun = createStoreHandle(f.ports);
    try {
      expect(success(await rerun.store.version())).toBe(version);
      expect(success(await rerun.store.read(f.input)).content).toBe(content);
    } finally { await rerun.close(); }
  });

  it.each(["write", "pull", "sync port"] as const)("refuses a moved location before reaching the live %s", async operation => {
    const f = await fixture(layout);
    let started = false, liveCalls = 0;
    const handle = createStoreHandle({ ...f.ports, exec: (...args) => {
      if (started) liveCalls++;
      return f.ports.exec(...args);
    } });
    const sync = handle.wrapSync(createStoreSyncPort({ pull: async () => {
      liveCalls++;
      return { status: "no-remote" };
    } }));
    try {
      expect(success(await handle.store.read(f.input)).content).toBe(content);
      await f.move();
      started = true;
      if (operation === "sync port") {
        await expect.soft(sync.pull()).rejects.toMatchObject({ refusal: locationRefusal });
      } else {
        const result = operation === "pull" ? await handle.store.pull()
          : await handle.store.write({ action: "put", expected: f.version, reference: f.written.reference,
            content: content + "\nUnexpected write.\n", placement, provenance });
        expect.soft(result).toMatchObject(refused);
      }
      expect(liveCalls).toBe(0);
    } finally { await handle.close(); }
    const rerun = createStoreHandle(f.ports);
    try { expect(success(await rerun.store.read(f.input)).content).toBe(content); }
    finally { await rerun.close(); }
  });
});

it("refuses a failed read on a departed store and succeeds on a rerun", async () => {
  const f = await fixture("separate");
  let moved = false;
  const handle = createStoreHandle({ ...f.ports, exec: async (command, args, options) => {
    if (!moved && args.includes("rev-list") && args.includes("--full-history")) {
      await f.move();
      moved = true;
    }
    return f.ports.exec(command, args, options);
  } });
  try {
    expect(await handle.store.history(f.input)).toMatchObject(refused);
    expect(moved).toBe(true);
  } finally { await handle.close(); }
  const rerun = createStoreHandle(f.ports);
  try { expect(success(await rerun.store.history(f.input)).map(entry => entry.content)).toEqual([content]); }
  finally { await rerun.close(); }
});

it("refuses when the selected store disappears while the first read opens its session", async () => {
  const f = await fixture("separate");
  const handle = createStoreHandle({ ...f.ports, identity: async () => {
    await f.move();
    return SlugSchema.parse("andrew");
  } });
  try { expect(await handle.store.read(f.input)).toMatchObject(refused); }
  finally { await handle.close(); }
  const rerun = createStoreHandle(f.ports);
  try { expect(success(await rerun.store.read(f.input)).content).toBe(content); }
  finally { await rerun.close(); }
});

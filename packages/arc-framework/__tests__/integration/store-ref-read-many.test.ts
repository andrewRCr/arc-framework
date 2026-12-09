/** Ordered point reads share their operation and capture, including on recovery. */

import { join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import { GitBatchReadScope } from "../../src/lib/git/batch-reader.js";
import { createRefStore } from "../../src/lib/store/create.js";
import type { Store } from "../../src/lib/store/contract.js";
import { RecordReferenceSchema, type RecordReference } from "../../src/lib/store/identity.js";
import { makeGitProcessError } from "../helpers/git-exec-fake.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { plantRef } from "../helpers/store/ref-plant.js";
import { createRefReadFixture } from "../helpers/store/ref-read.js";

const uid = "12345678-1234-4234-8234-123456789abc";
const cohortUid = "12345678-1234-4234-8234-123456789abd";
const ref = `refs/arc/work/${uid}`;
const live = RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name: "alpha", uid } });
const named = RecordReferenceSchema.parse({ ...live, owner: { type: "work-item", name: "alpha" } });
const personal = RecordReferenceSchema.parse({ kind: "personal/document", owner: { type: "person", name: "andrew" }, key: "note.txt" });
const missing = RecordReferenceSchema.parse({ kind: "work-item/companion", owner: named.owner, key: "absent" });

function readMany(store: Store, references: readonly RecordReference[]) {
  if (!store.readMany) throw new Error("Expected a batched ref reader");
  return store.readMany({ references });
}

async function plantLive(root: string, gitDir?: string, content = makeMetaFixture("alpha")) {
  return plantRef(root, ref, [
    { path: `metadata-${uid}.json`, content: JSON.stringify({ formatVersion: 1, slug: "alpha", formats: {},
      primary: { role: "work-item/meta", placement: { kind: "active" } } }) },
    { path: "meta-alpha.md", content },
  ], { gitDir });
}

function tips(args: readonly string[]): boolean {
  return args.includes("for-each-ref");
}

it("shares one tip listing, one identity resolution, and one batch reader across name and personal reads", async () => {
  const f = await createRefReadFixture();
  await plantLive(f.root);
  await plantRef(f.root, "refs/arc/user/andrew/personal", [
    { path: "andrew/metadata-andrew.json", content: JSON.stringify({ formatVersion: 1, formats: {} }) },
    { path: "andrew/note.txt.andrew", content: "personal" },
  ]);
  const identity = vi.fn(f.ports.identity), readers = new Set<GitBatchReadScope | undefined>();
  const store = createRefStore({ ...f.ports, identity, rawExec: (args, options) => {
    if (args.includes("--batch")) readers.add(options?.batchReader);
    return f.ports.rawExec(args, options);
  } });
  const references = [personal, named, missing, personal, named];
  const results = await readMany(store, references);
  expect(f.rawCalls.filter(tips)).toHaveLength(1);
  expect(identity).toHaveBeenCalledTimes(1);
  expect([...readers]).toEqual([expect.any(GitBatchReadScope)]);
  expect(results.map(({ status }) => status)).toEqual(["ok", "ok", "refused", "ok", "ok"]);
  const expected = [];
  for (const reference of references) expected.push(await store.read({ reference }));
  expect(results).toEqual(expected);
});

it("does not list tips for live work-item and cohort UIDs", async () => {
  const f = await createRefReadFixture();
  await plantLive(f.root);
  const cohort = RecordReferenceSchema.parse({ kind: "cohort/document", owner: { type: "cohort", name: "beta", uid: cohortUid } });
  await plantRef(f.root, `refs/arc/cohort/${cohortUid}`, [
    { path: `metadata-${cohortUid}.json`, content: JSON.stringify({ formatVersion: 1, slug: "beta", formats: {} }) },
    { path: "cohort-beta.md", content: "# Cohort: beta\n" },
  ]);
  expect(await readMany(f.store, [cohort, live, cohort])).toMatchObject([
    { status: "ok", result: { reference: cohort } },
    { status: "ok", result: { reference: live } },
    { status: "ok", result: { reference: cohort } },
  ]);
  expect(f.rawCalls.filter(tips)).toHaveLength(0);
});

it("retries a torn listing and uses the successful listing for all items", async () => {
  const f = await createRefReadFixture();
  await plantLive(f.root);
  const calls = vi.fn();
  const store = createRefStore({ ...f.ports, rawExec: (args, options) => {
    if (tips(args)) {
      calls();
      if (calls.mock.calls.length === 1) throw makeGitProcessError({ command: "git", args, exitCode: 128,
        stderr: `fatal: Duplicated ref, and SHA1s don't match: ${ref}\n` });
    }
    return f.ports.rawExec(args, options);
  } });
  expect(await readMany(store, [missing, named, named])).toMatchObject([
    { status: "refused", refusal: { code: "not-found" } }, { status: "ok" }, { status: "ok" },
  ]);
  expect(calls).toHaveBeenCalledTimes(2);
});

it("returns an empty batch without building the backend or consulting Git or identity", async () => {
  const f = await createRefReadFixture();
  const identity = vi.fn(f.ports.identity);
  const registry = vi.fn(() => f.ports.registry);
  const store = createRefStore({ ...f.ports, identity, get registry() { return registry(); } });
  if (!store.lookupSlugs) throw new Error("Expected a batched slug lookup");
  expect(await readMany(store, [])).toEqual([]);
  expect(await store.lookupSlugs({ slugs: [] })).toEqual([]);
  expect(registry).not.toHaveBeenCalled();
  expect(f.processes()).toBe(0);
  expect(identity).not.toHaveBeenCalled();
});

it("returns the missing identity refusal without binding the store repository", async () => {
  const f = await createRefReadFixture();
  const directory = join(f.root, ".git", "arc", "store");
  const denied = Object.assign(new Error("Store directory access denied"), { code: "EACCES", path: directory });
  const store = createRefStore({ ...f.ports, identity: async () => null, fs: { ...f.ports.fs,
    lstat: async (path) => {
      if (path === directory) throw denied;
      return f.ports.fs.lstat(path);
    },
  } });
  const single = await store.read({ reference: personal });
  expect(single).toMatchObject({ status: "refused", refusal: { code: "not-found",
    remedy: { argv: ["git", "config", "arc.identity", "andrew"] },
  } });
  await expect(readMany(store, [personal])).resolves.toEqual([single]);
  expect(f.processes()).toBe(0);
});

it("rejects a listing failure without starting later items", async () => {
  const f = await createRefReadFixture();
  const error = new Error("Listing failed");
  const identity = vi.fn(f.ports.identity);
  const rawExec = vi.fn(async () => { throw error; });
  await expect(readMany(createRefStore({ ...f.ports, identity, rawExec }), [named, personal])).rejects.toBe(error);
  expect(rawExec).toHaveBeenCalledExactlyOnceWith(expect.arrayContaining(["for-each-ref"]), expect.anything());
  expect(identity).not.toHaveBeenCalled();
});

it("waits for an earlier refusal and rejects a reader failure before starting the next item", async () => {
  const f = await createRefReadFixture();
  const error = new Error("Batch reader failed");
  let enter!: () => void;
  let releaseIdentity!: (value: null) => void;
  const entered = new Promise<void>((resolve) => { enter = resolve; });
  const identity = new Promise<null>((resolve) => { releaseIdentity = resolve; });
  const run = vi.spyOn(GitBatchReadScope.prototype, "run").mockRejectedValue(error);
  onTestFinished(() => { run.mockRestore(); });
  const references = [personal, live, named];
  const later = vi.fn(() => named);
  Object.defineProperty(references, 2, { get: later });
  const store = createRefStore({ ...f.ports, identity: () => { enter(); return identity; } });
  const outcome = expect(readMany(store, references)).rejects.toMatchObject({ kind: "unexpected", cause: error });
  await Promise.race([entered, outcome]);
  try {
    expect(run).not.toHaveBeenCalled();
    expect(later).not.toHaveBeenCalled();
  } finally { releaseIdentity(null); }
  await outcome;
  expect(run).toHaveBeenCalledTimes(1);
  expect(later).not.toHaveBeenCalled();
});

it("rejects an item failure after a refusal without reading any further references", async () => {
  const f = await createRefReadFixture();
  const error = new Error("Identity failed");
  const identity = vi.fn(async () => { throw error; });
  const store = createRefStore({ ...f.ports, identity });
  await expect(readMany(store, [missing, personal, live])).rejects.toBe(error);
  expect(identity).toHaveBeenCalledTimes(1);
  expect(f.rawCalls.some((args) => args.includes("--batch"))).toBe(false);
  expect(f.rawCalls.filter(tips)).toHaveLength(1);
});

it("discards earlier items and captures the replacement repository when the store disappears", async () => {
  const f = await createRefReadFixture();
  const directory = join(f.root, ".git", "arc", "store");
  await f.ports.fs.mkdir(join(f.root, ".git", "arc"), { recursive: true });
  await f.exec("git", ["init", "--bare", directory]);
  await plantLive(f.root, directory);
  const fresh = makeMetaFixture("alpha") + "\nAfter move.\n";
  await plantLive(f.root, undefined, fresh);
  const identity = vi.fn(async () => {
    await f.ports.fs.removeDirectory(directory);
    return null;
  });
  const store = createRefStore({ ...f.ports, identity });
  expect(await readMany(store, [named, personal, named])).toMatchObject([
    { status: "ok", result: { content: fresh } }, { status: "refused", refusal: { code: "not-found" } },
    { status: "ok", result: { content: fresh } },
  ]);
  expect(identity).toHaveBeenCalledTimes(1);
  const listings = f.rawCalls.filter(tips);
  expect(listings).toHaveLength(2);
  expect(listings[0]).toContain(`--git-dir=${directory}`);
  expect(listings[1]).not.toContain(`--git-dir=${directory}`);
});

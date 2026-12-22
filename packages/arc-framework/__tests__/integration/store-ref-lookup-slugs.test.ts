/** A slug batch matches each input against the same captured lookup evidence. */

import { channel } from "node:diagnostics_channel";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import { GitBatchReadScope } from "../../src/lib/git/batch-reader.js";
import { SlugSchema, type Slug } from "../../src/lib/kernel/schema/slug.js";
import type { Store } from "../../src/lib/store/contract.js";
import { createKindRegistry, createRefStore, RecordReferenceSchema } from "../../src/lib/store/index.js";
import { withRefReadSession } from "../../src/lib/store/create.js";
import { PRODUCTION_REGISTRATIONS } from "../../src/lib/store/kinds/registrations.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { plantRef } from "../helpers/store/ref-plant.js";
import { createRefReadFixture } from "../helpers/store/ref-read.js";

const firstUid = "00000000-0000-4000-8000-000000000001";
const secondUid = "00000000-0000-4000-8000-000000000002";
const thirdUid = "00000000-0000-4000-8000-000000000003";
const alpha = SlugSchema.parse("alpha"), shared = SlugSchema.parse("shared"), absent = SlugSchema.parse("absent");

function lookupSlugs(store: Store, slugs: readonly Slug[]) {
  if (!store.lookupSlugs) throw new Error("Expected a batched slug lookup");
  return store.lookupSlugs({ slugs });
}

function observeSlugs(slugs: Slug[], visit: (slug: Slug) => void): Slug[] {
  slugs.forEach((slug, index) => Object.defineProperty(slugs, index, {
    get: () => { visit(slug); return slug; },
  }));
  return slugs;
}

function treeQueries(input?: Uint8Array): string[] {
  return new TextDecoder().decode(input).split("\n").filter((query) => query.endsWith("^{tree}"));
}

async function plantOwner(root: string, uid: string, slug: Slug, options: { gitDir?: string; unreadable?: boolean; formerSlugs?: Slug[] } = {}) {
  return plantRef(root, `refs/arc/work/${uid}`, [
    { path: `metadata-${uid}.json`, content: options.unreadable ? "not JSON" : JSON.stringify({
      formatVersion: 1, formats: {}, slug, formerSlugs: options.formerSlugs, primary: { role: "work-item/meta", placement: { kind: "active" } },
    }) },
    { path: `meta-${slug}.md`, content: makeMetaFixture(slug) },
  ], { gitDir: options.gitDir });
}

it("returns each match, ambiguity, and absence in order from one listing and one tree capture", async () => {
  const f = await createRefReadFixture();
  const first = await plantOwner(f.root, firstUid, alpha);
  const second = await plantOwner(f.root, secondUid, shared);
  const third = await plantOwner(f.root, thirdUid, shared);
  const treeCaptures: string[][] = [];
  const readers = new Set<GitBatchReadScope | undefined>();
  const identity = vi.fn(f.ports.identity);
  const store = createRefStore({ ...f.ports, identity, rawExec: (args, options) => {
    if (args.includes("--batch")) readers.add(options?.batchReader);
    const queries = treeQueries(options?.input);
    if (queries.length) treeCaptures.push(queries);
    return f.ports.rawExec(args, options);
  } });
  const slugs = [alpha, shared, absent, alpha];
  const results = await lookupSlugs(store, slugs);
  expect(f.rawCalls.filter((args) => args.includes("for-each-ref"))).toHaveLength(1);
  expect(treeCaptures).toEqual([[first, second, third].map(({ tip }) => `${tip}^{tree}`)]);
  expect(identity).toHaveBeenCalledTimes(1);
  expect([...readers]).toEqual([expect.any(GitBatchReadScope)]);
  expect(results).toMatchObject([
    { status: "ok", result: { reference: { owner: { name: alpha } } } },
    { status: "refused", refusal: { code: "ambiguous-match", tie: { liveness: "live", name: "current" }, remedy: expect.anything() } },
    { status: "refused", refusal: { code: "not-found" } },
    { status: "ok", result: { reference: { owner: { name: alpha } } } },
  ]);
  const expected = [];
  for (const slug of slugs) expected.push(await store.lookup({ kind: "slug", slug }));
  expect(results).toEqual(expected);
});

it("keeps an unreadable-holder refusal on the slug that lacks a conclusive match", async () => {
  const f = await createRefReadFixture();
  const former = SlugSchema.parse("former-alpha");
  await plantOwner(f.root, firstUid, alpha, { formerSlugs: [former] });
  await plantOwner(f.root, secondUid, shared, { unreadable: true });
  const slugs = [absent, alpha, shared, former];
  const results = await lookupSlugs(f.store, slugs);
  const fault = { status: "refused", refusal: { code: "namespace-corrupt", namespace: `refs/arc/work/${secondUid}` } };
  expect(results).toMatchObject([
    fault,
    { status: "ok", result: { reference: { owner: { name: alpha } } } },
    fault,
    fault,
  ]);
  await withRefReadSession(f.ports, async store => {
    for (const [index, slug] of slugs.entries()) {
      expect.soft(await f.store.lookup({ kind: "slug", slug })).toEqual(results[index]);
      expect.soft(await store.lookup({ kind: "slug", slug })).toEqual(results[index]);
      const reference = RecordReferenceSchema.parse({ owner: { type: "work-item", name: slug }, kind: "work-item/meta" });
      expect.soft(await store.read({ reference })).toEqual(await f.store.read({ reference }));
    }
  });
});

it("builds one name index per session and keeps repeated lookup work independent of unrelated owners", async () => {
  const f = await createRefReadFixture();
  const former = SlugSchema.parse("former-alpha");
  await plantOwner(f.root, firstUid, alpha, { formerSlugs: [former] });
  const inputs = [alpha, former, absent].map(slug => ({ kind: "slug" as const, slug }));
  const read = { reference: RecordReferenceSchema.parse({ owner: { type: "work-item", name: former }, kind: "work-item/meta" }) };
  const liveLookups = await lookupSlugs(f.store, [alpha, former, absent]);
  const liveRead = await f.store.read(read);
  const registry = f.ports.registry ?? createKindRegistry(PRODUCTION_REGISTRATIONS);
  const meta = registry["work-item/meta"];
  let pathResolutions = 0;
  const ports = { ...f.ports, registry: { ...registry, "work-item/meta": { ...meta,
    get ref() {
      pathResolutions += 1;
      return meta.ref;
    },
  } } };
  const measure = () => withRefReadSession(ports, async store => {
    expect(await Promise.all([store.lookup({ kind: "slug", slug: alpha }), store.read(read)])).toEqual([liveLookups[0], liveRead]);
    const before = pathResolutions;
    for (let repeat = 0; repeat < 6; repeat += 1) {
      expect(await Promise.all(inputs.map(input => store.lookup(input)))).toEqual(liveLookups);
      expect(await store.read(read)).toEqual(liveRead);
    }
    return pathResolutions - before;
  });
  const indexBuilds = channel("arc:store:lookup-index");
  const sessions: string[] = [];
  const collect = (event: unknown) => sessions.push((event as { session: string }).session);
  indexBuilds.subscribe(collect);
  try {
    const small = await measure();
    for (let owner = 2; owner <= 12; owner += 1) {
      await plantOwner(f.root, `00000000-0000-4000-8000-${String(owner).padStart(12, "0")}`, SlugSchema.parse(`other-${owner}`));
    }
    expect.soft(await measure()).toBe(small);
    expect(sessions).toEqual([expect.any(String), expect.any(String)]);
    expect(new Set(sessions)).toHaveLength(2);
  } finally {
    indexBuilds.unsubscribe(collect);
  }
});

it("skips Git and identity for an empty slug batch", async () => {
  const f = await createRefReadFixture();
  const identity = vi.fn(f.ports.identity);
  expect(await lookupSlugs(createRefStore({ ...f.ports, identity }), [])).toEqual([]);
  expect(f.processes()).toBe(0);
  expect(identity).not.toHaveBeenCalled();
});

it.each(["listing", "reader"] as const)("rejects if the shared %s fails", async (where) => {
  const f = await createRefReadFixture();
  await plantOwner(f.root, firstUid, alpha);
  const error = new Error("Lookup capture failed");
  const rawExec = vi.fn(async (args: string[], options?: Parameters<typeof f.ports.rawExec>[1]) => {
    if (args.includes(where === "listing" ? "for-each-ref" : "--batch")) throw error;
    return f.ports.rawExec(args, options);
  });
  const visit = vi.fn();
  await expect(lookupSlugs(createRefStore({ ...f.ports, rawExec }), observeSlugs([alpha, shared], visit))).rejects.toBe(error);
  expect(visit).not.toHaveBeenCalled();
  expect(rawExec.mock.calls.filter(([args]) => args.includes("for-each-ref"))).toHaveLength(1);
});

it("rejects after an earlier refusal and never starts the slug after the failed match", async () => {
  const f = await createRefReadFixture();
  await plantOwner(f.root, firstUid, alpha);
  const error = new Error("Match failed");
  const registry = createKindRegistry();
  const meta = registry["work-item/meta"];
  const visited: Slug[] = [];
  const matched = new Set<Slug>();
  const store = createRefStore({ ...f.ports, registry: { ...registry, "work-item/meta": { ...meta,
    get ref() {
      const slug = visited.at(-1);
      if (slug) matched.add(slug);
      if (slug === shared) throw error;
      return meta.ref;
    },
  } } });
  expect(await store.lookup({ kind: "slug", slug: absent })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
  const slugs = observeSlugs([absent, shared, alpha], (slug) => { visited.push(slug); });
  await expect(lookupSlugs(store, slugs)).rejects.toBe(error);
  expect(visited).toEqual([absent, shared]);
  expect([...matched]).toEqual([absent, shared]);
});

it("matches every slug again against the replacement store if the directory vanishes", async () => {
  const f = await createRefReadFixture();
  const directory = join(f.root, ".git", "arc", "store");
  await f.ports.fs.mkdir(join(f.root, ".git", "arc"), { recursive: true });
  await f.exec("git", ["init", "--bare", directory]);
  const planted = await plantOwner(f.root, firstUid, alpha, { gitDir: directory });
  const metadata = planted.blobs.get(`metadata-${firstUid}.json`);
  if (!metadata) throw new Error("Expected planted owner metadata");
  const replacement = await plantOwner(f.root, secondUid, alpha);
  const identity = vi.fn(f.ports.identity);
  const treeCaptures: string[][] = [];
  const visited: Slug[] = [];
  const rawExec: typeof f.ports.rawExec = async (args, options) => {
    const queries = treeQueries(options?.input);
    if (queries.length) treeCaptures.push(queries);
    const result = await f.ports.rawExec(args, options);
    if (args.includes(`--git-dir=${directory}`) && args.includes("--batch")
      && Buffer.from(options?.input ?? "").includes(Buffer.from(metadata))) await f.ports.fs.removeDirectory(directory);
    return result;
  };
  const slugs = observeSlugs([alpha, absent, alpha], (slug) => { visited.push(slug); });
  expect(await lookupSlugs(createRefStore({ ...f.ports, identity, rawExec }), slugs)).toMatchObject([
    { status: "ok", result: { reference: { owner: { uid: secondUid } } } },
    { status: "refused", refusal: { code: "not-found" } },
    { status: "ok", result: { reference: { owner: { uid: secondUid } } } },
  ]);
  const listings = f.rawCalls.filter((args) => args.includes("for-each-ref"));
  expect(listings).toHaveLength(2);
  expect(listings[0]).toContain(`--git-dir=${directory}`);
  expect(listings[1]).not.toContain(`--git-dir=${directory}`);
  expect(treeCaptures).toEqual([[`${planted.tip}^{tree}`], [`${replacement.tip}^{tree}`]]);
  expect(visited).toEqual([alpha, absent, alpha, alpha, absent, alpha]);
  expect(identity).toHaveBeenCalledTimes(1);
});

import { describe, expect, it } from "vitest";
import { join } from "node:path";
import { SlugSchema } from "../../src/lib/kernel/schema/slug.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import type { GitBatchReadScope } from "../../src/lib/git/batch-reader.js";
import { withRefReadSession } from "../../src/lib/store/create.js";
import { metadataParseChannel, type MetadataParseEvent } from "../../src/lib/store/diagnostics.js";
import { RecordReferenceSchema } from "../../src/lib/store/identity.js";
import type { LookupInput } from "../../src/lib/store/lookup.js";
import { expandStoredPath } from "../../src/lib/store/stored-path.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { createRefReadFixture } from "../helpers/store/ref-read.js";
import { removeLooseObject } from "../helpers/store/ref-plant.js";
import { makeGitProcessError } from "../helpers/git-exec-fake.js";
import { success } from "../helpers/store/suite-tools.js";
import type { Store } from "../../src/lib/store/contract.js";

const provenance = { verb: "test-read", lifecycleAction: "update" };
const slug = SlugSchema.parse("alpha");
const byName = RecordReferenceSchema.parse({ owner: { type: "work-item", name: slug }, kind: "work-item/meta" });
const bySlug = { kind: "slug", slug } as const;
const branch = { repository: "repo", ref: "feat/alpha", linkedAs: "created" } as const;

async function fixture(layout: "default" | "separate") {
  const f = await createRefReadFixture();
  if (layout === "separate") await f.exec("git", ["config", "remote.origin.arc-state", "off"]);
  const written = success(await f.store.write({ action: "put", expected: null, reference: byName,
    content: makeMetaFixture(slug), links: { branches: [{ ...branch, excluded: [] }] },
    placement: { kind: "active" }, provenance }));
  if (written.reference.owner.type !== "work-item" || !written.reference.owner.uid || !written.version) throw new Error("Expected a stored owner");
  const gitDir = layout === "separate" ? join(f.root, ".git", "arc", "store") : undefined;
  return { ...f, written, gitDir, uid: written.reference.owner.uid, version: written.version };
}

async function rename(f: Awaited<ReturnType<typeof fixture>>) {
  const reference = RecordReferenceSchema.parse({ ...f.written.reference, owner: { ...f.written.reference.owner, name: "beta" } });
  return success(await f.store.write({ action: "put", expected: f.version, reference, content: makeMetaFixture("beta"),
    placement: { kind: "active" }, provenance: { verb: "rename", lifecycleAction: "rename" } }));
}

function storeGit(f: Awaited<ReturnType<typeof fixture>>, args: string[]) {
  return f.exec("git", [...f.gitDir ? [`--git-dir=${f.gitDir}`] : [], ...args]);
}

describe.each(["default", "separate"] as const)("session lookup (%s)", (layout) => {
  it("answers slug, claim and branch lookups from one metadata capture after a rename", async () => {
    const f = await fixture(layout);
    const inputs: LookupInput[] = [
      bySlug,
      { kind: "claim", claim: { kind: "work-unit", slug, uid: f.uid } },
      { kind: "ref", repository: branch.repository, ref: branch.ref },
    ];
    const events: MetadataParseEvent[] = [];
    const collect = (event: unknown) => events.push(event as MetadataParseEvent);
    metadataParseChannel.subscribe(collect);
    try {
      await withRefReadSession(f.ports, async (store) => {
        const renamed = await rename(f);
        expect(success(await f.store.lookup(bySlug)).reference).toEqual(renamed.reference);
        const before = f.processes();
        for (const input of inputs) expect(success(await store.lookup(input)).reference).toEqual(f.written.reference);
        expect(f.processes() - before).toBe(0);
      });
      expect(events.filter(({ session }) => session !== null)).toHaveLength(1);
    } finally {
      metadataParseChannel.unsubscribe(collect);
    }
  });

  it("reads the opening owner by UID and walks its opening history after a rename", async () => {
    const f = await fixture(layout);
    const { reference } = f.written;
    const beforeRead = await f.store.read({ reference });
    const beforeHistory = await f.store.history({ reference: byName });
    expect(success(beforeHistory).map(({ content }) => content)).toEqual([makeMetaFixture(slug)]);
    await withRefReadSession(f.ports, async (store) => {
      const renamed = await rename(f);
      expect(success(await f.store.read({ reference })).reference).toEqual(renamed.reference);
      expect(success(await f.store.history({ reference: byName })).length).toBeGreaterThan(1);
      expect.soft(await store.read({ reference })).toEqual(beforeRead);
      expect(await store.history({ reference: byName })).toEqual(beforeHistory);
    });
  });

  it("captures replacement evidence fetched after a process-wide lookup", async () => {
    const f = await fixture(layout);
    const { ref } = expandStoredPath(f.written.reference);
    const original = (await storeGit(f, ["rev-parse", ref])).stdout.trim();
    const renamed = await rename(f);
    const replacement = (await storeGit(f, ["rev-parse", ref])).stdout.trim();
    const replaceRef = `refs/replace/${original}`;
    await storeGit(f, ["push", f.remote, `${replacement}:${replaceRef}`]);
    await storeGit(f, ["update-ref", ref, original, replacement]);
    expect(success(await f.store.lookup(bySlug)).reference).toEqual(f.written.reference);
    await storeGit(f, ["fetch", "--no-auto-maintenance", f.remote, `${replaceRef}:${replaceRef}`]);
    expect(success(await f.store.lookup(bySlug)).reference).toEqual(f.written.reference);
    await withRefReadSession(f.ports, async (store) => {
      expect(success(await store.lookup(bySlug)).reference).toEqual(renamed.reference);
    });
    expect(success(await f.store.lookup(bySlug)).reference).toEqual(f.written.reference);
  });

  it("reads an archived name after the reader reopens and another owner's directory is lost", async () => {
    const f = await fixture(layout);
    const ended = success(await f.store.write({ action: "put", reference: f.written.reference, expected: f.version,
      content: makeMetaFixture(slug), placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q1") }, provenance }));
    const other = success(await f.store.write({ action: "put", expected: null,
      reference: RecordReferenceSchema.parse({ ...byName, owner: { type: "work-item", name: "other" } }),
      content: makeMetaFixture("other"), placement: { kind: "active" }, provenance }));
    const { ref } = expandStoredPath(other.reference);
    const directory = (await storeGit(f, ["rev-parse", `${ref}^{tree}`])).stdout.trim();
    const gitArgs = f.gitDir ? [`--git-dir=${f.gitDir}`] : [];
    const bytes = (await f.ports.rawExec([...gitArgs, "cat-file", "tree", directory])).stdout;
    const read = { reference: byName };
    const original = await f.store.read(read);
    expect(success(original).reference).toEqual(ended.reference);
    let reader: GitBatchReadScope | undefined;
    const ports: typeof f.ports = { ...f.ports, rawExec: (args, options) => {
      reader = options?.batchReader ?? reader;
      return f.ports.rawExec(args, options);
    } };
    await withRefReadSession(ports, async (store) => {
      expect(success(await store.lookup(bySlug)).reference).toEqual(ended.reference);
      await removeLooseObject(f.root, directory, f.gitDir);
      if (!reader) throw new Error("The lookup did not open a reader");
      await reader.reset();
      const before = f.processes();
      expect(await store.read(read)).toEqual(original);
      expect(f.processes() - before).toBe(1);
    });
    const refused = await f.store.read(read);
    expect(refused).toMatchObject({ status: "refused", refusal: { code: "state-unresolvable", condition: expect.stringContaining(ref) } });
    await withRefReadSession(f.ports, async (store) => {
      expect(await store.read(read)).toEqual(refused);
      await f.ports.rawExec([...gitArgs, "hash-object", "-t", "tree", "-w", "--stdin"], { input: bytes });
      expect(await store.read(read)).toEqual(original);
    });
  });

  it("reports the ref-listing failure to every read", async () => {
    const f = await fixture(layout);
    const version = success(await f.store.version());
    const failure = makeGitProcessError({ command: "git", args: ["for-each-ref"], exitCode: 128, stderr: "fixture ref listing failed" });
    const ports: typeof f.ports = { ...f.ports, rawExec: (args, options) => {
      if (args.includes("for-each-ref")) return Promise.reject(failure);
      return f.ports.rawExec(args, options);
    } };
    const reads: Record<string, (store: Store) => Promise<unknown>> = {
      lookup: store => store.lookup(bySlug),
      name: store => store.read({ reference: byName }),
      uid: store => store.read({ reference: f.written.reference }),
      history: store => store.history({ reference: byName }),
      list: store => store.list({ family: "work-item" }),
      version: store => store.version(),
      savedRead: store => store.read({ reference: byName, asOf: version }),
      savedList: store => store.list({ family: "work-item", asOf: version }),
      changes: store => store.changes({ from: version, to: version }),
    };
    for (const [name, read] of Object.entries(reads)) {
      await expect.soft(withRefReadSession(ports, read), name).rejects.toBe(failure);
    }
  });
});

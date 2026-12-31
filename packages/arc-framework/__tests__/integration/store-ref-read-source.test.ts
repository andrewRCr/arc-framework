/** Independently acquired upstream state through the public read-only store factory. */

import { keeperDeleteFault } from "../helpers/store/keeper-delete-fault.js";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import { writeLineageRecord } from "../../src/lib/store/kinds/lineage/index.js";
import { ArchiveQuarterSchema, SlugSchema } from "../../src/lib/kernel/index.js";
import { createReadSourceStore, createRefStore, HistoryRefSchema, RecordReferenceSchema, PushResultSchema } from "../../src/lib/store/index.js";
import { refSyncFixture } from "../helpers/store/ref-sync.js";
import { removeLooseObject } from "../helpers/store/ref-plant.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { success } from "../helpers/store/suite-tools.js";
import { listContent, removalRecord } from "../helpers/store/removal-writes.js";

const provenance = { verb: "edit", lifecycleAction: "save" };

async function sourceFixture(layout: "default" | "separate", copyIntoLocal = true) {
  const h = await refSyncFixture(layout);
  const primary = success(await h.a.store.write({ action: "put", expected: null,
    reference: RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name: "alpha" } }),
    content: makeMetaFixture("alpha"), placement: { kind: "active" }, provenance: { verb: "start", lifecycleAction: "seed" } }));
  const reference = RecordReferenceSchema.parse({ kind: "work-item/companion", owner: primary.reference.owner, key: "extra" });
  success(await h.a.store.write({ action: "put", reference, expected: null, content: "Upstream notes.\n", provenance }));
  await h.a.git(["push", h.remoteName, "refs/arc/work/*:refs/arc/work/*"]);
  if (copyIntoLocal) {
    await h.b.git(["fetch", h.origin, "refs/arc/work/*:refs/arc/work/*"]);
    const local = success(await h.b.store.read({ reference }));
    success(await h.b.store.write({ action: "put", reference, expected: local.version, content: "Local notes.\n", provenance }));
  }
  const state = join(h.b.root, "state.git");
  await h.b.exec("git", ["init", "--bare", state]);
  await h.b.git(["remote", "set-url", h.remoteName, state]);
  await h.b.exec("git", ["remote", "add", "upstream", h.origin]);
  await h.b.exec("git", ["config", "remote.upstream.arc-state", "read"]);
  return { ...h, primary: primary.reference, reference, source: createReadSourceStore(h.b.ports, "upstream") };
}

async function addLocalOnly(h: Awaited<ReturnType<typeof sourceFixture>>) {
  return success(await h.b.store.write({ action: "put", expected: null,
    reference: RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name: "local-only" } }),
    content: makeMetaFixture("local-only"), placement: { kind: "active" }, provenance: { verb: "start", lifecycleAction: "seed" } }));
}

async function sourceStates(layout: "default" | "separate") {
  const h = await sourceFixture(layout);
  success(await h.b.store.pull());
  const before = success(await h.source.version());
  const local = success(await h.a.store.read({ reference: h.reference }));
  success(await h.a.store.write({ action: "put", reference: h.reference, expected: local.version, content: "Updated upstream.\n", provenance }));
  await h.a.git(["push", h.remoteName, "refs/arc/work/*:refs/arc/work/*"]);
  success(await h.b.store.pull());
  const after = success(await h.source.version());
  return { ...h, before, after };
}

describe.each(["default", "separate"] as const)("read-source store (%s)", (layout) => {
  it("reads upstream bytes while preserving the local view", async () => {
    const h = await sourceFixture(layout);
    const pulled = success(await h.b.store.pull());
    expect(pulled.pulls).toContainEqual(expect.objectContaining({ remote: "upstream", role: "read", status: "pulled" }));
    expect(success(await h.source.read({ reference: h.reference })).content).toBe("Upstream notes.\n");
    expect(success(await h.b.store.read({ reference: h.reference })).content).toBe("Local notes.\n");
  });

  it("batches point reads from upstream state", async () => {
    const h = await sourceFixture(layout);
    const local = await addLocalOnly(h);
    success(await h.b.store.pull());
    if (!h.source.readMany || !h.source.lookupSlugs) throw new Error("Expected batched read-source operations");
    const read = await h.source.read({ reference: h.reference });
    const localRead = await h.source.read({ reference: local.reference });
    expect(success(read).content).toBe("Upstream notes.\n");
    expect(localRead).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
    expect(await h.source.readMany({ references: [local.reference, h.reference] })).toEqual([localRead, read]);

    const slugs = [SlugSchema.parse("alpha"), SlugSchema.parse("local-only")];
    expect(await h.source.lookupSlugs({ slugs })).toEqual([
      { status: "ok", result: { reference: h.primary } },
      expect.objectContaining({ status: "refused", refusal: expect.objectContaining({ code: "not-found" }) }),
    ]);
  });

  it("lists only the upstream's records", async () => {
    const h = await sourceFixture(layout);
    await addLocalOnly(h);
    success(await h.b.store.pull());
    const listed = success(await h.source.list({ family: "work-item", kind: "work-item/meta" }));
    expect(listed.status).toBe("complete");
    if (listed.status !== "complete") throw new Error("Incomplete source listing");
    expect(listed.records.map(({ reference }) => reference.owner.name)).toEqual(["alpha"]);
    expect(listed.diagnostics).toEqual([]);
  });

  it("looks up upstream owners without resolving local-only owners", async () => {
    const h = await sourceFixture(layout);
    await addLocalOnly(h);
    success(await h.b.store.pull());
    expect(success(await h.source.lookup({ kind: "slug", slug: SlugSchema.parse("alpha") })).reference).toEqual(h.primary);
    expect(await h.source.lookup({ kind: "slug", slug: SlugSchema.parse("local-only") })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
    expect(success(await h.b.store.lookup({ kind: "slug", slug: SlugSchema.parse("local-only") })).reference.owner.name).toBe("local-only");
  });

  it("returns the upstream's open work alone", async () => {
    const h = await sourceFixture(layout);
    await addLocalOnly(h);
    success(await h.b.store.pull());
    if (!h.source.openWork || !h.b.store.openWork) throw new Error("Expected a read of open work");
    expect(success(await h.source.openWork())).toMatchObject({ items: [{ name: "alpha", reference: h.primary }], unread: [] });
    expect(success(await h.b.store.openWork()).items.map(({ name }) => name).sort()).toEqual(["alpha", "local-only"]);
  });

  it("finds the upstream's past removals alone", async () => {
    const h = await sourceFixture(layout);
    const remove = async ({ store }: typeof h.a, kind: "work-item/inbound" | "project-inbox/inbox", id: string) => {
      const reference = RecordReferenceSchema.parse({ kind, owner: kind === "work-item/inbound" ? h.primary.owner : { type: "project", name: "project" } });
      const list = success(await store.write({ action: "put", reference, expected: null, content: listContent(kind, [id]), provenance }));
      success(await store.batch({ writes: [{ action: "put", reference, expected: list.version ?? null, content: listContent(kind, []) }],
        provenance: { ...provenance, removals: [removalRecord(reference, id)] } }));
    };
    await remove(h.a, "work-item/inbound", "aaaaaaaa");
    await h.a.git(["push", h.remoteName, "refs/arc/work/*:refs/arc/work/*"]);
    await remove(h.b, "project-inbox/inbox", "bbbbbbbb");
    success(await h.b.store.pull());
    if (!h.source.pastRemovals) throw new Error("Expected a search for past removals");
    const { removals } = success(await h.source.pastRemovals({ lists: "all", ids: ["aaaaaaaa", "bbbbbbbb"] }));
    expect(removals.map(({ removal }) => removal.id)).toEqual(["aaaaaaaa"]);
  });

  it("finds a past version on the upstream's line alone", async () => {
    const h = await sourceFixture(layout), savedBy = new Date(Date.now() + 86_400_000);
    if (!h.source.pastVersion || !h.b.store.pastVersion) throw new Error("Expected a search for a past version");
    success(await h.b.store.pull());
    expect(success(await h.source.pastVersion({ reference: h.reference, savedBy }))).toMatchObject({ state: "saved", version: { content: "Upstream notes.\n" } });
    expect(success(await h.b.store.pastVersion({ reference: h.reference, savedBy }))).toMatchObject({ state: "saved", version: { content: "Local notes.\n" } });
  });

  it("retains the source version without replacing the main store's version", async () => {
    const h = await sourceFixture(layout);
    success(await h.b.store.pull());
    const own = success(await h.b.store.version()), source = success(await h.source.version());
    expect(source).not.toBe(own);
    expect((await h.b.git(["rev-parse", "refs/arc/tmp/read/upstream/version"])).stdout).toBe(source);
    expect((await h.b.git(["rev-parse", "refs/arc/tmp/version"])).stdout).toBe(own);
  });

  it("reads and lists a source snapshot after the upstream advances", async () => {
    const h = await sourceStates(layout);
    expect(success(await h.source.read({ reference: h.reference, asOf: h.before })).content).toBe("Upstream notes.\n");
    expect(success(await h.source.read({ reference: h.reference })).content).toBe("Updated upstream.\n");
    const listed = success(await h.source.list({ family: "work-item", kind: "work-item/companion", asOf: h.before }));
    expect(listed.status).toBe("complete");
    if (listed.status !== "complete") throw new Error("Incomplete source snapshot");
    expect(listed.records.map(({ content }) => content)).toEqual(["Upstream notes.\n"]);
    expect(success(await h.b.store.read({ reference: h.reference })).content).toBe("Local notes.\n");
  });

  if (layout === "default") {
    it("reads source history without the local fork's edit", async () => {
      const h = await sourceStates(layout);
      const history = success(await h.source.history({ reference: h.reference }));
      expect(history.map(({ content }) => content)).toEqual(["Updated upstream.\n", "Upstream notes.\n"]);
    });

    it("reports changes between source versions", async () => {
      const h = await sourceStates(layout);
      expect(h.after).not.toBe(h.before);
      const changed = success(await h.source.changes({ from: h.before, to: h.after, references: [h.reference] }));
      expect(changed.map(({ content }) => content)).toEqual(["Updated upstream.\n"]);
    });
  }

  it.each(["pull", "push"] as const)("keeps read sources active when configuration stops the state %s", async (operation) => {
    const h = await sourceFixture(layout);
    if (layout === "default") {
      await h.b.exec("git", ["remote", "add", "other", h.origin]);
      await h.b.exec("git", ["config", "remote.other.arc-state", "push"]);
    } else await h.b.exec("git", ["config", "remote.origin.arc-state", "push"]);
    const result = success(await h.b.store[operation]());
    expect(result.states).toContainEqual(expect.objectContaining({ status: layout === "default" ? "designation-ambiguous" : "move-incomplete" }));
    expect(result.pulls).toContainEqual(expect.objectContaining({ remote: "upstream", role: "read", status: "pulled" }));
    expect(result.pulls.some(({ role }) => role === "state")).toBe(false);
    if (operation === "push") expect(PushResultSchema.parse(result).publishes).toEqual([]);
    expect(success(await h.source.read({ reference: h.reference })).content).toBe("Upstream notes.\n");
    expect(success(await h.b.store.read({ reference: h.reference })).content).toBe("Local notes.\n");
  });

  if (layout === "separate") {
    it("reads the code remote by its resolved URL where the store has separate configuration", async () => {
      const h = await sourceFixture(layout);
      await h.b.exec("git", ["remote", "remove", "upstream"]);
      await h.b.exec("git", ["remote", "set-url", "origin", h.origin]);
      await h.b.exec("git", ["config", "remote.origin.arc-state", "read"]);
      const source = createReadSourceStore(h.b.ports, "origin");
      const result = success(await h.b.store.pull());
      expect(result.pulls).toContainEqual(expect.objectContaining({ remote: "origin", role: "read", status: "pulled" }));
      expect(success(await source.read({ reference: h.reference })).content).toBe("Upstream notes.\n");
      expect(success(await h.b.store.read({ reference: h.reference })).content).toBe("Local notes.\n");
    });
  }

  it("excludes every identity scope and never publishes to the read source", async () => {
    const h = await sourceFixture(layout);
    const personal = RecordReferenceSchema.parse({ kind: "personal/inbox", owner: { type: "person", name: "andrew" } });
    success(await h.a.store.write({ action: "put", reference: personal, expected: null, content: "# Upstream inbox\n", provenance }));
    const alex = createRefStore({ ...h.a.ports, identity: async () => SlugSchema.parse("alex"), actor: async () => "alex@00000000-0000-4000-8000-000000000001" });
    success(await alex.write({ action: "put", reference: RecordReferenceSchema.parse({ ...personal, owner: { type: "person", name: "alex" } }), expected: null, content: "# Alex inbox\n", provenance }));
    await h.a.git(["push", h.remoteName, "refs/arc/*:refs/arc/*"]);
    success(await h.b.store.write({ action: "put", reference: personal, expected: null, content: "# Local inbox\n", provenance }));
    const before = (await h.remote("git", ["for-each-ref", "--format=%(refname) %(objectname)", "refs/arc/"])).stdout;
    const pulled = success(await h.b.store.push());
    const outcome = pulled.pulls.find(({ remote }) => remote === "upstream");
    expect(outcome).toMatchObject({ role: "read", status: "pulled" });
    expect(outcome?.families).not.toEqual(expect.arrayContaining(["personal", "claims"]));
    expect((await h.b.git(["for-each-ref", "--format=%(refname)", "refs/arc-remotes/upstream/user/"])).stdout).toBe("");
    expect(await h.source.read({ reference: personal })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
    expect(success(await h.b.store.read({ reference: personal })).content).toBe("# Local inbox\n");
    expect((await h.remote("git", ["for-each-ref", "--format=%(refname) %(objectname)", "refs/arc/"])).stdout).toBe(before);
    expect(success(await h.source.read({ reference: h.reference })).content).toBe("Upstream notes.\n");
  });

  it("recovers a source snapshot by pulling the history ref its refusal names", async () => {
    const h = await sourceFixture(layout, false);
    const state = success(await h.a.store.version());
    success(await h.a.store.write({ action: "put", expected: null,
      reference: RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name: "carrier" } }),
      content: makeMetaFixture("carrier", { stateAtHandoff: state }), placement: { kind: "active" }, provenance: { verb: "start", lifecycleAction: "seed" } }));
    success(await h.a.store.write({ action: "put", reference: h.primary, expected: success(await h.a.store.read({ reference: h.primary })).version,
      content: makeMetaFixture("alpha"), placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") }, provenance: { verb: "archive", lifecycleAction: "archive" } }));
    success(await h.a.store.push());
    success(await h.b.store.pull());
    const history = HistoryRefSchema.parse(`refs/arc/history/work/${"uid" in h.primary.owner ? h.primary.owner.uid : ""}`);
    const refused = await h.source.read({ reference: h.reference, asOf: state });
    expect(refused).toMatchObject({ status: "refused", refusal: { code: "state-unresolvable", historyRefs: [history] } });
    if (refused.status !== "refused" || refused.refusal.code !== "state-unresolvable") throw new Error("Missing source history refusal");
    const pulled = success(await h.b.store.pull({ history: refused.refusal.historyRefs }));
    expect(pulled.pulls.every(({ status }) => status !== "failed")).toBe(true);
    expect(success(await h.source.read({ reference: h.reference, asOf: state })).content).toBe("Upstream notes.\n");
    expect((await h.b.git(["for-each-ref", "--format=%(refname)", "refs/arc-remotes/upstream/history/"])).stdout).toBe(history.replace("refs/arc/", "refs/arc-remotes/upstream/"));
    expect(await h.b.store.read({ reference: h.reference })).toMatchObject({ status: "refused" });
  });

  it("offers only an executable take-theirs remedy for a rewritten read source", async () => {
    const h = await sourceFixture(layout);
    success(await h.b.store.pull());
    const uid = "uid" in h.primary.owner ? h.primary.owner.uid : "";
    const ref = `refs/arc/work/${uid}`, tracking = `refs/arc-remotes/upstream/work/${uid}`;
    const first = (await h.a.git(["rev-parse", ref])).stdout;
    success(await h.a.store.write({ action: "put", reference: h.reference, expected: success(await h.a.store.read({ reference: h.reference })).version,
      content: "Second upstream.\n", provenance }));
    await h.a.git(["push", h.remoteName, `${ref}:${ref}`]);
    success(await h.b.store.pull());
    const second = (await h.a.git(["rev-parse", ref])).stdout;
    await h.a.git(["update-ref", ref, first, second]);
    success(await h.a.store.write({ action: "put", reference: h.reference, expected: success(await h.a.store.read({ reference: h.reference })).version,
      content: "Rewritten upstream.\n", provenance }));
    await h.a.git(["push", `--force-with-lease=${ref}:${second}`, h.remoteName, `${ref}:${ref}`]);
    const outcome = success(await h.b.store.pull()).pulls.find(({ remote }) => remote === "upstream");
    const notice = outcome?.notices.find(({ kind }) => kind === "history-diverged");
    expect(notice).toMatchObject({ kind: "history-diverged", ref });
    if (notice?.kind !== "history-diverged") throw new Error("Missing source rewrite notice");
    expect((await h.b.git(["rev-parse", tracking])).stdout).toBe(second);
    expect(success(await h.source.read({ reference: h.reference })).content).toBe("Second upstream.\n");
    expect(notice.remedy.text).toContain("Take theirs");
    expect(notice.remedy.text).not.toMatch(/Keep ours|Merge both|update-ref|push/iu);
    expect(notice.remedy.argv?.[0]).toBe("git");
    if (!notice.remedy.argv) throw new Error("Missing executable source remedy");
    await h.b.exec("git", notice.remedy.argv.slice(1));
    const repaired = success(await h.b.store.pull());
    expect(repaired.pulls.flatMap(({ notices }) => notices).some(({ kind }) => kind === "history-diverged")).toBe(false);
    expect(success(await h.source.read({ reference: h.reference })).content).toBe("Rewritten upstream.\n");
    expect(success(await h.b.store.read({ reference: h.reference })).content).toBe("Local notes.\n");
  });

  it.each(["local-only", "state-remote", "existing-id"] as const)("adopts the source project identity only into an uninitialized store with no state remote: %s", async (mode) => {
    const unplaced = layout === "default" && mode === "local-only", storeDirectory = join(".git", "arc", "store");
    const h = await sourceFixture(layout, !unplaced);
    const reference = RecordReferenceSchema.parse({ kind: "project-registry/identity", owner: { type: "project", name: "project" } });
    const projectId = "34567890-1234-4234-8234-123456789abc", existingId = "34567890-1234-4234-8234-123456789abd";
    const content = JSON.stringify({ projectId });
    success(await h.a.store.write({ action: "put", reference, expected: null, content, provenance: { verb: "init", lifecycleAction: "seed" } }));
    await h.a.git(["push", h.remoteName, "refs/arc/project/*:refs/arc/project/*"]);
    if (mode !== "state-remote") await h.b.git(["config", `remote.${h.remoteName}.arc-state`, "off"]);
    if (unplaced) await expect(h.b.ports.fs.lstat(join(h.b.root, storeDirectory))).rejects.toMatchObject({ code: "ENOENT" });
    if (mode === "existing-id") success(await h.b.store.write({ action: "put", reference, expected: null, content: JSON.stringify({ projectId: existingId }), provenance: { verb: "init", lifecycleAction: "seed" } }));
    const pulled = success(await h.b.store.pull());
    expect(pulled.pulls).toContainEqual(expect.objectContaining({ remote: "upstream", role: "read", status: "pulled" }));
    if (layout === "default" && mode === "existing-id") {
      expect(pulled.states).toContainEqual(expect.objectContaining({ status: "move-incomplete" }));
      await expect(h.b.ports.fs.lstat(join(h.b.root, storeDirectory))).rejects.toMatchObject({ code: "ENOENT" });
    } else if (mode !== "state-remote") expect(pulled.states).toEqual([{ status: "no-remote" }]);
    if (unplaced) expect((await h.b.ports.fs.lstat(join(h.b.root, storeDirectory))).isDirectory()).toBe(true);
    expect(success(await h.source.read({ reference })).content).toBe(content);
    if (mode === "state-remote") {
      expect(await h.b.store.read({ reference })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
      return;
    }
    const record = success(await h.b.store.read({ reference }));
    expect(record.content).toBe(mode === "local-only" ? content : JSON.stringify({ projectId: existingId }));
    if (mode === "local-only") expect(success(await h.b.store.history({ reference }))[0]?.provenance).toMatchObject({ verb: "sync", lifecycleAction: "adopt-project-id" });
    success(await h.b.store.pull());
    expect(success(await h.b.store.read({ reference })).version).toBe(record.version);
    expect(success(await h.b.store.history({ reference }))).toHaveLength(1);
    if (unplaced) expect(await h.b.store.read({ reference: h.reference })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
    else expect(success(await h.b.store.read({ reference: h.reference })).content).toBe("Local notes.\n");
  });

});

describe.each(["default", "separate"] as const)("concurrent read-source adoption in %s", layout => {
  const identity = RecordReferenceSchema.parse({ kind: "project-registry/identity", owner: { type: "project", name: "project" } });
  const content = JSON.stringify({ projectId: "34567890-1234-4234-8234-123456789abc" });
  async function uninitialized() {
    const h = await sourceFixture(layout, false);
    success(await h.a.store.write({ action: "put", reference: identity, expected: null, content,
      provenance: { verb: "init", lifecycleAction: "seed" } }));
    await h.a.git(["push", h.remoteName, "refs/arc/project/*:refs/arc/project/*"]);
    await h.b.git(["config", `remote.${h.remoteName}.arc-state`, "off"]);
    return h;
  }
  it("refuses the whole pull when the fetched identity blob is missing and adopts after repair", async () => {
    const h = await uninitialized();
    let removed = false, oid = "", bytes = "", directory = "";
    const store = createRefStore({ ...h.b.ports, exec: async (command, args, options) => {
      const fetched = await h.b.ports.exec(command, args, options);
      if (!removed && args.includes("fetch") && options?.input?.includes(":refs/arc-remotes/upstream/")) {
        directory = (await h.b.git(["rev-parse", "--absolute-git-dir"])).stdout.trim();
        oid = (await h.b.git(["rev-parse", "refs/arc-remotes/upstream/project/registry:identity.json"])).stdout.trim();
        bytes = (await h.b.git(["cat-file", "blob", oid])).stdout;
        removed = true;
        await removeLooseObject(h.b.root, oid, directory);
      }
      return fetched;
    } });
    const refused = await store.pull();
    expect(removed).toBe(true);
    await expect(h.b.git(["cat-file", "-e", oid])).rejects.toBeDefined();
    expect(refused).toMatchObject({ status: "refused", refusal: {
      code: "state-unresolvable", class: "recoverable", historyRefs: [],
      condition: expect.stringContaining(oid), remedy: { text: expect.stringMatching(/restore|fetch/iu) },
    } });
    expect(await h.b.store.read({ reference: identity })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
    const restored = await h.b.exec("git", [`--git-dir=${directory}`, "hash-object", "-t", "blob", "-w", "--stdin"], { input: bytes });
    expect(restored.stdout.trim()).toBe(oid);
    expect(success(await store.pull()).pulls).toContainEqual(expect.objectContaining({ remote: "upstream", status: "pulled" }));
    expect(success(await h.b.store.read({ reference: identity })).content).toBe(content);
    expect(success(await h.b.store.history({ reference: identity }))).toEqual([
      expect.objectContaining({ provenance: expect.objectContaining({ lifecycleAction: "adopt-project-id" }) }),
    ]);
  });
  it("accepts a concurrently created identity without recording a second adoption", async () => {
    const h = await uninitialized();
    let race = true;
    const store = createRefStore({ ...h.b.ports, lock: async (ref, waitMs) => {
      if (race && ref === "refs/arc/project/registry") {
        race = false;
        success(await h.b.store.write({ action: "put", reference: identity, expected: null, content,
          provenance: { verb: "init", lifecycleAction: "concurrent-create" } }));
      }
      return h.b.ports.lock(ref, waitMs);
    } });
    const result = success(await store.pull());
    expect(race).toBe(false);
    expect(result.pulls).toContainEqual(expect.objectContaining({ remote: "upstream", role: "read", status: "pulled" }));
    expect(success(await h.b.store.read({ reference: identity })).content).toBe(content);
    expect(success(await h.b.store.history({ reference: identity }))).toEqual([
      expect.objectContaining({ provenance: expect.objectContaining({ lifecycleAction: "concurrent-create" }) }),
    ]);
    expect(success(await store.pull()).pulls).toContainEqual(expect.objectContaining({ remote: "upstream", status: "noop" }));
    expect(success(await h.b.store.history({ reference: identity }))).toHaveLength(1);
  });
  it("preserves a recoverable adoption lock refusal and adopts after release", async () => {
    const h = await uninitialized(), key = "refs/arc/project/registry";
    const release = await h.b.ports.lock(key);
    const store = createRefStore({ ...h.b.ports, lock: (ref, waitMs) => h.b.ports.lock(ref, ref === key ? 1 : waitMs) });
    try {
      expect(await store.pull()).toMatchObject({ status: "refused", refusal: { code: "lock-held", class: "recoverable",
        remedy: { text: expect.stringContaining("retry") } } });
      expect(await h.b.store.read({ reference: identity })).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
    } finally { await release(); }
    const result = success(await store.pull());
    expect(result.pulls.every(({ status }) => status !== "failed")).toBe(true);
    expect(success(await h.b.store.read({ reference: identity })).content).toBe(content);
    expect(success(await h.b.store.history({ reference: identity }))).toEqual([
      expect.objectContaining({ provenance: expect.objectContaining({ lifecycleAction: "adopt-project-id" }) }),
    ]);
  });
});

describe.each(["default", "separate"] as const)("read-source keeper retirement in %s", layout => {
  it.each(["archive", "abandon", "cohort archive"] as const)("releases the fetched live tip after its %s without merging upstream state", async end => {
    const h = await sourceFixture(layout, false);
    const reference = end === "cohort archive" ? success(await h.a.store.write({ action: "put", expected: null,
      reference: RecordReferenceSchema.parse({ kind: "cohort/document", owner: { type: "cohort", name: "ending" } }),
      content: "# Cohort: `ending`\n\n**Purpose:** Finish the group.\n", provenance })).reference : h.primary;
    const owner = reference.owner;
    if ((owner.type !== "work-item" && owner.type !== "cohort") || !owner.uid) throw new Error("Expected a minted owner");
    const live = `refs/arc/${owner.type === "cohort" ? "cohort" : "work"}/${owner.uid}`;
    const tracking = live.replace("refs/arc/", "refs/arc-remotes/upstream/");
    const keeper = live.replace("refs/arc/", "refs/arc/tmp/seen/upstream/");
    success(await h.a.store.push()); success(await h.b.store.pull());
    const local = success(await h.b.store.version());
    expect((await h.b.git(["for-each-ref", "--format=%(refname)", tracking])).stdout.trim()).toBe(tracking);
    const current = success(await h.a.store.read({ reference }));
    if (end === "abandon") {
      if (owner.type !== "work-item") throw new Error("Expected work item");
      success(await h.a.store.batch({ writes: [
        { action: "remove", reference, expected: current.version },
        { action: "put", reference: RecordReferenceSchema.parse({ owner, kind: "lineage/transition" }), expected: null,
          content: writeLineageRecord({ schemaVersion: 2, origin: { name: owner.name, uid: owner.uid }, kind: "abandon", successors: [], incoming: [] }) },
      ], provenance: { verb: "abandon", lifecycleAction: "abandon" } }));
    } else success(await h.a.store.write({ action: "put", reference, expected: current.version, content: current.content,
      placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") }, provenance: { verb: "archive", lifecycleAction: "archive" } }));
    success(await h.a.store.push());
    const result = success(await h.b.store.pull());
    expect(result.pulls.every(({ status }) => status !== "failed")).toBe(true);
    expect((await h.b.git(["for-each-ref", "--format=%(refname)", tracking, keeper])).stdout).toBe("");
    expect(success(await h.b.store.version())).toBe(local);
    expect((await h.b.git(["for-each-ref", "--format=%(refname)", "refs/arc/history/"])).stdout).toBe("");
    if (end === "abandon") expect(JSON.parse(success(await h.source.read({ reference:
      RecordReferenceSchema.parse({ owner, kind: "lineage/transition" }) })).content)).toMatchObject({ kind: "abandon" });
    else expect(success(await h.source.read({ reference })).placement).toMatchObject({ kind: "completed", quarter: "2026-q4" });
  });

  it("recovers an ended read-source keeper lock and preserves unrelated deletion failures", async () => {
    for (const fault of ["lock", "unrelated"] as const) {
      const h = await sourceFixture(layout, false);
      success(await h.a.store.push()); success(await h.b.store.pull());
      const owner = h.primary.owner;
      if (owner.type !== "work-item" || !owner.uid) throw new Error("Expected a minted work item");
      const keeper = `refs/arc/tmp/seen/upstream/work/${owner.uid}`;
      const current = success(await h.a.store.read({ reference: h.primary }));
      success(await h.a.store.write({ action: "put", reference: h.primary, expected: current.version, content: current.content,
        placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") }, provenance: { verb: "archive", lifecycleAction: "archive" } }));
      success(await h.a.store.push());
      const before = success(await h.b.store.version()), broken = await keeperDeleteFault(h.b, keeper, fault);
      if (fault === "unrelated") await expect(broken.store.pull()).rejects.toBe(broken.unrelated);
      else expect(await broken.store.pull()).toMatchObject({ status: "refused", refusal: {
        code: "lock-held", lock: broken.lock, class: "recoverable", remedy: { text: expect.stringMatching(/retry/iu) },
      } });
      expect(success(await h.b.store.version())).toBe(before);
      expect((await h.b.git(["for-each-ref", "--format=%(refname)", keeper])).stdout.trim()).toBe(keeper);
      await broken.release();
      expect(success(await h.b.store.pull()).pulls.every(({ status }) => status !== "failed")).toBe(true);
      expect((await h.b.git(["for-each-ref", "--format=%(refname)", keeper])).stdout).toBe("");
      expect(success(await h.source.read({ reference: h.primary })).placement).toMatchObject({ kind: "completed", quarter: "2026-q4" });
      expect(success(await h.b.store.version())).toBe(before);
    }
  });

  it("retains a merely missing upstream tip until it returns without an end record", async () => {
    const h = await sourceFixture(layout, false);
    success(await h.a.store.push()); success(await h.b.store.pull());
    const owner = h.primary.owner;
    if (owner.type !== "work-item" || !owner.uid) throw new Error("Expected a minted work item");
    const live = `refs/arc/work/${owner.uid}`, keeper = `refs/arc/tmp/seen/upstream/work/${owner.uid}`;
    const tip = (await h.remote("git", ["rev-parse", live])).stdout.trim();
    const local = success(await h.b.store.version());
    await h.remote("git", ["update-ref", "-d", live]);
    success(await h.b.store.pull());
    expect((await h.b.git(["for-each-ref", "--format=%(objectname)", keeper])).stdout.trim()).toBe(tip);
    expect(success(await h.b.store.version())).toBe(local);
    await h.remote("git", ["update-ref", live, tip]);
    success(await h.b.store.pull());
    expect((await h.b.git(["for-each-ref", "--format=%(refname)", keeper])).stdout).toBe("");
    expect(success(await h.source.read({ reference: h.reference })).content).toBe("Upstream notes.\n");
    expect(success(await h.b.store.version())).toBe(local);
  });
});

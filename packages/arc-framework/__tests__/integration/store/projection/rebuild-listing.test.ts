/** a rebuild answers its reads from one listing, and leaves to the store what that listing cannot establish */
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";
import { createAdoptionFixture } from "../../../helpers/store/projection/adoption-fixture.js";
import { createEngineFixture, overrideEngineStore } from "../../../helpers/store/projection/engine-fixture.js";
import { createRefusingStore } from "../../../helpers/store/projection/refusing-store.js";
import { capturedEntries } from "../../../helpers/store/ref-fixture-plant.js";
import { plantRef } from "../../../helpers/store/ref-plant.js";
import { seed, success } from "../../../helpers/store/suite-tools.js";
import { makeMetaFixture } from "../../../helpers/meta-fixture.js";
import { removeGitBackedDirs } from "../../../helpers/temp-repo.js";
import { RecordReferenceSchema, StoreRefusalSchema } from "../../../../src/lib/store/index.js";
import { writeWorktreeMarker } from "../../../../src/lib/git/worktree-marker.js";
import { recordReferences } from "../../../../src/lib/store/identity.js";
import { createProjectionEnginePorts } from "../../../../src/lib/store/projection/engine-ports.js";
import { endProjection, startProjection } from "../../../../src/lib/store/projection/engine.js";
import { createProjectionFanOutDependencies } from "../../../../src/lib/store/projection/fan-out-binding.js";
import { readProjectionIndex } from "../../../../src/lib/store/projection/index-file.js";
import { beginProjectionCommand, projectionProcessState } from "../../../../src/lib/store/projection/process-state.js";
import { PROJECTION_REPLAY_LIMIT } from "../../../../src/lib/store/projection/refresh.js";
import { withFanOut } from "../../../../src/lib/store/projection/with-fan-out.js";

const directories: string[] = [];
beforeEach(() => { beginProjectionCommand(); });
afterEach(async () => { beginProjectionCommand(); await removeGitBackedDirs(directories.splice(0)); });

const provenance = { verb: "save", lifecycleAction: "save" } as const;
const inboxPath = ".arc/backlog/INBOX.PROJECT.md", registryRef = "refs/arc/project/registry";
const project = (kind: "project-registry/identity" | "project-inbox/inbox") => RecordReferenceSchema.parse({ kind, owner: { type: "project", name: "project" } });
const identity = JSON.stringify({ projectId: "123e4567-e89b-42d3-a456-426614174000" });

async function adopted() {
  const h = await createAdoptionFixture();
  directories.push(h.f.root);
  const run = async (rebuildProjection?: true) => {
    const command = { checkout: h.f.root, store: h.f.store, ...(rebuildProjection ? { rebuildProjection } : {}) };
    await startProjection(command);
    const marks = projectionProcessState().diagnostics.map(({ path, mark }) => ({ path, ...mark }));
    await endProjection(command);
    return marks;
  };
  const entry = async (path: string) => {
    const disk = await readProjectionIndex(h.projected.location, true, { groups: "all" });
    const found = disk.kind === "index" ? disk.index.entries[path] : undefined;
    return found?.kind === "record" ? found : undefined;
  };
  return { ...h, run, entry, file: (path: string) => readFile(join(h.f.root, path), "utf8") };
}

async function plantIdentity(h: Awaited<ReturnType<typeof adopted>>, content: string) {
  const parent = (await h.f.ports.exec("git", ["rev-parse", registryRef])).stdout.trim();
  await plantRef(h.f.root, registryRef, (await capturedEntries(h.f, registryRef)).map(entry => entry.path === "identity.json"
    ? { path: entry.path, content } : entry), { parents: [parent] });
}

it.each(["new", "indexed"] as const)("lays no %s project inbox while the project's identity cannot be read, then lays it after the repair", async prior => {
  const h = await adopted();
  success(await h.f.store.write({ action: "put", reference: project("project-registry/identity"), expected: null, content: identity, provenance }));
  const first = "# Inbox\n\nFirst.\n", second = "# Inbox\n\nSecond.\n";
  if (prior === "indexed") {
    success(await h.f.store.write({ action: "put", reference: project("project-inbox/inbox"), expected: null, content: first, provenance }));
    await h.run();
    expect(await h.file(inboxPath)).toContain("First.");
  }
  const current = await h.f.store.read({ reference: project("project-inbox/inbox") });
  success(await h.f.store.write({ action: "put", reference: project("project-inbox/inbox"),
    expected: current.status === "ok" ? current.result.version : null, content: second, provenance }));
  await plantIdentity(h, "{}");
  const marks = await h.run(true);
  if (prior === "new") await expect(h.file(inboxPath)).rejects.toMatchObject({ code: "ENOENT" });
  else {
    expect(await h.file(inboxPath)).toContain("First.");
    expect(await h.entry(inboxPath)).toMatchObject({ pending: true, refused: { reason: expect.stringContaining("project identity") as unknown } });
  }
  expect(marks).toContainEqual(expect.objectContaining({ path: inboxPath, reason: expect.stringContaining("project identity") as unknown }));
  await plantIdentity(h, identity);
  const repaired = await h.run(true);
  expect(repaired).toEqual([]);
  expect(await h.file(inboxPath)).toContain("Second.");
  expect(await h.entry(inboxPath)).toMatchObject({ pending: false, refused: null, reference: { owner: { uid: "123e4567-e89b-42d3-a456-426614174000" } } });
});

it("keeps a file the command has just saved when the rebuild cannot read the store's version, then finishes at a retry", async () => {
  const h = await createEngineFixture(directories), added = ".arc/user/andrew/scratch/added.md";
  await startProjection({ checkout: h.checkout, store: h.store });
  await endProjection({ checkout: h.checkout, store: h.store });
  await mkdir(dirname(join(h.checkout, added)), { recursive: true });
  await writeFile(join(h.checkout, added), "Added by hand.\n");
  const refusal = StoreRefusalSchema.parse({ code: "state-unresolvable", class: "recoverable", historyRefs: [],
    condition: "The store's version cannot be read here.", remedy: { text: "Retry once the other Git command ends." } });
  let saved = false;
  const store = overrideEngineStore(h.store, {
    write: async input => { const result = await h.store.write(input); saved = true; return result; },
    batch: async input => { const result = await h.store.batch(input); saved = true; return result; },
    version: () => saved ? Promise.resolve({ status: "refused" as const, refusal }) : h.store.version(),
  });
  const command = { checkout: h.checkout, store, mode: "save" as const, rebuildProjection: true };
  await startProjection(command);
  const marks = projectionProcessState().diagnostics;
  const text = await readFile(join(h.checkout, added), "utf8").catch(() => "removed");
  await endProjection(command);
  expect(saved).toBe(true);
  expect(text).toContain("Added by hand.");
  expect(marks).toContainEqual(expect.objectContaining({ mark: { reason: refusal.condition, remedy: refusal.remedy } }));
  const retry = { checkout: h.checkout, store: h.store, rebuildProjection: true };
  await startProjection(retry);
  await endProjection(retry);
  expect(await readFile(join(h.checkout, added), "utf8")).toContain("Added by hand.");
  expect((await h.disk()).state).toBe(success(await h.store.version()));
});

it("reads no more records one at a time when the rebuild after a write lays more work items", async () => {
  const pointReads = async (others: number) => {
    const h = await adopted();
    for (let i = 0; i < others; i++) await seed(h.f, RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name: `other-${i}` } }),
      makeMetaFixture(`other-${i}`, { state: "Planning", currentWorkflow: "draft-design", workClass: "Light", priority: "P1", owner: "andrew" }),
      { kind: "backlog", commitment: "planned" });
    const notes = await seed(h.f, recordReferences["work-item/notes"](h.primary.reference.owner), "First.\n");
    await h.run();
    let far = false;
    const counted = createRefusingStore(overrideEngineStore(h.f.store, { changes: input => far && input.limit === PROJECTION_REPLAY_LIMIT
      ? Promise.resolve({ status: "refused" as const, refusal: StoreRefusalSchema.parse({ code: "window-too-long", class: "recoverable", commits: 501, limit: 500,
        condition: "The compared state is 501 commits behind.", remedy: { text: "Lay current state instead." } }) }) : h.f.store.changes(input) }));
    const store = withFanOut(counted.store, createProjectionFanOutDependencies(h.f.root));
    const command = { checkout: h.f.root, store, location: h.projected.location, ports: () => createProjectionEnginePorts(h.f.root) };
    expect(await startProjection(command)).toMatchObject({ kind: "ready" });
    const before = { read: counted.calls("read"), list: counted.calls("list") };
    far = true;
    success(await store.write({ action: "put", reference: notes.reference, expected: notes.version, content: "Second.\n", provenance }));
    const reads = counted.calls("read") - before.read;
    expect(counted.calls("list")).toBeGreaterThan(before.list);
    expect(await h.file(`${h.folder}/notes-alpha.md`)).toContain("Second.");
    await endProjection(command);
    return reads;
  };
  expect(await pointReads(6)).toBe(await pointReads(1));
});

it("names updating ARC on a file whose stored conflict is in a newer format", async () => {
  const h = await adopted(), path = `${h.folder}/notes-alpha.md`;
  const notes = await seed(h.f, recordReferences["work-item/notes"](h.primary.reference.owner), "intro\nbase\nclosing\n");
  await h.run();
  for (const side of ["left", "right"]) success(await h.f.store.write({ action: "put", reference: notes.reference, expected: notes.version,
    content: `intro\n${side} side\nclosing\n`, provenance }));
  const conflict = success(await h.f.store.read({ reference: notes.reference })).conflicts[0];
  if (conflict === undefined) throw new Error("Expected a stored conflict");
  await h.f.plant(conflict, "unknown-format-version");
  await h.run(true);
  const entry = await h.entry(path);
  expect(entry).toMatchObject({ pending: true, refused: { remedy: { text: expect.stringMatching(/^If a newer ARC build wrote .+, update this checkout's ARC CLI and retry\./u) as unknown } } });
});

it("keeps an old marker's exits on each protected file, from one listing, when another unit's spec is in a newer format", async () => {
  const h = await createAdoptionFixture({ placement: { kind: "active" } });
  directories.push(h.f.root);
  const parent = await mkdtemp(join(tmpdir(), "arc-old-marker-")), holder = join(parent, "holder");
  directories.push(parent);
  await h.f.ports.exec("git", ["commit", "--allow-empty", "-m", "initial"]);
  await h.f.ports.exec("git", ["worktree", "add", "-b", "feat/alpha", holder]);
  await writeWorktreeMarker(holder, { spawnedByArc: true, spawningIdentity: "andrew", createdAt: new Date(0).toISOString(), createdFor: { kind: "work-unit", name: "alpha" } });
  await seed(h.f, recordReferences["work-item/task-list"](h.primary.reference.owner), "# Tasks\n\n- [ ] Finish\n");
  const other = await seed(h.f, RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name: "other" } }),
    makeMetaFixture("other", { state: "Planning", currentWorkflow: "draft-design", workClass: "Light", priority: "P1", owner: "andrew" }), { kind: "backlog", commitment: "planned" });
  const spec = await seed(h.f, recordReferences["work-item/spec"](other.reference.owner), "# Spec\n");
  await h.f.plant(spec.reference, "unknown-format-version");
  let listings = 0;
  const store = overrideEngineStore(h.f.store, { list: input => { if (input.kind === "work-item/meta") listings++; return h.f.store.list(input); } });
  const command = { checkout: h.f.root, store, rebuildProjection: true };
  await startProjection(command);
  await endProjection(command);
  for (const name of ["meta-alpha.md", "tasks-alpha.md"]) expect(await readFile(join(h.f.root, h.folder, name), "utf8")).toContain("arc locus release");
  expect(listings).toBe(1);
});

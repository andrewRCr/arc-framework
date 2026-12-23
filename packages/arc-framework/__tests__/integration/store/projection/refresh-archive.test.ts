/** Owner placement changes refresh live and cold archived paths through guarded re-lays. */
import { chmod, mkdir, readdir, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, posix } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { createAdoptionFixture, createErrandAdoptionFixture } from "../../../helpers/store/projection/adoption-fixture.js";
import { seedProjection } from "../../../helpers/store/projection/seeded-projection.js";
import { removeGitBackedDirs } from "../../../helpers/temp-repo.js";
import { seed, success, update, fixtureRenameProvenance } from "../../../helpers/store/suite-tools.js";
import { OwnerIdentitySchema, RecordReferenceSchema, recordReferences } from "../../../../src/lib/store/identity.js";
import { ArchiveQuarterSchema } from "../../../../src/lib/kernel/index.js";
import { startProjection, endProjection } from "../../../../src/lib/store/projection/engine.js";
import { commitProjectionIndex, readProjectionIndex } from "../../../../src/lib/store/projection/index-file.js";
import { withProjectionLock } from "../../../../src/lib/store/projection/lock.js";
import { projectionProcessState } from "../../../../src/lib/store/projection/process-state.js";
import { pruneRemovedProjectionFolders, sweepEmptyProjectionFoldersOnce } from "../../../../src/lib/store/projection/removal-empty-folders.js";
import { parseStampedFile, renderStampedFile } from "../../../../src/lib/store/projection/stamp.js";

import { projectionEditResult } from "../../../../src/lib/store/projection/edit.js";
import { withProjectionEntry } from "../../../../src/lib/store/projection/index-memory.js";

const cleanup = vi.hoisted(() => ({ busy: "" }));
vi.mock("node:fs/promises", async original => {
  const actual = await original<typeof import("node:fs/promises")>();
  const rmdir: typeof actual.rmdir = async (...args) => {
    if (args[0] === cleanup.busy) throw Object.assign(new Error("Directory is busy"), { code: "EBUSY" });
    await actual.rmdir(...args);
  };
  return { ...actual, rmdir };
});

const directories: string[] = [];
afterEach(async () => {
  cleanup.busy = "";
  await removeGitBackedDirs(directories.splice(0));
});

it("moves every owner file out of active when its primary archives", async () => {
  const h = await createAdoptionFixture({ placement: { kind: "active" }, ownLayout: "nested" });
  directories.push(h.f.root);
  const notes = await seed(h.f, recordReferences["work-item/notes"](h.primary.reference.owner), "An archived note.\n");
  await rm(join(h.projected.location.stateDir, "index"));
  await startProjection({ checkout: h.f.root, store: h.f.store });
  await endProjection({ checkout: h.f.root, store: h.f.store });
  const anchor = success(await h.f.store.version());
  success(await h.f.store.write({ ...update(h.f, h.primary, h.primary.content.replace("`Active`", "`Shipped`").replace("`process-task-loop`", "[none]")),
    placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") },
    provenance: { verb: "fixture", lifecycleAction: "archive" } }));
  const current = success(await h.f.store.read({ reference: h.primary.reference }));
  expect(success(await h.f.store.read({ reference: current.reference, asOf: anchor }))).toMatchObject({ placement: { kind: "active" } });
  expect(await startProjection({ checkout: h.f.root, store: h.f.store })).toMatchObject({ kind: "ready" });
  await expect(readFile(join(h.f.root, ".arc/active/current/meta-alpha.md"))).rejects.toMatchObject({ code: "ENOENT" });
  await expect(readFile(join(h.f.root, ".arc/active/current/notes-alpha.md"))).rejects.toMatchObject({ code: "ENOENT" });
  await endProjection({ checkout: h.f.root, store: h.f.store });
  await expect(stat(join(h.f.root, h.folder))).rejects.toMatchObject({ code: "ENOENT" });
  expect(parseStampedFile(await readFile(join(h.f.root, ".arc/completed/2026-q4/01_alpha/notes-alpha.md"), "utf8")).content).toBe(notes.content);
});

it.each([false, true])("retires an Errand folder only when it is empty (untracked file=%s)", async keepFile => {
  const h = await createErrandAdoptionFixture({ own: false });
  directories.push(h.f.root);
  const command = { checkout: h.f.root, store: h.f.store };
  const folder = join(h.f.root, h.folder);
  const privateFile = join(folder, "local.txt");
  await startProjection(command);
  await endProjection(command);
  if (keepFile) await writeFile(privateFile, "An untracked local file.\n");

  success(await h.f.store.write({ ...update(h.f, h.primary, h.primary.content),
    placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") },
    provenance: { verb: "errand-close", lifecycleAction: "close" } }));
  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  await endProjection(command);

  await expect(readFile(join(folder, "errand-alpha.md"))).rejects.toMatchObject({ code: "ENOENT" });
  if (keepFile) await expect(readFile(privateFile, "utf8")).resolves.toBe("An untracked local file.\n");
  else await expect(stat(folder)).rejects.toMatchObject({ code: "ENOENT" });
  expect((await stat(join(h.f.root, ".arc/active/in-flight/errands"))).isDirectory()).toBe(true);
});

it.each([
  "without sweep", "with sweep", "with case variant", "after replacing before prune", "after replacing before sweep",
] as const)("restores a late refused Errand save (%s)", async scenario => {
  const h = await createErrandAdoptionFixture({ own: false });
  directories.push(h.f.root);
  const command = { checkout: h.f.root, store: h.f.store };
  const path = `${h.folder}/errand-alpha.md`;
  await startProjection(command);
  await endProjection(command);
  success(await h.f.store.write({ ...update(h.f, h.primary, h.primary.content),
    placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") },
    provenance: { verb: "errand-close", lifecycleAction: "close" } }));
  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  const disk = await readProjectionIndex(h.projected.location, true, { groups: "all" });
  if (disk.kind !== "index") throw new Error("Missing projection index");
  const entry = disk.index.entries[path];
  const copy = entry?.kind === "record" ? entry.copies[0] : undefined;
  if (copy === undefined) throw new Error("Missing retirement copy");
  const folder = join(h.f.root, h.folder);
  const upperFolder = `${posix.dirname(h.folder)}/ALPHA`;
  const uppercase = join(h.f.root, upperFolder);
  if (scenario === "with case variant") {
    const temporary = join(dirname(folder), "rename-alpha");
    await rename(folder, temporary);
    await rename(temporary, uppercase);
  } else if (scenario.startsWith("after replacing")) {
    await rename(folder, join(h.f.root, "former-alpha"));
    await mkdir(folder);
  }
  if (scenario !== "without sweep") {
    const root = projectionProcessState().roots.get(h.f.root);
    if (root === undefined) throw new Error("Missing projection root");
    await withProjectionLock(h.projected.location, async session => {
      root.checkpoint = session.step;
      try {
        if (scenario === "with case variant") {
          await pruneRemovedProjectionFolders(root, disk.index, [`${upperFolder}/settled.md`]);
          await expect(stat(uppercase)).rejects.toMatchObject({ code: "ENOENT" });
        } else if (scenario === "after replacing before prune") {
          await pruneRemovedProjectionFolders(root, disk.index, [`${h.folder}/settled.md`]);
        } else {
          await rm(join(h.projected.location.stateDir, "empty-lifecycle-folders-v1"));
          await sweepEmptyProjectionFoldersOnce(root, disk.index, []);
          await expect(stat(join(h.projected.location.stateDir, "empty-lifecycle-folders-v1"))).resolves.toBeDefined();
        }
      } finally {
        root.checkpoint = null;
      }
    });
    await expect(stat(folder)).rejects.toMatchObject({ code: "ENOENT" });
  }
  const late = "A late edit without its projection stamp.\n";
  await writeFile(join(h.f.root, copy.name), late);

  await endProjection(command);

  await expect(readFile(join(h.f.root, path), "utf8")).resolves.toBe(late);
  expect(success(await h.f.store.read({ reference: h.description.reference })).content).toBe(h.description.content);
});

it("sweeps existing empty lifecycle folders once on the next refresh", async () => {
  const h = await createAdoptionFixture();
  directories.push(h.f.root);
  const command = { checkout: h.f.root, store: h.f.store };
  const group = join(h.f.root, ".arc/active/in-flight/errands");
  const stale = join(group, "stale"), retained = join(group, "retained"), later = join(group, "later");
  await mkdir(join(stale, "nested"), { recursive: true });
  await mkdir(retained, { recursive: true });
  await writeFile(join(retained, "local.txt"), "Keep these bytes.\n");

  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  await endProjection(command);
  await expect(stat(stale)).rejects.toMatchObject({ code: "ENOENT" });
  await expect(readFile(join(retained, "local.txt"), "utf8")).resolves.toBe("Keep these bytes.\n");

  await mkdir(later);
  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  await endProjection(command);
  expect((await stat(later)).isDirectory()).toBe(true);
});

it("keeps an empty placement root across casing in both cleanup paths", async () => {
  const h = await createAdoptionFixture();
  directories.push(h.f.root);
  const group = ".arc/active/in-flight/errands", upper = ".arc/active/in-flight/ERRANDS";
  const canonical = join(h.f.root, group), alias = join(h.f.root, upper), stateDir = h.projected.location.stateDir;
  await mkdir(canonical, { recursive: true });
  await rename(canonical, join(h.f.root, "old-errands"));
  await rename(join(h.f.root, "old-errands"), alias);
  const aliases = await stat(canonical).then(() => true, (error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return false;
  });
  if (!aliases) await mkdir(canonical);
  const command = { checkout: h.f.root, store: h.f.store };
  await writeFile(join(stateDir, "empty-lifecycle-folders-v1"), "");
  try {
    expect(await startProjection(command)).toMatchObject({ kind: "ready" });
    const root = projectionProcessState().roots.get(h.f.root);
    const disk = await readProjectionIndex(h.projected.location, true, { groups: "all" });
    if (root === undefined || disk.kind !== "index") throw new Error("Missing projection state");
    await withProjectionLock(h.projected.location, async session => {
      root.checkpoint = session.step;
      try {
        await pruneRemovedProjectionFolders(root, disk.index, [`${upper}/settled.md`]);
        await expect(stat(canonical)).resolves.toBeDefined();
        if (!aliases) {
          await expect(stat(alias)).rejects.toMatchObject({ code: "ENOENT" });
          await mkdir(alias);
        }
        await rm(join(stateDir, "empty-lifecycle-folders-v1"));
        await sweepEmptyProjectionFoldersOnce(root, disk.index, []);
      } finally {
        root.checkpoint = null;
      }
    });
    await expect(stat(canonical)).resolves.toBeDefined();
    if (!aliases) await expect(stat(alias)).rejects.toMatchObject({ code: "ENOENT" });
  } finally {
    await endProjection(command);
  }
});

it("finds a renamed owner's old files in a settled completed quarter", async () => {
  const h = await createAdoptionFixture({ placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2025-q1") } });
  directories.push(h.f.root);
  const notes = await seed(h.f, recordReferences["work-item/notes"](h.primary.reference.owner), "An older note.\n");
  await rm(join(h.projected.location.stateDir, "index"));
  await startProjection({ checkout: h.f.root, store: h.f.store });
  await endProjection({ checkout: h.f.root, store: h.f.store });
  const renamed = RecordReferenceSchema.parse({ ...h.primary.reference, owner: { ...h.primary.reference.owner, name: "beta" } });
  success(await h.f.store.write({ ...update(h.f, h.primary, h.primary.content.replaceAll("alpha", "beta")), reference: renamed,
    provenance: fixtureRenameProvenance }));
  expect(await startProjection({ checkout: h.f.root, store: h.f.store })).toMatchObject({ kind: "ready" });
  await expect(readFile(join(h.f.root, ".arc/completed/2025-q1/01_alpha/meta-alpha.md"))).rejects.toMatchObject({ code: "ENOENT" });
  await expect(readFile(join(h.f.root, ".arc/completed/2025-q1/01_alpha/notes-alpha.md"))).rejects.toMatchObject({ code: "ENOENT" });
  expect(parseStampedFile(await readFile(join(h.f.root, ".arc/completed/2025-q1/01_beta/notes-beta.md"), "utf8")).content).toBe(notes.content);
});

it.each(["retirement", "sweep"] as const)("stops %s cleanup when lease confirmation fails between removals", async route => {
  const h = await createAdoptionFixture();
  directories.push(h.f.root);
  const command = { checkout: h.f.root, store: h.f.store };
  await startProjection(command);
  const { stateDir } = h.projected.location;
  const stamp = join(stateDir, "empty-lifecycle-folders-v1");
  const paths = [".arc/backlog/planned/cleanup-a", ".arc/backlog/planned/cleanup-b"];
  const missing = (path: string) => stat(join(h.f.root, path)).then(() => false, (error: NodeJS.ErrnoException) => {
    if (error.code !== "ENOENT") throw error;
    return true;
  });
  try {
    await Promise.all(paths.map(path => mkdir(join(h.f.root, path), { recursive: true })));
    await rm(stamp);
    const root = projectionProcessState().roots.get(h.f.root);
    const disk = await readProjectionIndex(h.projected.location, true);
    if (root === undefined || disk.kind !== "index") throw new Error("Missing projection state");
    const lost = new Error("lease confirmation lost");
    await withProjectionLock(h.projected.location, async session => {
      root.checkpoint = async () => {
        if ((await Promise.all(paths.map(missing))).some(Boolean)) throw lost;
        await session.step();
      };
      try {
        const run = route === "retirement" ? pruneRemovedProjectionFolders(root, disk.index, paths.map(path => `${path}/gone.md`))
          : sweepEmptyProjectionFoldersOnce(root, disk.index, []);
        await expect(run).rejects.toBe(lost);
        expect((await Promise.all(paths.map(missing))).filter(Boolean)).toHaveLength(1);
        await expect(stat(stamp)).rejects.toMatchObject({ code: "ENOENT" });
      } finally {
        root.checkpoint = null;
      }
    });
  } finally {
    await endProjection(command);
  }
});

it("retries the one-time sweep after an empty folder was busy", async () => {
  const h = await createAdoptionFixture();
  directories.push(h.f.root);
  const command = { checkout: h.f.root, store: h.f.store };
  const busy = join(h.f.root, ".arc/backlog/planned/busy");
  const normal = join(h.f.root, ".arc/backlog/planned/normal");
  const stamp = join(h.projected.location.stateDir, "empty-lifecycle-folders-v1");
  await mkdir(busy, { recursive: true });
  await mkdir(normal);
  cleanup.busy = busy;
  await startProjection(command);
  await endProjection(command);
  await expect(stat(busy)).resolves.toBeDefined();
  await expect(stat(normal)).rejects.toMatchObject({ code: "ENOENT" });
  await expect(stat(stamp)).rejects.toMatchObject({ code: "ENOENT" });
  cleanup.busy = "";
  await startProjection(command);
  await endProjection(command);
  await expect(stat(busy)).rejects.toMatchObject({ code: "ENOENT" });
  await expect(stat(stamp)).resolves.toBeDefined();
});

it("lays closed Errands in close order below the same quarter's archived units", async () => {
  const quarter = ArchiveQuarterSchema.parse("2026-q4");
  const h = await createAdoptionFixture({ placement: { kind: "completed", quarter } });
  directories.push(h.f.root);
  const example = await createErrandAdoptionFixture({ completed: true });
  directories.push(example.f.root);
  const unit = Object.keys(h.projected.index.entries)[0]!;
  const indexed = [{ reference: h.primary.reference, path: unit }];
  for (const [slug, claim, updatedAt] of [
    ["z-first", "b", "2026-12-17T10:15:00.000Z"],
    ["a-second", "c", "2026-12-17T11:15:00.000Z"],
  ] as const) {
    const primary = await seed(h.f, recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: slug })),
      JSON.stringify({ ...JSON.parse(example.primary.content), slug, branch: `chore/${slug}`, claimId: claim.repeat(32), updatedAt }),
      { kind: "completed", quarter });
    const description = await seed(h.f, recordReferences["work-item/description"](primary.reference.owner), `## Description\n\n${slug}\n`);
    indexed.push({ reference: description.reference, path: `.arc/completed/2026-q4/errand-${slug}.md` });
  }
  const archive = join(h.f.root, ".arc/completed/2026-q4");
  await rm(join(h.f.root, unit));
  await seedProjection({ store: h.f.store, checkout: h.f.root, files: indexed });
  const before = await readFile(join(h.f.root, unit), "utf8");
  const version = success(await h.f.store.version());
  const command = { checkout: h.f.root, store: h.f.store };
  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  await endProjection(command);

  expect((await readdir(archive)).sort()).toEqual(["01_alpha", "errands"]);
  expect((await readdir(join(archive, "errands"))).sort()).toEqual([
    "2026-12-17T101500000Z_errand-z-first.md", "2026-12-17T111500000Z_errand-a-second.md",
  ]);
  await expect(readFile(join(h.f.root, unit), "utf8")).resolves.toBe(before);
  expect(success(await h.f.store.version())).toBe(version);
});

it("saves an opened correction at the flat path before moving the description, then refuses unbound old-path bytes", async () => {
  const h = await createErrandAdoptionFixture({ completed: true, legacyCompleted: true });
  directories.push(h.f.root);
  const entry = h.projected.index.entries[h.path];
  if (entry?.kind !== "record") throw new Error("Missing legacy path basis");
  await commitProjectionIndex({ checkout: h.f.root, location: h.projected.location,
    index: withProjectionEntry(h.projected.index, h.path, { ...entry, opened: true }) });
  const old = join(h.f.root, h.path), current = join(h.f.root, h.canonicalPath);
  const saved = "## Description\n\nKeep the correction from the old path.\n";
  await chmod(old, 0o644);
  await writeFile(old, renderStampedFile({ content: saved, stamp: entry.base.blob }));
  const command = { checkout: h.f.root, store: h.f.store };
  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  await endProjection(command);

  expect(parseStampedFile(await readFile(current, "utf8")).content).toBe(saved);
  expect(success(await h.f.store.read({ reference: h.description.reference })).content).toBe(saved);
  expect(success(await h.f.store.read({ reference: h.primary.reference })).content).toBe(h.primary.content);
  await expect(stat(old)).rejects.toMatchObject({ code: "ENOENT" });
  expect(await readProjectionIndex(h.projected.location, true, { groups: "all" })).toMatchObject({
    kind: "index", index: { entries: { [h.canonicalPath]: { opened: true } } },
  });

  await expect(readFile(join(h.projected.location.stateDir, "completed-errands-by-close-v1"), "utf8")).resolves
    .toContain(".arc/completed/2026-q4");
  const header = JSON.parse(await readFile(join(h.projected.location.stateDir, "index"), "utf8"));
  expect(header).not.toHaveProperty("completedErrandsGrouped");

  const stray = "## Description\n\nKeep these unbound bytes local.\n";
  await writeFile(old, stray);
  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  try {
    expect(await projectionEditResult(h.f.store, h.f.root, old)).toMatchObject({ status: "refused", refusal: {
      condition: expect.stringContaining("former flat location"),
      remedy: { text: expect.stringContaining("quarter's errands folder") },
    } });
  } finally {
    await endProjection(command);
  }
  await expect(readFile(old, "utf8")).resolves.toBe(stray);
  expect(success(await h.f.store.read({ reference: h.description.reference })).content).toBe(saved);
});

it("rechecks the migration after an older index replaces an acknowledged archive partition", async () => {
  const h = await createErrandAdoptionFixture({ completed: true, legacyCompleted: true });
  directories.push(h.f.root);
  const old = join(h.f.root, h.path), current = join(h.f.root, h.canonicalPath);
  const command = { checkout: h.f.root, store: h.f.store };
  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  await endProjection(command);
  await expect(stat(current)).resolves.toBeDefined();
  await expect(stat(old)).rejects.toMatchObject({ code: "ENOENT" });

  await rm(current);
  await seedProjection({ store: h.f.store, checkout: h.f.root, files: [{ reference: h.description.reference, path: h.path }] });
  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  await endProjection(command);
  await expect(stat(old)).rejects.toMatchObject({ code: "ENOENT" });
  expect(parseStampedFile(await readFile(current, "utf8")).content).toBe(h.description.content);
});

it.each([
  { layout: "flat", legacyCompleted: true, listings: 1 },
  { layout: "grouped", legacyCompleted: false, listings: 0 },
])("lists the archive for the move only while the index holds a flat description ($layout)", async ({ legacyCompleted, listings }) => {
  const h = await createErrandAdoptionFixture({ completed: true, legacyCompleted });
  directories.push(h.f.root);
  const list = vi.spyOn(h.f.store, "list");
  const command = { checkout: h.f.root, store: h.f.store };
  expect(await startProjection(command)).toMatchObject({ kind: "ready" });
  await endProjection(command);

  const archive = list.mock.calls.filter(([{ kind, filter }]) => kind === "work-item/record" && filter?.locations?.includes("completed"));
  expect(archive).toHaveLength(listings);
  await expect(stat(join(h.f.root, h.canonicalPath))).resolves.toBeDefined();
  await expect(readFile(join(h.projected.location.stateDir, "completed-errands-by-close-v1"), "utf8")).resolves
    .toContain(".arc/completed/2026-q4");
});

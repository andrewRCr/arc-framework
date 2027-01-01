/** which checkouts lay the personal files kept for a design unit, and what an existing copy goes through */
import { access, mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { boundWorkUnitSubject } from "../../../helpers/store/bound-checkout.js";
import { configureEngineCheckout, createEngineFixture } from "../../../helpers/store/projection/engine-fixture.js";
import { fixtureRenameProvenance, seed, success, update } from "../../../helpers/store/suite-tools.js";
import { removeGitBackedDirs } from "../../../helpers/temp-repo.js";
import { resolveWorktreeMarkerPath, writeWorktreeMarker } from "../../../../src/lib/git/worktree-marker.js";
import { SlugSchema } from "../../../../src/lib/kernel/index.js";
import { RecordReferenceSchema, recordReferences } from "../../../../src/lib/store/identity.js";
import { recordPut } from "../../../../src/lib/store/lifecycle-write.js";
import { createProjectionEnginePorts } from "../../../../src/lib/store/projection/engine-ports.js";
import { endProjection, startProjection } from "../../../../src/lib/store/projection/engine.js";
import { readProjectionIndex } from "../../../../src/lib/store/projection/index-file.js";
import { leavesOutKeptFile } from "../../../../src/lib/store/projection/kept-files.js";
import { locateProjection } from "../../../../src/lib/store/projection/location.js";
import { beginProjectionCommand, projectionProcessState } from "../../../../src/lib/store/projection/process-state.js";
import { parseStampedFile } from "../../../../src/lib/store/projection/stamp.js";

const directories: string[] = [];
afterEach(async () => { beginProjectionCommand(); await removeGitBackedDirs(directories.splice(0)); });

const OWN = "scratch/work-unit/work-item-one/adversarial-review/own.md";
const OTHER = "scratch/work-unit/finished-unit/adversarial-review/report.md";
const LOOSE = "scratch/work-unit-ideas.md";
const root = ".arc/user/andrew";
const transients = {
  errand: { kind: "errand", slug: "work-item-one", claimId: "a".repeat(32) },
  drain: { kind: "housekeep", slug: "drain-one", claimId: "b".repeat(32) },
  grooming: { kind: "groom", slug: "groom-one", claimId: "c".repeat(32) },
} as const;

type Claim = "unit" | keyof typeof transients;

function keptReference(key: string) {
  return RecordReferenceSchema.parse({ kind: "personal/document", owner: { type: "person", name: "andrew" }, key });
}

/** a primary, and a linked checkout under the given claim that no command has opened yet */
async function repository(claim: Claim) {
  beginProjectionCommand();
  const h = await createEngineFixture(directories, { kind: "work-item/notes", path: ".arc/active/current/notes-work-item-one.md" });
  const primary = success(await h.store.read({ reference: recordReferences["work-item/meta"](h.record.reference.owner) }));
  await rm(resolveWorktreeMarkerPath(h.checkout));
  await h.exec("git", ["commit", "--allow-empty", "-m", "initial"], { cwd: h.checkout });
  const parent = await mkdtemp(join(tmpdir(), "arc-kept-files-")); directories.push(parent);
  const linked = join(parent, "linked");
  await h.exec("git", ["worktree", "add", "-b", "linked", linked], { cwd: h.checkout });
  await configureEngineCheckout(linked);
  const written = { spawnedByArc: true, spawningIdentity: "andrew", createdAt: new Date(0).toISOString() };
  const claimUnit = (checkout: string, unit = primary): Promise<void> =>
    writeWorktreeMarker(checkout, { ...written, createdFor: boundWorkUnitSubject(unit) });
  if (claim === "unit") await claimUnit(linked);
  else await writeWorktreeMarker(linked, { ...written, createdFor: transients[claim], provisioning: "ready" });
  const keep = (key: string, content = `Kept at ${key}.\n`) => seed(h, keptReference(key), content);
  return { h, linked, primary, keep, claimUnit };
}
type Repository = Awaited<ReturnType<typeof repository>>;

async function command({ h }: Repository, checkout: string, options: { rebuildProjection?: true; mode?: "save" } = {}): Promise<void> {
  const input = { store: h.store, checkout, ...options };
  expect(await startProjection(input)).toMatchObject({ kind: "ready" });
  await endProjection(input);
}

async function scratch(checkout: string): Promise<string[]> {
  const found = await readdir(join(checkout, root, "scratch"), { recursive: true, withFileTypes: true }).catch(() => []);
  return found.filter(entry => entry.isFile()).map(entry => join(entry.parentPath, entry.name).slice(join(checkout, root).length + 1)
    .replaceAll("\\", "/")).sort();
}

async function shown(checkout: string, key: string): Promise<string> {
  return parseStampedFile(await readFile(join(checkout, root, key), "utf8")).content;
}

async function index(checkout: string) {
  const location = await locateProjection(checkout, createProjectionEnginePorts(checkout));
  const disk = await readProjectionIndex(location, true, { groups: "all" });
  if (disk.kind !== "index") throw new Error(`Unusable projection at ${checkout}`);
  return { location, entries: disk.index.entries };
}

describe("a checkout opened for the first time", () => {
  it.each([
    ["a design unit's", "unit", [LOOSE, OWN]],
    ["an Errand's", "errand", [LOOSE]],
    ["an inbox drain's", "drain", [LOOSE]],
    ["a grooming session's", "grooming", [LOOSE]],
  ] as const)("lays in %s linked checkout only what belongs there", async (_, claim, expected) => {
    const r = await repository(claim);
    for (const key of [OWN, OTHER, LOOSE]) await r.keep(key);
    const version = success(await r.h.store.version());
    for (const mode of [undefined, undefined, "save"] as const) {
      await command(r, r.linked, { mode });
      expect(await scratch(r.linked)).toEqual([...expected].sort());
      // an index entry with no file reads as a file someone deleted, which the next sync would put back
      expect(Object.keys((await index(r.linked)).entries).filter(path => path.startsWith(`${root}/scratch/`)).sort())
        .toEqual(expected.map(key => `${root}/${key}`).sort());
    }
    expect(success(await r.h.store.version())).toBe(version);
  });

  it("lays every unit's in the primary, whatever claims it", async () => {
    const r = await repository("drain");
    await r.claimUnit(r.h.checkout);
    for (const key of [OWN, OTHER]) await r.keep(key);
    await command(r, r.h.checkout, { rebuildProjection: true });
    expect(await scratch(r.h.checkout)).toEqual([OTHER, OWN]);
  });

  it("looks up what is already shown only for a file it would leave out", () => {
    const shown = vi.fn(() => true);
    const root = (primary: boolean) => ({ location: { primary }, claim: "work-item-one", claimKind: "work-unit" }) as Parameters<typeof leavesOutKeptFile>[0];
    for (const [primary, key] of [[true, OTHER], [false, OWN], [false, LOOSE]] as const) {
      expect(leavesOutKeptFile(root(primary), keptReference(key), shown)).toBe(false);
    }
    expect(shown).not.toHaveBeenCalled();
    expect(leavesOutKeptFile(root(false), keptReference(OTHER), shown)).toBe(false);
    expect(shown).toHaveBeenCalledOnce();
  });

  it("lays the same number of files however many units have finished", async () => {
    const r = await repository("errand");
    await r.keep(LOOSE);
    for (const unit of ["one", "two", "three"]) await r.keep(`scratch/work-unit/finished-${unit}/adversarial-review/report.md`);
    await command(r, r.linked);
    expect(await scratch(r.linked)).toEqual([LOOSE]);
  });
});

it("lays a unit's files when a linked checkout takes its claim", async () => {
  const r = await repository("errand");
  for (const key of [OWN, OTHER]) await r.keep(key);
  await command(r, r.linked);
  expect(await scratch(r.linked)).toEqual([]);
  await r.claimUnit(r.linked);
  await command(r, r.linked);
  expect(await scratch(r.linked)).toEqual([OWN]);
});

it("lays a renamed unit's files from under its former name", async () => {
  const r = await repository("errand");
  for (const key of [OWN, OTHER]) await r.keep(key);
  const named = SlugSchema.parse("renamed-unit");
  success(await r.h.store.write({ ...recordPut(r.primary), action: "put", content: r.primary.content.replaceAll("work-item-one", named),
    reference: { ...r.primary.reference, owner: { ...r.primary.reference.owner, name: named } }, provenance: fixtureRenameProvenance }));
  await r.claimUnit(r.linked, success(await r.h.store.read({ reference: r.primary.reference })));
  await command(r, r.linked);
  expect(await scratch(r.linked)).toEqual([OWN]);
});

it("leaves another unit's new file out of a refresh and takes in its own", async () => {
  const r = await repository("unit");
  await command(r, r.linked);
  for (const key of [OWN, OTHER]) await r.keep(key);
  await command(r, r.linked);
  expect(await scratch(r.linked)).toEqual([OWN]);
});

describe("a checkout that already shows another unit's files", () => {
  /** laid while the other unit held the checkout, so its index lists the file as one from an older build does */
  async function filled() {
    const r = await repository("unit");
    const record = await r.keep(OTHER);
    const other = await seed(r.h, recordReferences["work-item/meta"]({ type: "work-item", name: SlugSchema.parse("finished-unit"),
      uid: "00000000-0000-4000-8000-0000000000f1" } as typeof r.primary.reference.owner), r.primary.content.replaceAll("work-item-one", "finished-unit"));
    await r.claimUnit(r.linked, other);
    await command(r, r.linked);
    expect(await scratch(r.linked)).toEqual([OTHER]);
    await r.claimUnit(r.linked);
    return { ...r, record };
  }

  it.each([["an ordinary command", {}], ["a rebuild", { rebuildProjection: true }]] as const)("keeps them through %s, current and stored", async (_, options) => {
    const r = await filled();
    const version = success(await r.h.store.version());
    await command(r, r.linked, options);
    expect(await scratch(r.linked)).toEqual([OTHER]);
    expect(success(await r.h.store.version())).toBe(version);
    success(await r.h.store.write(update(r.h, r.record, "Revised elsewhere.\n")));
    await command(r, r.linked);
    expect(await shown(r.linked, OTHER)).toBe("Revised elsewhere.\n");
  });

  it.each([["an ordinary command", {}], ["a rebuild", { rebuildProjection: true }]] as const)("takes in an edit no one saved, through %s", async (_, options) => {
    const r = await filled();
    const path = join(r.linked, root, OTHER);
    await writeFile(path, (await readFile(path, "utf8")).replace("Kept at", "Edited at"));
    await command(r, r.linked, options);
    expect(await shown(r.linked, OTHER)).toBe(`Edited at ${OTHER}.\n`);
    expect(success(await r.h.store.read({ reference: r.record.reference })).content).toBe(`Edited at ${OTHER}.\n`);
  });

  it("keeps them, unmarked, when the checkout's index is lost", async () => {
    const r = await filled();
    await command(r, r.linked);
    await rm(join((await index(r.linked)).location.stateDir, "index"));
    beginProjectionCommand();
    await command(r, r.linked);
    expect(await scratch(r.linked)).toEqual([OTHER]);
    expect((await index(r.linked)).entries[`${root}/${OTHER}`]).toMatchObject({ kind: "record", reference: r.record.reference, pending: false });
    expect(projectionProcessState().diagnostics.map(each => each.path)).not.toContain(`${root}/${OTHER}`);
  });

  it("never reads a removed one as a deletion", async () => {
    const r = await filled();
    await command(r, r.linked);
    await rm(join(r.linked, root, OTHER));
    await command(r, r.linked);
    expect(success(await r.h.store.read({ reference: r.record.reference })).content).toBe(`Kept at ${OTHER}.\n`);
  });
});

it("stores a file written for another unit and keeps it where it was written", async () => {
  const r = await repository("errand");
  await command(r, r.linked);
  await mkdir(join(r.linked, root, OTHER, ".."), { recursive: true });
  await writeFile(join(r.linked, root, OTHER), "Written here.\n");
  await command(r, r.linked);
  await command(r, r.linked);
  expect(await shown(r.linked, OTHER)).toBe("Written here.\n");
  await expect(access(join(r.h.checkout, root, OTHER))).rejects.toMatchObject({ code: "ENOENT" });
  await command(r, r.h.checkout);
  expect(await shown(r.h.checkout, OTHER)).toBe("Written here.\n");
});

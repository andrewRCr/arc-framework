/** A checkout laid before other work items were grouped by kind re-lays them into their groups on its next command. */
import { access, chmod, mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createAdoptionFixture } from "../../../helpers/store/projection/adoption-fixture.js";
import { makeMetaFixture } from "../../../helpers/meta-fixture.js";
import { removeGitBackedDirs } from "../../../helpers/temp-repo.js";
import { seed, success } from "../../../helpers/store/suite-tools.js";
import { OwnerIdentitySchema, recordReferences } from "../../../../src/lib/store/identity.js";
import { startProjection, endProjection } from "../../../../src/lib/store/projection/engine.js";
import { commitProjectionIndex, readProjectionIndex } from "../../../../src/lib/store/projection/index-file.js";
import type { ProjectionIndex } from "../../../../src/lib/store/projection/index-schema.js";
import { parseStampedFile, renderStampedFile } from "../../../../src/lib/store/projection/stamp.js";
import { TransientIdentityRecordSchema, serializeTransientIdentityRecord } from "../../../../src/lib/errand/identity-record.js";

const directories: string[] = [];
afterEach(async () => { await removeGitBackedDirs(directories.splice(0)); });

const grouped = /^\.arc\/active\/in-flight\/(?:design-units|errands)\//u;
const ungrouped = (path: string): string => path.replace(grouped, ".arc/active/in-flight/");

/** Put the checkout back as a build before the grouping left it: every in-flight file one level up, no grouping acknowledged. */
async function layUngrouped(root: string, location: Parameters<typeof commitProjectionIndex>[0]["location"]): Promise<void> {
  const disk = await readProjectionIndex(location, true, { groups: "all" });
  if (disk.kind !== "index") throw new Error("Missing grouped index");
  const entries: ProjectionIndex["entries"] = {};
  for (const [path, entry] of Object.entries(disk.index.entries)) {
    if (grouped.test(path)) {
      await mkdir(dirname(join(root, ungrouped(path))), { recursive: true });
      await rename(join(root, path), join(root, ungrouped(path)));
    }
    entries[ungrouped(path)] = entry;
  }
  const projectedUnder = { ...disk.index.projectedUnder };
  delete projectedUnder.layoutInFlight;
  await commitProjectionIndex({ location, checkout: root, index: { ...disk.index, projectedUnder, entries } });
}

it.each([false, true])("moves another person's design unit and Errand into their groups with an edit held=%s", async edited => {
  const h = await createAdoptionFixture({ placement: { kind: "active" }, ownLayout: "nested" }); directories.push(h.f.root);
  h.f.identity("bob");
  const beta = OwnerIdentitySchema.parse({ type: "work-item", name: "beta" });
  const meta = await seed(h.f, recordReferences["work-item/meta"](beta),
    makeMetaFixture("beta", { owner: "bob", state: "Active", workClass: "Light", priority: "P1", currentWorkflow: "process-task-loop" }),
    { kind: "active" });
  const notes = await seed(h.f, recordReferences["work-item/notes"](beta), "Beta's notes.\n");
  const repair = OwnerIdentitySchema.parse({ type: "work-item", name: "repair" });
  await seed(h.f, recordReferences["work-item/record"](repair), serializeTransientIdentityRecord(TransientIdentityRecordSchema.parse({
    version: 3, kind: "errand", purpose: "errand", slug: "repair", claimId: "a".repeat(32), createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z", owner: "bob", intent: "Correct a bounded concern", branch: "chore/repair",
    origin: "description", originEntry: null, state: "open", savedHead: null, changeRequest: null })), { kind: "active" });
  const description = await seed(h.f, recordReferences["work-item/description"](repair), "Repair the bounded concern.\n", { kind: "active" });
  h.f.identity("andrew");
  await h.f.ports.exec("git", ["config", "arc.inflightView", "all"], { cwd: h.f.root });
  const command = { checkout: h.f.root, store: h.f.store };
  const cycle = async () => { expect(await startProjection(command)).toMatchObject({ kind: "ready" }); await endProjection(command); };
  const paths = { meta: ".arc/active/in-flight/design-units/beta/meta-beta.md", notes: ".arc/active/in-flight/design-units/beta/notes-beta.md",
    errand: ".arc/active/in-flight/errands/repair/errand-repair.md" };
  await cycle();
  for (const path of Object.values(paths)) await access(join(h.f.root, path));
  const version = success(await h.f.store.version());
  await layUngrouped(h.f.root, h.projected.location);
  let authored = "";
  if (edited) {
    const old = join(h.f.root, ungrouped(paths.notes)), rendered = parseStampedFile(await readFile(old, "utf8"));
    if (rendered.stamp === null) throw new Error("The view lacks a base stamp");
    authored = renderStampedFile({ content: `${rendered.content}An unsaved edit.\n`, stamp: rendered.stamp });
    await chmod(old, 0o644);
    await writeFile(old, authored);
  }

  await cycle();

  for (const [path, record] of [[paths.meta, meta], [paths.notes, notes], [paths.errand, description]] as const) {
    expect(parseStampedFile(await readFile(join(h.f.root, path), "utf8")).content).toBe(record.content);
  }
  await expect(access(join(h.f.root, ungrouped(paths.meta)))).rejects.toMatchObject({ code: "ENOENT" });
  await expect(access(join(h.f.root, ungrouped(paths.errand)))).rejects.toMatchObject({ code: "ENOENT" });
  const disk = await readProjectionIndex(h.projected.location, true, { groups: "all" });
  if (disk.kind !== "index") throw new Error("Missing re-laid index");
  expect(disk.index.projectedUnder.layoutInFlight).toBe("by-kind");
  if (edited) {
    expect(await readFile(join(h.f.root, ungrouped(paths.notes)), "utf8")).toBe(authored);
    expect(disk.index.entries[ungrouped(paths.notes)]).toMatchObject({ pending: true, refused: { reason: expect.any(String) } });
  } else {
    await expect(access(join(h.f.root, ungrouped(paths.notes)))).rejects.toMatchObject({ code: "ENOENT" });
    expect(Object.keys(disk.index.entries).filter(path => path.startsWith(".arc/active/in-flight/") && !grouped.test(path))).toEqual([]);
  }
  expect(success(await h.f.store.read({ reference: notes.reference })).content).toBe(notes.content);
  expect(success(await h.f.store.version())).toBe(version);
});

it("saves the owner's unsaved edits and new files laid before the grouping, then moves them into their groups", async () => {
  const h = await createAdoptionFixture({ placement: { kind: "active" }, ownLayout: "nested" }); directories.push(h.f.root);
  const unit = async (name: string) => {
    const owner = OwnerIdentitySchema.parse({ type: "work-item", name });
    await seed(h.f, recordReferences["work-item/meta"](owner), makeMetaFixture(name,
      { owner: "andrew", state: "Active", workClass: "Light", priority: "P1", currentWorkflow: "process-task-loop" }), { kind: "active" });
    return owner;
  };
  const beta = await unit("beta"), collided = await unit("design-units");
  const notes = await seed(h.f, recordReferences["work-item/notes"](beta), "Beta's notes.\n");
  const repair = OwnerIdentitySchema.parse({ type: "work-item", name: "repair" });
  await seed(h.f, recordReferences["work-item/record"](repair), serializeTransientIdentityRecord(TransientIdentityRecordSchema.parse({
    version: 3, kind: "errand", purpose: "errand", slug: "repair", claimId: "a".repeat(32), createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z", owner: "andrew", intent: "Correct a bounded concern", branch: "chore/repair",
    origin: "description", originEntry: null, state: "open", savedHead: null, changeRequest: null })), { kind: "active" });
  const description = await seed(h.f, recordReferences["work-item/description"](repair), "Repair the bounded concern.\n", { kind: "active" });
  await h.f.ports.exec("git", ["config", "arc.inflightView", "all"], { cwd: h.f.root });
  const command = { checkout: h.f.root, store: h.f.store };
  const cycle = async () => { expect(await startProjection(command)).toMatchObject({ kind: "ready" }); await endProjection(command); };
  await cycle();
  await layUngrouped(h.f.root, h.projected.location);
  const edit = async (path: string, added: string) => {
    const rendered = parseStampedFile(await readFile(join(h.f.root, path), "utf8"));
    if (rendered.stamp === null) throw new Error("The view lacks a base stamp");
    await chmod(join(h.f.root, path), 0o644);
    await writeFile(join(h.f.root, path), renderStampedFile({ content: `${rendered.content}${added}`, stamp: rendered.stamp }));
  };
  await edit(".arc/active/in-flight/beta/notes-beta.md", "An unsaved edit.\n");
  await edit(".arc/active/in-flight/repair/errand-repair.md", "An unsaved description edit.\n");
  await writeFile(join(h.f.root, ".arc/active/in-flight/beta/extra.txt"), "A new companion.\n");
  await writeFile(join(h.f.root, ".arc/active/in-flight/design-units/beta/new.txt"), "A nested companion of the unit named design-units.\n");

  await cycle();

  const read = async (reference: Parameters<typeof h.f.store.read>[0]["reference"]) => {
    const result = await h.f.store.read({ reference });
    return result.status === "ok" ? result.result.content : result.refusal.code;
  };
  expect(await read(notes.reference)).toBe("Beta's notes.\nAn unsaved edit.\n");
  expect(await read(description.reference)).toBe("Repair the bounded concern.\nAn unsaved description edit.\n");
  expect(await read(recordReferences["work-item/companion"](beta, "extra.txt"))).toBe("A new companion.\n");
  expect(await read(recordReferences["work-item/companion"](collided, "beta/new.txt"))).toBe("A nested companion of the unit named design-units.\n");
  expect(await read(recordReferences["work-item/companion"](beta, "new.txt"))).toBe("not-found");
  for (const [path, content] of [
    [".arc/active/in-flight/design-units/beta/notes-beta.md", "Beta's notes.\nAn unsaved edit.\n"],
    [".arc/active/in-flight/errands/repair/errand-repair.md", "Repair the bounded concern.\nAn unsaved description edit.\n"],
    [".arc/active/in-flight/design-units/beta/extra.txt", "A new companion.\n"],
    [".arc/active/in-flight/design-units/design-units/beta/new.txt", "A nested companion of the unit named design-units.\n"],
  ] as const) expect(parseStampedFile(await readFile(join(h.f.root, path), "utf8")).content).toBe(content);
  for (const path of [".arc/active/in-flight/beta/notes-beta.md", ".arc/active/in-flight/beta/extra.txt",
    ".arc/active/in-flight/repair/errand-repair.md", ".arc/active/in-flight/design-units/beta/new.txt"]) {
    await expect(access(join(h.f.root, path))).rejects.toMatchObject({ code: "ENOENT" });
  }
  const disk = await readProjectionIndex(h.projected.location, true, { groups: "all" });
  if (disk.kind !== "index") throw new Error("Missing re-laid index");
  expect(disk.index.projectedUnder.layoutInFlight).toBe("by-kind");
  expect(Object.entries(disk.index.entries).filter(([path, entry]) => path.startsWith(".arc/active/in-flight/")
    && (!grouped.test(path) || entry.kind !== "record" || entry.pending === true))).toEqual([]);
});

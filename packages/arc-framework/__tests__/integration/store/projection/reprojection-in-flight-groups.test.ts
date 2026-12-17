/** A checkout laid before other work items were grouped by kind re-lays them into their groups on its next command. */
import { access, chmod, mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, expect, it } from "vitest";
import { createAdoptionFixture } from "../../../helpers/store/projection/adoption-fixture.js";
import { makeMetaFixture } from "../../../helpers/meta-fixture.js";
import { removeGitBackedDirs } from "../../../helpers/temp-repo.js";
import { seed, success, update } from "../../../helpers/store/suite-tools.js";
import { SlugSchema } from "../../../../src/lib/kernel/index.js";
import { writeMetaPause } from "../../../../src/lib/store/kinds/meta/writers.js";
import { projectionProcessState } from "../../../../src/lib/store/projection/process-state.js";
import { OwnerIdentitySchema, recordReferences } from "../../../../src/lib/store/identity.js";
import { startProjection, endProjection } from "../../../../src/lib/store/projection/engine.js";
import { commitProjectionIndex, readProjectionIndex } from "../../../../src/lib/store/projection/index-file.js";
import type { ProjectionIndex } from "../../../../src/lib/store/projection/index-schema.js";
import { parseStampedFile, renderStampedFile } from "../../../../src/lib/store/projection/stamp.js";
import { TransientIdentityRecordSchema, serializeTransientIdentityRecord } from "../../../../src/lib/errand/identity-record.js";
import { bindProjectionRoot } from "../../../../src/lib/store/projection/engine-binding.js";
import { createHistoryMemo } from "../../../../src/lib/store/projection/base-recovery.js";
import { readProjectionConfiguration } from "../../../../src/lib/store/projection/configuration.js";
import { createProjectionEnginePorts } from "../../../../src/lib/store/projection/engine-ports.js";
import { withProjectionLock } from "../../../../src/lib/store/projection/lock.js";
import { pendingFileRequest } from "../../../../src/lib/store/projection/pending-request.js";
import { checkProjectionRemoval } from "../../../../src/lib/store/projection/removal-check.js";

const directories: string[] = [];
afterEach(async () => { await removeGitBackedDirs(directories.splice(0)); });

const grouped = /^\.arc\/active\/in-flight\/(?:design-units|errands)\//u;
const ungrouped = (path: string): string => path.replace(grouped, ".arc/active/in-flight/");
const COPY_OUT = "Copy out anything wanted, then delete the withheld file. "
  + "If it held an edit to a record, reapply the edit in that record's file once it is projected.";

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

/** Seed design units the identity owns, a notes record on the first, and an Errand it owns with its description. */
async function seedOwnedWork(h: Awaited<ReturnType<typeof createAdoptionFixture>>, units: readonly string[]) {
  const owners = [];
  for (const name of units) {
    const owner = OwnerIdentitySchema.parse({ type: "work-item", name });
    await seed(h.f, recordReferences["work-item/meta"](owner), makeMetaFixture(name,
      { owner: "andrew", state: "Active", workClass: "Light", priority: "P1", currentWorkflow: "process-task-loop" }), { kind: "active" });
    owners.push(owner);
  }
  const [first] = owners;
  if (first === undefined) throw new Error("No unit to hold notes");
  const notes = await seed(h.f, recordReferences["work-item/notes"](first), "Beta's notes.\n");
  const repair = OwnerIdentitySchema.parse({ type: "work-item", name: "repair" });
  await seed(h.f, recordReferences["work-item/record"](repair), serializeTransientIdentityRecord(TransientIdentityRecordSchema.parse({
    version: 3, kind: "errand", purpose: "errand", slug: "repair", claimId: "a".repeat(32), createdAt: "2026-01-01T00:00:00Z",
    updatedAt: "2026-01-01T00:00:00Z", owner: "andrew", intent: "Correct a bounded concern", branch: "chore/repair",
    origin: "description", originEntry: null, state: "open", savedHead: null, changeRequest: null })), { kind: "active" });
  const description = await seed(h.f, recordReferences["work-item/description"](repair), "Repair the bounded concern.\n", { kind: "active" });
  return { owners, notes, description };
}

/** A record's stored content, or the refusal's code. */
async function readContent(h: Awaited<ReturnType<typeof createAdoptionFixture>>,
  reference: Parameters<Awaited<ReturnType<typeof createAdoptionFixture>>["f"]["store"]["read"]>[0]["reference"]): Promise<string> {
  const result = await h.f.store.read({ reference });
  return result.status === "ok" ? result.result.content : result.refusal.code;
}

/** Append to a laid file as a person would, keeping the stamp it was laid with. */
async function editLaid(root: string, path: string, added: string): Promise<void> {
  const rendered = parseStampedFile(await readFile(join(root, path), "utf8"));
  if (rendered.stamp === null) throw new Error("The view lacks a base stamp");
  await chmod(join(root, path), 0o644);
  await writeFile(join(root, path), renderStampedFile({ content: `${rendered.content}${added}`, stamp: rendered.stamp }));
}

it("refuses files left in the old folders with the copy-out remedy, and saves each once reapplied in its group", async () => {
  const h = await createAdoptionFixture({ placement: { kind: "active" }, ownLayout: "nested" }); directories.push(h.f.root);
  const { owners: [beta], notes, description } = await seedOwnedWork(h, ["beta"]);
  if (beta === undefined) throw new Error("Missing beta");
  await h.f.ports.exec("git", ["config", "arc.inflightView", "all"], { cwd: h.f.root });
  const command = { checkout: h.f.root, store: h.f.store };
  const cycle = async () => { expect(await startProjection(command)).toMatchObject({ kind: "ready" }); await endProjection(command); };
  await cycle();
  await layUngrouped(h.f.root, h.projected.location);
  const edits = [
    [".arc/active/in-flight/beta/notes-beta.md", ".arc/active/in-flight/design-units/beta/notes-beta.md", "An unsaved edit.\n"],
    [".arc/active/in-flight/repair/errand-repair.md", ".arc/active/in-flight/errands/repair/errand-repair.md", "An unsaved description edit.\n"],
  ] as const;
  const added = [".arc/active/in-flight/beta/extra.txt", ".arc/active/in-flight/design-units/beta/extra.txt"] as const;
  for (const [from, , edit] of edits) await editLaid(h.f.root, from, edit);
  await writeFile(join(h.f.root, added[0]), "A new companion.\n");
  const version = success(await h.f.store.version());

  await cycle();

  expect(success(await h.f.store.version())).toBe(version);
  const remedy = (path: string) => projectionProcessState().diagnostics.find(diagnostic => diagnostic.path === path)?.mark.remedy.text;
  for (const path of [...edits.map(([from]) => from), added[0]]) expect(remedy(path)).toBe(COPY_OUT);
  const disk = await readProjectionIndex(h.projected.location, true, { groups: "all" });
  if (disk.kind !== "index") throw new Error("Missing re-laid index");
  expect(disk.index.projectedUnder.layoutInFlight).toBe("by-kind");
  for (const [from, to, edit] of edits) { await editLaid(h.f.root, to, edit); await rm(join(h.f.root, from)); }
  await writeFile(join(h.f.root, added[1]), await readFile(join(h.f.root, added[0]), "utf8"));
  await rm(join(h.f.root, added[0]));

  await cycle();

  expect(await readContent(h, notes.reference)).toBe("Beta's notes.\nAn unsaved edit.\n");
  expect(await readContent(h, description.reference)).toBe("Repair the bounded concern.\nAn unsaved description edit.\n");
  expect(await readContent(h, recordReferences["work-item/companion"](beta, "extra.txt"))).toBe("A new companion.\n");
  for (const path of [...edits.map(([from]) => from), added[0]]) {
    await expect(access(join(h.f.root, path))).rejects.toMatchObject({ code: "ENOENT" });
  }
  const after = await readProjectionIndex(h.projected.location, true, { groups: "all" });
  if (after.kind !== "index") throw new Error("Missing index after the edits were carried");
  expect(Object.entries(after.index.entries).filter(([path, entry]) => path.startsWith(".arc/active/in-flight/")
    && (!grouped.test(path) || entry.kind !== "record" || entry.pending === true))).toEqual([]);
});

it("keeps a change saved elsewhere when an edit to a file without a stamp is reapplied in its grouped copy", async () => {
  const h = await createAdoptionFixture({ placement: { kind: "active" }, ownLayout: "nested" }); directories.push(h.f.root);
  const { owners: [beta] } = await seedOwnedWork(h, ["beta"]);
  if (beta === undefined) throw new Error("Missing beta");
  const lines = Array.from({ length: 10 }, (_, at) => `line ${at + 1}`).join("\n") + "\n";
  const shared = await seed(h.f, recordReferences["work-item/companion"](beta, "shared.txt"), lines);
  await h.f.ports.exec("git", ["config", "arc.inflightView", "all"], { cwd: h.f.root });
  const command = { checkout: h.f.root, store: h.f.store };
  const cycle = async () => { expect(await startProjection(command)).toMatchObject({ kind: "ready" }); await endProjection(command); };
  await cycle();
  await layUngrouped(h.f.root, h.projected.location);
  const old = ".arc/active/in-flight/beta/shared.txt", grouped = ".arc/active/in-flight/design-units/beta/shared.txt";
  await chmod(join(h.f.root, old), 0o644);
  await writeFile(join(h.f.root, old), lines.replace("line 1\n", "line 1 edited here\n"));
  const current = success(await h.f.store.read({ reference: shared.reference }));
  success(await h.f.store.write(update(h.f, current, lines.replace("line 10\n", "line 10 saved elsewhere\n"))));

  await cycle();

  expect(projectionProcessState().diagnostics.find(diagnostic => diagnostic.path === old)?.mark.remedy.text).toBe(COPY_OUT);
  const laid = await readFile(join(h.f.root, grouped), "utf8");
  expect(laid).toContain("line 10 saved elsewhere\n");
  await chmod(join(h.f.root, grouped), 0o644);
  await writeFile(join(h.f.root, grouped), laid.replace("line 1\n", "line 1 edited here\n"));
  await rm(join(h.f.root, old));

  await cycle();

  expect(await readContent(h, shared.reference))
    .toBe(lines.replace("line 1\n", "line 1 edited here\n").replace("line 10\n", "line 10 saved elsewhere\n"));
});

it("refuses an old-folder edit with the copy-out remedy wherever it is taken in, and the removal check says so first", async () => {
  const h = await createAdoptionFixture({ placement: { kind: "active" }, ownLayout: "nested" }); directories.push(h.f.root);
  await seedOwnedWork(h, ["beta"]);
  await h.f.ports.exec("git", ["config", "arc.inflightView", "all"], { cwd: h.f.root });
  const command = { checkout: h.f.root, store: h.f.store };
  expect(await startProjection(command)).toMatchObject({ kind: "ready" }); await endProjection(command);
  await layUngrouped(h.f.root, h.projected.location);
  const edited = ".arc/active/in-flight/beta/notes-beta.md", unchanged = ".arc/active/in-flight/beta/meta-beta.md";
  await editLaid(h.f.root, edited, "An unsaved edit.\n");

  const removal = await checkProjectionRemoval(h.f.root, { store: h.f.store, identity: SlugSchema.parse("andrew") });
  expect(removal).toMatchObject({ kind: "would-refuse" });
  expect(removal.kind === "would-refuse" ? removal.remedy.text : "").toContain(COPY_OUT);

  const disk = await readProjectionIndex(h.projected.location, true, { groups: "all" });
  if (disk.kind !== "index") throw new Error("Missing the index laid before the grouping");
  const ports = createProjectionEnginePorts(h.f.root);
  const configuration = await readProjectionConfiguration(ports.exec, h.f.root);
  const taken = await withProjectionLock(h.projected.location, async session => {
    const root = await bindProjectionRoot({ checkout: h.f.root, store: h.f.store, location: h.projected.location, configuration,
      ports, actor: "andrew@machine", history: createHistoryMemo(h.f.store), session, register: false });
    const take = (path: string) => {
      const entry = disk.index.entries[path];
      if (entry?.kind !== "record") throw new Error(`No record laid at ${path}`);
      // a held entry, as recovery takes in a set-aside copy, so an unedited file is proven unchanged and not refused
      return root.takeIn(pendingFileRequest(h.f.root, path, { ...entry, pending: true }));
    };
    return { edited: await take(edited), unchanged: await take(unchanged) };
  });
  expect(taken).toMatchObject({ status: "done", value: {
    edited: { answer: "refused", mark: { remedy: { text: COPY_OUT } } }, unchanged: { answer: "no-edit" } } });
});

it("saves an edit to a grouped file while the index still records the layout before the grouping", async () => {
  const h = await createAdoptionFixture({ placement: { kind: "active" }, ownLayout: "nested" }); directories.push(h.f.root);
  const { notes } = await seedOwnedWork(h, ["beta"]);
  await h.f.ports.exec("git", ["config", "arc.inflightView", "all"], { cwd: h.f.root });
  const command = { checkout: h.f.root, store: h.f.store };
  const cycle = async () => { expect(await startProjection(command)).toMatchObject({ kind: "ready" }); await endProjection(command); };
  await cycle();
  // as when an arrival stayed blocked: the files lie in their groups, but the index has not acknowledged the grouping
  const disk = await readProjectionIndex(h.projected.location, true, { groups: "all" });
  if (disk.kind !== "index") throw new Error("Missing grouped index");
  const projectedUnder = { ...disk.index.projectedUnder };
  delete projectedUnder.layoutInFlight;
  await commitProjectionIndex({ location: h.projected.location, checkout: h.f.root, index: { ...disk.index, projectedUnder } });
  await editLaid(h.f.root, ".arc/active/in-flight/design-units/beta/notes-beta.md", "An edit in the group.\n");

  await cycle();

  expect(success(await h.f.store.read({ reference: notes.reference })).content).toBe("Beta's notes.\nAn edit in the group.\n");
  const after = await readProjectionIndex(h.projected.location, true, { groups: "all" });
  if (after.kind !== "index") throw new Error("Missing index after the save");
  expect(after.index.projectedUnder.layoutInFlight).toBe("by-kind");
});

it("keeps a paused, unpinned work item out of mine when a later change reaches one of its records", async () => {
  const h = await createAdoptionFixture({ placement: { kind: "active" }, ownLayout: "nested" }); directories.push(h.f.root);
  const { owners: [beta], notes } = await seedOwnedWork(h, ["beta"]);
  if (beta === undefined) throw new Error("Missing beta");
  const command = { checkout: h.f.root, store: h.f.store };
  const cycle = async () => { expect(await startProjection(command)).toMatchObject({ kind: "ready" }); await endProjection(command); };
  const laid = ".arc/active/in-flight/design-units/beta/notes-beta.md";
  await cycle();
  await access(join(h.f.root, laid));
  const meta = success(await h.f.store.read({ reference: recordReferences["work-item/meta"](beta) }));
  success(await h.f.store.write(update(h.f, meta, writeMetaPause(meta.content, { pausedBy: SlugSchema.parse("andrew"),
    since: "2026-12-14T00:00:00Z", reason: "Waiting", waitsOn: null, resumeNotes: null, open: false }))));
  await cycle();
  await expect(access(join(h.f.root, laid))).rejects.toMatchObject({ code: "ENOENT" });
  const newFile = join(h.f.root, dirname(laid), "new.txt");
  await mkdir(dirname(newFile), { recursive: true });
  await writeFile(newFile, "Saved while paused.\n");
  await cycle();
  const current = success(await h.f.store.read({ reference: notes.reference }));
  success(await h.f.store.write(update(h.f, current, "Notes changed while paused.\n")));

  await cycle();

  await expect(access(join(h.f.root, laid))).rejects.toMatchObject({ code: "ENOENT" });
});

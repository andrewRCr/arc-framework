/** Forced edits and lost-index rebuilds preserve archive corrections and their repair route. */
import { chmod, lstat, readFile, rename, rm, symlink, utimes, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { Command } from "commander";
import { createAdoptionFixture, createErrandAdoptionFixture } from "../../../helpers/store/projection/adoption-fixture.js";
import { openArchivedProjectionFile } from "../../../helpers/store/projection/open-file.js";
import { overrideEngineStore } from "../../../helpers/store/projection/engine-fixture.js";
import { createRefusingStore } from "../../../helpers/store/projection/refusing-store.js";
import { removeGitBackedDirs } from "../../../helpers/temp-repo.js";
import { seed, success, update } from "../../../helpers/store/suite-tools.js";
import { makeMetaFixture } from "../../../helpers/meta-fixture.js";
import { ArchiveQuarterSchema } from "../../../../src/lib/kernel/index.js";
import { startProjection, endProjection } from "../../../../src/lib/store/projection/engine.js";
import { restoreSyncProjection } from "../../../../src/lib/store/projection/sync-materialization.js";
import { projectionProcessState } from "../../../../src/lib/store/projection/process-state.js";
import { readProjectionIndex } from "../../../../src/lib/store/projection/index-file.js";
import { parseStampedFile, renderStampedFile } from "../../../../src/lib/store/projection/stamp.js";
import { registerProjectionHooks } from "../../../../src/lib/store/projection/command-hooks.js";
import { handleSave } from "../../../../src/handlers/save.js";
import { RecordReferenceSchema, recordReferences, sameReference } from "../../../../src/lib/store/identity.js";
import { StoreRefusalSchema } from "../../../../src/lib/store/refusal.js";
const directories: string[] = [];
afterEach(async () => { await removeGitBackedDirs(directories.splice(0)); });
async function fixture(owner = "andrew") {
  const h = await createAdoptionFixture({ owner, placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } });
  directories.push(h.f.root);
  const path = Object.keys(h.projected.index.entries)[0]!;
  return { ...h, path, store: h.f.store, checkout: h.f.root };
}
type ArchiveFile = Pick<Awaited<ReturnType<typeof fixture>>, "projected" | "checkout" | "store" | "path">;
async function entry(h: ArchiveFile) {
  const disk = await readProjectionIndex(h.projected.location, true, { groups: "all" });
  if (disk.kind !== "index") throw new Error("Missing archive index");
  return disk.index.entries[h.path];
}
async function save(h: Awaited<ReturnType<typeof fixture>>) {
  const program = new Command("arc").exitOverride(), exit = process.exitCode;
  const stdout = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  program.command("save").option("--json").action(async options => { await handleSave(options, h.store); });
  registerProjectionHooks(program, { input: () => ({ store: h.store, checkout: h.checkout }), writeError: () => undefined });
  try { await program.parseAsync(["save", "--json"], { from: "user" }); }
  finally { stdout.mockRestore(); process.exitCode = exit; }
}
/** How a command reaches a rebuild over a usable index: its saved window refuses, or the command asks for one. */
const rebuilds = ["window-too-long", "state-unresolvable", "requested"] as const;
async function rebuildCommand(h: ArchiveFile, route: typeof rebuilds[number]) {
  const disk = await readProjectionIndex(h.projected.location, true);
  if (disk.kind !== "index") throw new Error("Missing archive index");
  const anchor = disk.index.state, remedy = { text: "Lay current state instead." };
  const refusal = route === "requested" ? null : StoreRefusalSchema.parse(route === "window-too-long"
    ? { code: route, class: "recoverable", commits: 501, limit: 500, condition: "The window is too long.", remedy }
    : { code: route, class: "recoverable", historyRefs: [], condition: "The saved state cannot be read.", remedy });
  const compared = { count: 0 };
  const store = overrideEngineStore(h.store, { changes: input => {
    if (input.from === anchor) compared.count++;
    return input.from === anchor && refusal !== null ? Promise.resolve({ status: "refused", refusal }) : h.store.changes(input);
  } });
  return { compared, command: { checkout: h.checkout, store, ...(route === "requested" ? { rebuildProjection: true } : {}) } };
}
/** Store a change that names no archived record. */
async function changeAnotherItem(f: Parameters<typeof seed>[0]) {
  await seed(f, RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name: "beta" } }),
    makeMetaFixture("beta", { state: "Planning", currentWorkflow: "draft-design", workClass: "Light", priority: "P1", owner: "andrew" }),
    { kind: "backlog", commitment: "planned" });
}
/** A settled archived Markdown file or attachment, and a later stored change to another work item. */
async function settledArchiveFile(owner: string, attachment: boolean) {
  const h = await fixture(owner);
  const record = attachment ? await seed(h.f, recordReferences["work-item/companion"](h.primary.reference.owner, "data.txt"), "Stored text.\n") : h.primary;
  const own = { ...h, path: attachment ? `${h.folder}/data.txt` : h.path };
  await startProjection(h); await endProjection(h);
  const laid = await entry(own);
  if (laid?.kind !== "record") throw new Error("Missing archive record");
  await changeAnotherItem(h.f);
  return { own, record, laid, file: join(h.checkout, own.path) };
}
/** An archived Errand's settled description, whose main record no file shows, and the same later stored change. */
async function settledErrandDescription() {
  const h = await createErrandAdoptionFixture({ completed: true });
  directories.push(h.f.root);
  const own = { ...h, path: Object.keys(h.projected.index.entries)[0]!, store: h.f.store, checkout: h.f.root };
  await startProjection(own); await endProjection(own);
  const laid = await entry(own);
  if (laid?.kind !== "record") throw new Error("Missing archive record");
  await changeAnotherItem(h.f);
  return { own, record: h.description, laid, file: join(own.checkout, own.path) };
}
for (const route of rebuilds) {
  it.each([["andrew", "an edited Markdown file"], ["bob", "an edited Markdown file"], ["andrew", "an edited attachment"],
    ["bob", "an edited attachment"], ["andrew", "an emptied attachment"], ["bob", "an emptied attachment"], ["andrew", "an edited Errand description"],
  ])(`leaves owner %s's unopened archive change alone in a ${route} rebuild (%s)`, async (owner, change) => {
    const { own, record, laid, file } = change === "an edited Errand description" ? await settledErrandDescription()
      : await settledArchiveFile(owner, change.endsWith("attachment"));
    const local = change === "an emptied attachment" ? "" : change === "an edited attachment" ? "Local text.\n"
      : renderStampedFile({ content: `${record.content}\nA forced correction.\n`, stamp: laid.base.blob });
    await chmod(file, 0o644); await writeFile(file, local);
    const { command, compared } = await rebuildCommand(own, route);
    expect(await startProjection(command)).toMatchObject({ kind: "ready" });
    await endProjection(command);
    expect(projectionProcessState().diagnostics).toEqual([]);
    expect(compared.count).toBe(route === "requested" ? 0 : 1);
    expect(success(await own.store.read({ reference: record.reference }))).toMatchObject({ content: record.content, version: record.version });
    expect(await readFile(file, "utf8")).toBe(local);
    expect(await entry(own)).toEqual(laid);
    expect(await readProjectionIndex(own.projected.location, true)).toMatchObject({ kind: "index", index: { state: success(await own.store.version()) } });
  });
  it(`leaves an unopened archive file's hand-resolved conflict markers alone in a ${route} rebuild`, async () => {
    const { own } = await settledArchiveFile("andrew", false);
    const notes = await seed(own.f, recordReferences["work-item/notes"](own.primary.reference.owner), "opening\nbase\nclosing\n");
    success(await own.store.write(update(own.f, notes, "opening\nstored side\nclosing\n")));
    expect(success(await own.store.write(update(own.f, notes, "opening\nincoming side\nclosing\n"))).conflicts).toHaveLength(1);
    await startProjection(own); await endProjection(own);
    const marked = { ...own, path: `${own.folder}/notes-alpha.md` }, file = join(own.checkout, marked.path), laid = await entry(marked);
    const text = await readFile(file, "utf8"), stored = success(await own.store.read({ reference: notes.reference }));
    expect(text).toContain("<<<<<<<");
    expect(stored.conflicts).toHaveLength(1);
    const local = text.replace(/<<<<<<<[\s\S]*>>>>>>>[^\n]*\n/u, "a resolution by hand\n");
    expect(local).not.toContain("<<<<<<<");
    await chmod(file, 0o644); await writeFile(file, local);
    await seed(own.f, recordReferences["work-item/companion"](own.primary.reference.owner, "unrelated.txt"), "Unrelated.\n");
    const { command, compared } = await rebuildCommand(own, route);
    await startProjection(command); await endProjection(command);
    expect(projectionProcessState().diagnostics).toEqual([]);
    expect(compared.count).toBe(route === "requested" ? 0 : 1);
    expect(success(await own.store.read({ reference: notes.reference }))).toEqual(stored);
    expect(await readFile(file, "utf8")).toBe(local);
    expect(await entry(marked)).toEqual(laid);
  });
  it.each([["a missing ignore rule", "edited before it"], ["an unreadable record", "edited before it"],
    ["a missing ignore rule", "missing until after it"], ["an unreadable record", "missing until after it"]])(
    `leaves an unopened archive change alone at the command after a ${route} rebuild that met %s (%s)`, async (fault, when) => {
      const { own, record, laid, file } = await settledArchiveFile("andrew", false);
      const local = renderStampedFile({ content: `${record.content}\nA forced correction.\n`, stamp: laid.base.blob });
      if (when === "edited before it") { await chmod(file, 0o644); await writeFile(file, local); }
      else await rm(file);
      const excludes = join(own.checkout, ".git/info/exclude"), rules = await readFile(excludes, "utf8");
      const { command } = await rebuildCommand(own, route), refusing = createRefusingStore(command.store);
      if (fault === "an unreadable record") refusing.refuse("read", { code: "namespace-corrupt", class: "terminal", namespace: "archive",
        condition: "The record cannot be read.", remedy: { text: "Restore the record." } });
      else {
        expect(rules).toContain(".arc/completed/\n");
        await writeFile(excludes, rules.replace(".arc/completed/\n", ""));
      }
      await startProjection({ ...command, store: refusing.store }); await endProjection({ ...command, store: refusing.store });
      expect(await entry(own)).toEqual(laid);
      await writeFile(file, local);
      await writeFile(excludes, rules);
      await startProjection(own); await endProjection(own);
      expect(success(await own.store.read({ reference: record.reference }))).toMatchObject({ content: record.content, version: record.version });
      expect(await readFile(file, "utf8")).toBe(local);
      expect(await entry(own)).toEqual(laid);
    });
  it(`leaves a missing or emptied archive file to arc sync in a ${route} rebuild`, async () => {
    const { own, laid, file } = await settledArchiveFile("andrew", true), meta = { ...own, path: `${own.folder}/meta-alpha.md` };
    const emptied = join(own.checkout, meta.path), stored = await readFile(file, "utf8"), held = await entry(meta);
    const markdown = success(await own.store.read({ reference: own.primary.reference })).content;
    await rm(file);
    await chmod(emptied, 0o644); await writeFile(emptied, ""); await utimes(emptied, new Date(0), new Date(0));
    const { command } = await rebuildCommand(own, route);
    await startProjection(command); await endProjection(command);
    await expect(lstat(file)).rejects.toMatchObject({ code: "ENOENT" });
    expect(await readFile(emptied, "utf8")).toBe("");
    expect([await entry(own), await entry(meta)]).toEqual([laid, held]);
    await startProjection(own); await restoreSyncProjection(own.store, own.checkout, {}); await endProjection(own);
    expect(await readFile(file, "utf8")).toBe(stored);
    expect(parseStampedFile(await readFile(emptied, "utf8")).content).toBe(markdown);
  });
  it.skipIf(process.platform === "win32" || process.getuid?.() === 0)(`finishes a ${route} rebuild whose archive folder links to a directory it cannot search`, async () => {
    const { own, laid } = await settledArchiveFile("andrew", false), folder = join(own.checkout, own.folder), target = `${folder}-moved`;
    await rename(folder, target); await symlink(target, folder); await chmod(target, 0o000);
    const { command } = await rebuildCommand(own, route);
    try {
      expect(await startProjection(command)).toMatchObject({ kind: "ready" });
      await endProjection(command);
    } finally { await chmod(target, 0o755); }
    expect(await entry(own)).toEqual(laid);
    expect(await readProjectionIndex(own.projected.location, true)).toMatchObject({ kind: "index", index: { state: success(await own.store.version()) } });
  });
  it(`visits an archive item's files in a ${route} rebuild only once its own record or conflicts changed`, async () => {
    const { own } = await settledArchiveFile("andrew", true);
    const notes = await seed(own.f, recordReferences["work-item/notes"](own.primary.reference.owner), "opening\nbase\nclosing\n");
    success(await own.store.write(update(own.f, notes, "opening\nstored side\nclosing\n")));
    const clashed = success(await own.store.write(update(own.f, notes, "opening\nincoming side\nclosing\n"))).conflicts[0]!;
    await startProjection(own); await endProjection(own);
    const marked = join(own.checkout, own.folder, "notes-alpha.md");
    expect(await readFile(marked, "utf8")).toContain("<<<<<<<");
    const visits = async () => {
      const { command } = await rebuildCommand(own, route);
      let count = 0;
      const store = overrideEngineStore(command.store, { history: input => {
        if (sameReference(input.reference, notes.reference)) count++;
        return own.store.history(input);
      } });
      await startProjection({ ...command, store }); await endProjection({ ...command, store });
      return count;
    };
    await seed(own.f, recordReferences["work-item/companion"](own.primary.reference.owner, "unrelated.txt"), "Unrelated.\n");
    expect(await visits()).toBe(0);
    const conflict = success(await own.store.read({ reference: clashed }));
    success(await own.store.write({ action: "remove", reference: clashed, expected: conflict.version, resolves: [clashed],
      provenance: { verb: "resolve", lifecycleAction: "resolve" } }));
    await visits();
    expect(await readFile(marked, "utf8")).not.toContain("<<<<<<<");
    const companion = await entry(own), noted = await entry({ ...own, path: `${own.folder}/notes-alpha.md` });
    const primary = success(await own.store.read({ reference: own.primary.reference }));
    const transferred = primary.content.replace("`andrew`", "`bob`");
    expect(transferred).not.toBe(primary.content);
    success(await own.store.write(update(own.f, primary, transferred)));
    await visits();
    expect(await entry({ ...own, path: `${own.folder}/meta-alpha.md` })).toMatchObject({ protected: true });
    expect([await entry(own), await entry({ ...own, path: `${own.folder}/notes-alpha.md` })]).toEqual([companion, noted]);
  });
  it(`protects an opened archive file again in a ${route} rebuild after its item changes owner`, async () => {
    const { own } = await settledArchiveFile("andrew", false), opened = { ...own, path: `${own.folder}/notes-alpha.md` };
    const notes = await seed(own.f, recordReferences["work-item/notes"](own.primary.reference.owner), "Notes.\n");
    await openArchivedProjectionFile(own, opened.path);
    const file = join(own.checkout, opened.path);
    expect((await lstat(file)).mode & 0o200).toBe(0o200);
    expect(await readFile(file, "utf8")).not.toContain("DO NOT EDIT");
    const primary = success(await own.store.read({ reference: own.primary.reference }));
    success(await own.store.write(update(own.f, primary, primary.content.replace("`andrew`", "`bob`"))));
    const { command } = await rebuildCommand(own, route);
    expect(await startProjection(command)).toMatchObject({ kind: "ready" });
    await endProjection(command);
    expect(await entry(opened)).toMatchObject({ protected: true, pending: false });
    expect((await lstat(file)).mode & 0o222).toBe(0);
    expect(await readFile(file, "utf8")).toContain("DO NOT EDIT");
    expect(success(await own.store.read({ reference: notes.reference }))).toMatchObject({ content: notes.content, version: notes.version });
  });
}
it.each([["andrew", "refresh"], ["bob", "refresh"], ["andrew", "requested"], ["bob", "requested"]] as const)(
  "takes in or refuses a forced archive edit under owner %s when its stored record changed (%s)", async (owner, route) => {
  const h = await fixture(owner), file = join(h.checkout, h.path), original = await entry(h);
  if (original?.kind !== "record") throw new Error("Missing archive record");
  const local = renderStampedFile({ content: h.primary.content + "\nA forced correction.\n", stamp: original.base.blob });
  await chmod(file, 0o644); await writeFile(file, local);
  const remote = h.primary.content.replace("- **Next Action:** —", "- **Next Action:** A stored change.");
  success(await h.store.write(update(h.f, h.primary, remote)));
  const command = route === "requested" ? (await rebuildCommand(h, route)).command : h;
  await startProjection(command); await endProjection(command);
  const current = success(await h.store.read({ reference: h.primary.reference }));
  if (owner === "andrew") {
    expect(current.content).toContain("A forced correction.");
    expect(current.content).toContain("A stored change.");
    expect((await lstat(file)).mode & 0o222).toBe(0);
  } else {
    expect(current.content).toBe(remote);
    expect(await readFile(file, "utf8")).toBe(local);
    expect(projectionProcessState().diagnostics.some(each => each.path === h.path && /bob/u.test(each.mark.remedy.text))).toBe(true);
  }
});
it.each([true, false])("rebuilds a lost opened index with whole evidence=%s and preserves the edit's opening remedy", async whole => {
  const h = await fixture(), file = join(h.checkout, h.path), original = await entry(h);
  if (original?.kind !== "record") throw new Error("Missing archive record");
  await openArchivedProjectionFile(h, h.path);
  const content = h.primary.content + "\nCorrection across lost index.\n";
  const bytes = renderStampedFile({ content, stamp: original.base.blob });
  await writeFile(file, bytes);
  await rm(join(h.projected.location.stateDir, "index"));
  const fault = createRefusingStore(h.store);
  if (!whole) fault.refuse("list", { code: "namespace-corrupt", class: "terminal", namespace: "archive",
    condition: "Archive inventory cannot be read.", remedy: { text: "Restore the archive inventory." } });
  await startProjection({ ...h, store: fault.store }); await endProjection({ ...h, store: fault.store });
  expect(await entry(h)).toMatchObject({ withheld: true, refused: { remedy: { text: expect.stringContaining(`arc edit ${h.path}`) } } });
  expect(await readFile(file, "utf8")).toBe(bytes);
  expect(await entry(h)).not.toHaveProperty("opened");
  if (!whole) {
    fault.refuse("list", null);
    await startProjection(h); await endProjection(h);
    expect(await entry(h)).toMatchObject({ kind: "record", withheld: true, refused: { remedy: { text: expect.stringContaining(`arc edit ${h.path}`) } } });
  }
  await rm(file);
  await startProjection(h); await endProjection(h);
  await openArchivedProjectionFile(h, h.path);
  const rebuilt = await entry(h);
  if (rebuilt?.kind !== "record") throw new Error("Missing restored record");
  await writeFile(file, renderStampedFile({ content, stamp: rebuilt.base.blob }));
  await save(h);
  expect(success(await h.store.read({ reference: h.primary.reference })).content).toBe(content);
  expect(await entry(h)).not.toHaveProperty("opened");
  expect((await lstat(file)).mode & 0o222).toBe(0);
});
it("rebuilds an unedited opened archive file closed and read-only after its index is lost", async () => {
  const h = await fixture();
  await openArchivedProjectionFile(h, h.path);
  await rm(join(h.projected.location.stateDir, "index"));
  await startProjection(h); await endProjection(h);
  expect(await entry(h)).toMatchObject({ kind: "record", withheld: false });
  expect(await entry(h)).not.toHaveProperty("opened");
  expect((await lstat(join(h.checkout, h.path))).mode & 0o222).toBe(0);
});

it("rebuilds an unchanged empty archive companion closed after index loss", async () => {
  const h = await fixture(), path = `${h.folder}/empty.txt`, file = join(h.checkout, path);
  const reference = recordReferences["work-item/companion"](h.primary.reference.owner, "empty.txt");
  const stored = await seed(h.f, reference, "");
  await startProjection(h); await endProjection(h);
  await utimes(file, new Date(0), new Date(0));
  await openArchivedProjectionFile(h, path);
  await rm(join(h.projected.location.stateDir, "index"));
  await startProjection(h); await endProjection(h);
  expect(await entry({ ...h, path })).toMatchObject({ kind: "record", withheld: false });
  expect(await entry({ ...h, path })).not.toHaveProperty("opened");
  expect((await lstat(file)).mode & 0o222).toBe(0);
  expect(await readFile(file, "utf8")).toBe("");
  expect(success(await h.store.read({ reference }))).toMatchObject({ content: "", version: stored.version });
});

it("gives a withheld new archive companion a recovery route that lands it", async () => {
  const h = await fixture(), path = `${h.folder}/new.txt`, file = join(h.checkout, path);
  const content = "A companion created before opening.\n";
  const reference = recordReferences["work-item/companion"](h.primary.reference.owner, "new.txt");
  await writeFile(file, content);
  await rm(join(h.projected.location.stateDir, "index"));
  await startProjection(h); await endProjection(h);
  expect(await entry({ ...h, path })).toMatchObject({ kind: "ownerless", withheld: true, refused: { remedy: {
    text: expect.stringContaining(`recreate the file, then run arc edit ${path}`),
  } } });
  await rm(file);
  await startProjection(h); await endProjection(h);
  await expect(lstat(file)).rejects.toMatchObject({ code: "ENOENT" });
  await writeFile(file, content);
  await openArchivedProjectionFile(h, path);
  await save(h);
  expect(success(await h.store.read({ reference })).content).toBe(content);
});

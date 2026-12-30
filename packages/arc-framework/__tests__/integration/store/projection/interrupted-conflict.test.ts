/** a conflict stays open, and is drawn, when a command stops before the file that would show it is in place */
import { chmod, link, mkdir, readdir, readFile, rename, rm, symlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createAdoptionFixture } from "../../../helpers/store/projection/adoption-fixture.js";
import { nameAsideFile } from "../../../../src/lib/store/projection/aside.js";
import { projectionCommand } from "../../../helpers/store/projection/command.js";
import { createFanOutFixture } from "../../../helpers/store/projection/fan-out-fixture.js";
import { removeGitBackedDirs } from "../../../helpers/temp-repo.js";
import { seed, success, update } from "../../../helpers/store/suite-tools.js";
import { ArchiveQuarterSchema, SlugSchema } from "../../../../src/lib/kernel/index.js";
import { recordReferences } from "../../../../src/lib/store/identity.js";
import { startProjection, endProjection, type ProjectionCommandInput } from "../../../../src/lib/store/projection/engine.js";
import { createProjectionEnginePorts } from "../../../../src/lib/store/projection/engine-ports.js";
import { readProjectionIndex } from "../../../../src/lib/store/projection/index-file.js";
import { beginProjectionCommand } from "../../../../src/lib/store/projection/process-state.js";
import { checkProjectionRemoval } from "../../../../src/lib/store/projection/removal-check.js";
import { persistProjectionRemoval } from "../../../../src/lib/store/projection/removal-persist.js";
import { renderStampedFile } from "../../../../src/lib/store/projection/stamp.js";
import type { SwapHooks } from "../../../../src/lib/store/projection/swap.js";

const directories: string[] = [];
beforeEach(() => { beginProjectionCommand(); deletion.stopsAfter = null; deletion.stopsBefore = null; });
afterEach(async () => { beginProjectionCommand(); await removeGitBackedDirs(directories.splice(0)); });

/** the folder that holds a projected file's copies and staged files */
const asideFolderOf = (path: string) => dirname(nameAsideFile({ path, base: "0".repeat(40), role: "aside",
  writer: { pid: 1, processInstance: "any", processScope: "any" } }));

class Stop extends Error {}

/** stop a command just before, or as soon as, it deletes one aside file of this role */
const deletion = vi.hoisted(() => ({ stopsBefore: null as "staged" | "aside" | null, stopsAfter: null as "staged" | "aside" | null, stop: (): Error => new Error("unset") }));
vi.mock("../../../../src/lib/store/projection/aside-cleanup.js", async original => {
  const actual = await original<typeof import("../../../../src/lib/store/projection/aside-cleanup.js")>();
  const removeProjectionAsideFile: typeof actual.removeProjectionAsideFile = async (...args) => {
    if (deletion.stopsBefore !== null && args[1].endsWith(`.${deletion.stopsBefore}`)) { deletion.stopsBefore = null; throw deletion.stop(); }
    await actual.removeProjectionAsideFile(...args);
    if (deletion.stopsAfter !== null && args[1].endsWith(`.${deletion.stopsAfter}`)) { deletion.stopsAfter = null; throw deletion.stop(); }
  };
  return { ...actual, removeProjectionAsideFile };
});
deletion.stop = () => new Stop();
const STORED = "opening\nstored side\nclosing\n", INCOMING = "opening\nincoming side\nclosing\n", EDITED = `${STORED}an edit\n`;

/** run one command that stops at a swap's seam, as a process that then exits, or as one that goes on */
async function stopAt(input: Pick<ProjectionCommandInput, "store" | "checkout">, path: string, seam: keyof SwapHooks, exits = true): Promise<void> {
  const native = createProjectionEnginePorts(input.checkout);
  await expect(startProjection({ store: input.store, checkout: input.checkout, ports: () => ({ ...native,
    writer: async () => ({ ...await native.writer(), ...(exits ? { processInstance: "stopped-writer" } : {}) }),
    hooks: { [seam]: async (at: string) => { if (at === path) throw new Stop(); } } }) })).rejects.toBeInstanceOf(Stop);
}

type Kind = `${"" | "archived "}${"Markdown file" | "attachment"}`;

/** a projected file whose record has just gained a conflict that no command has drawn yet */
async function conflictedFile(kind: Kind) {
  const h = await createAdoptionFixture(kind.startsWith("archived") ? { placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } } : {});
  directories.push(h.f.root);
  const input = { store: h.f.store, checkout: h.f.root }, item = h.primary.reference.owner;
  const reference = kind.endsWith("attachment") ? recordReferences["work-item/companion"](item, "data.txt") : recordReferences["work-item/notes"](item);
  const path = `${h.folder}/${kind.endsWith("attachment") ? "data.txt" : "notes-alpha.md"}`, file = join(h.f.root, path);
  const seeded = await seed(h.f, reference, "opening\nbase\nclosing\n");
  const command = async (options: { rebuildProjection?: true } = {}) => {
    expect(await startProjection({ ...input, ...options })).toMatchObject({ kind: "ready" });
    await endProjection(input);
  };
  const entry = async () => {
    const disk = await readProjectionIndex(h.projected.location, true, { groups: "all" });
    const found = disk.kind === "index" ? disk.index.entries[path] : undefined;
    if (found?.kind !== "record") throw new Error("Missing projected entry");
    return found;
  };
  success(await h.f.store.write(update(h.f, seeded, STORED)));
  await command();
  success(await h.f.store.write(update(h.f, seeded, INCOMING)));
  const stored = async () => success(await h.f.store.read({ reference }));
  const edit = async (content: string) => {
    await chmod(file, 0o644);
    await writeFile(file, kind.endsWith("attachment") ? content : renderStampedFile({ content, stamp: (await entry()).base.blob }));
  };
  return { input, path, file, command, entry, stored,
    stop: (seam: keyof SwapHooks, exits?: boolean) => stopAt(input, path, seam, exits),
    /** run one command that stops once it has deleted an aside file, after a save that lands at a swap's seam */
    stopAfterDeleting: async (role: "staged" | "aside", at: Partial<Record<keyof SwapHooks, () => Promise<void>>> = {}) => {
      const native = createProjectionEnginePorts(input.checkout);
      deletion.stopsAfter = role;
      await expect(startProjection({ ...input, ports: () => ({ ...native,
        writer: async () => ({ ...await native.writer(), processInstance: "second-stopped-writer" }),
        hooks: Object.fromEntries(Object.entries(at).map(([seam, act]) => [seam, async (each: string) => { if (each === path) await act(); }])) }) })).rejects.toBeInstanceOf(Stop);
      expect(deletion.stopsAfter).toBeNull();
    },
    /** run one command that stops once the new version is in place, before it deletes the file it staged that version in */
    stopBeforeDeletingStaged: async () => {
      const native = createProjectionEnginePorts(input.checkout);
      deletion.stopsBefore = "staged";
      await expect(startProjection({ ...input, ports: () => ({ ...native,
        writer: async () => ({ ...await native.writer(), processInstance: "stopped-writer" }) }) })).rejects.toBeInstanceOf(Stop);
      expect(await readFile(file, "utf8")).toContain("incoming side");
    },
    edit,
    /** save as an editor does that writes a new file over the old one */
    replace: async (content: string) => {
      const bytes = kind.endsWith("attachment") ? content : renderStampedFile({ content, stamp: (await entry()).base.blob });
      await writeFile(join(h.f.root, "editor.tmp"), bytes);
      await rename(join(h.f.root, "editor.tmp"), file);
    },
    /** settle the conflict in the file by hand, which an archived file is opened for first */
    settle: async (content: string) => {
      if (kind.startsWith("archived")) expect((await projectionCommand(input, ["edit", file])).result).toMatchObject({ status: "ok" });
      await edit(content);
    },
    dropStaged: async () => {
      const local = join(h.f.root, ".arc/system/.local"), staged = (await readdir(local, { recursive: true })).filter(each => each.endsWith(".staged"));
      expect(staged).toHaveLength(1);
      for (const each of staged) await rm(join(local, each));
    },
    expectDrawn: async (content: string) => {
      expect(await stored()).toMatchObject({ content, conflicts: [expect.anything()] });
      expect((await readFile(file, "utf8")).match(/<<<<<<<[^]*incoming side/gu)).toHaveLength(1);
      expect(await entry()).toMatchObject({ pending: false, markers: { sets: [expect.anything()] } });
    } };
}

describe.each(["Markdown file", "attachment", "archived Markdown file", "archived attachment"] as const)("a conflict that a stopped command never drew, in the %s", kind => {
  describe.each([["left as it was", STORED], ["edited since", EDITED]] as const)("with the file %s", (_, content) => {
    it.each(["next command", "arc save", "rebuild", "next command of the same process"])("is drawn by the %s, with any edit kept", async route => {
      const h = await conflictedFile(kind);
      await h.stop("afterRecheck", route !== "next command of the same process");
      if (content === EDITED) await h.edit(EDITED);
      if (route === "arc save") expect((await projectionCommand(h.input, ["save"])).result).toMatchObject({ status: "ok" });
      else await h.command(route === "rebuild" ? { rebuildProjection: true } : {});
      await h.command();
      await h.expectDrawn(content);
      // a copy's record outlives the command that made it only while that process runs
      if (route !== "next command of the same process") expect((await h.entry()).copies).toEqual([]);
    });
  });

  it.each(["afterRecheck", "afterMove"] as const)("stays open where the file was saved with a line that looks like a marker after a stop at %s, and is drawn once the line is gone", async seam => {
    const h = await conflictedFile(kind);
    await h.stop(seam); await h.replace(`${STORED}Summary\n=======\n`);
    await h.command();
    expect(await h.stored()).toMatchObject({ content: STORED, conflicts: [expect.anything()] });
    // an archived file edited without `arc edit` is left as it is, with nothing read from it to refuse
    expect(await h.entry()).toMatchObject({ unshown: [expect.anything()],
      refused: kind.startsWith("archived") ? null : { reason: expect.stringContaining("marker-malformed") } });
    await h.replace(EDITED);
    await h.command(); await h.command();
    await h.expectDrawn(EDITED);
  });

  it("is drawn though a later save was given the identity of the version that never reached the path", async () => {
    const h = await conflictedFile(kind), spare = join(h.input.checkout, "spare");
    await h.stop("afterRecheck");
    // a second name keeps the staged file's inode for the file that a file system could give it to
    const local = join(h.input.checkout, ".arc/system/.local"), staged = (await readdir(local, { recursive: true })).filter(each => each.endsWith(".staged"));
    expect(staged).toHaveLength(1);
    await link(join(local, staged[0] ?? ""), spare);
    await h.replace(`${STORED}Summary\n=======\n`);
    await h.command();
    await chmod(spare, 0o644);
    await writeFile(spare, kind.endsWith("attachment") ? EDITED : renderStampedFile({ content: EDITED, stamp: (await h.entry()).base.blob }));
    await rename(spare, h.file);
    await h.command(); await h.command();
    await h.expectDrawn(EDITED);
  });

  it("is drawn though the new version the stopped command had ready is gone", async () => {
    const h = await conflictedFile(kind);
    await h.stop("afterRecheck"); await h.dropStaged();
    await h.command();
    await h.expectDrawn(STORED);
  });

  it.each([["left as it was", STORED], ["edited since", EDITED]] as const)("is drawn after a second stop, with the file %s", async (_, content) => {
    const h = await conflictedFile(kind);
    await h.stop("afterRecheck");
    if (content === EDITED) await h.edit(EDITED);
    await h.stopAfterDeleting("staged");
    await h.command(); await h.command();
    await h.expectDrawn(content);
  });

  it("is drawn after a stop with the file moved aside, whether or not a save puts it back", async () => {
    const h = await conflictedFile(kind);
    await h.stop("afterMove");
    await h.command(); await h.command();
    await h.expectDrawn(STORED);
  });

  it("is drawn when a save puts the file back after a stop that had moved it aside", async () => {
    const h = await conflictedFile(kind);
    await h.stop("afterMove"); await h.replace(EDITED);
    await h.command(); await h.command();
    await h.expectDrawn(EDITED);
  });

  it("is drawn when a save beats the new version to the path and the command stops there", async () => {
    const h = await conflictedFile(kind);
    await h.stopAfterDeleting("staged", { afterMove: () => h.replace(EDITED) });
    await h.command(); await h.command();
    await h.expectDrawn(EDITED);
  });

  it.each(["afterRecheck", "afterMove"] as const)("is drawn once a link that replaced the file's folder after a stop at %s is gone", async seam => {
    const h = await conflictedFile(kind), folder = dirname(h.file), elsewhere = join(h.input.checkout, "elsewhere");
    await h.stop(seam); await h.replace(EDITED);
    await rename(folder, elsewhere); await symlink(elsewhere, folder, "junction");
    await startProjection(h.input); await endProjection(h.input);
    expect(await h.stored()).toMatchObject({ content: STORED, conflicts: [expect.anything()] });
    await rm(folder); await rename(elsewhere, folder);
    await h.command(); await h.command();
    await h.expectDrawn(EDITED);
  });

  it.each(["a link to it", "a regular file", "a regular file above it"])("is drawn though %s took the place of the folder where the new version waits", async standsIn => {
    const h = await conflictedFile(kind), aside = join(h.input.checkout, asideFolderOf(h.path)), elsewhere = join(h.input.checkout, "elsewhere");
    const folder = standsIn === "a regular file above it" ? dirname(aside) : aside;
    await h.stop("afterRecheck"); await h.edit(EDITED);
    await rename(folder, elsewhere);
    if (standsIn === "a link to it") await symlink(elsewhere, folder, "junction"); else await writeFile(folder, "not a folder\n");
    // a file there also stops a command that has a version to lay in that folder
    await startProjection(h.input).then(() => endProjection(h.input), (error: NodeJS.ErrnoException) => { expect(error.code).toMatch(/EEXIST|ENOTDIR/u); });
    expect(await h.stored()).toMatchObject({ conflicts: [expect.anything()] });
    await rm(folder);
    await h.command(); await h.command();
    await h.expectDrawn(EDITED);
  });

  it.each(["the aside folder", "the file's own folder"])("is drawn after a command that ran without the ignore rule for %s", async which => {
    const h = await conflictedFile(kind), exclude = join(h.input.checkout, ".git/info/exclude"), rules = await readFile(exclude, "utf8");
    await h.stop("afterRecheck"); await h.edit(EDITED);
    const missing = which === "the aside folder" ? ".arc/system/.local/" : `.arc/${h.path.split("/")[1]}/`;
    expect(rules).toContain(missing);
    await writeFile(exclude, rules.replace(`${missing}\n`, ""));
    await startProjection(h.input); await endProjection(h.input);
    expect(await h.stored()).toMatchObject({ conflicts: [expect.anything()] });
    await writeFile(exclude, rules);
    await h.command(); await h.command();
    await h.expectDrawn(EDITED);
  });

  it("stays open when the checkout is removed, which waits for a clash with an edit to be settled", async () => {
    const h = await conflictedFile(kind), context = { store: h.input.store, identity: SlugSchema.parse("andrew") };
    await h.stop("afterRecheck"); await h.edit(EDITED);
    beginProjectionCommand();
    expect(await checkProjectionRemoval(h.input.checkout, context)).toMatchObject({ kind: "would-refuse" });
    expect(await persistProjectionRemoval(h.input.checkout, context)).toMatchObject({ kind: "refused", remedy: { text: expect.stringContaining(h.path) } });
    expect(await h.stored()).toMatchObject({ conflicts: [expect.anything()] });
    beginProjectionCommand();
    await h.command();
    await h.expectDrawn(EDITED);
    await h.settle("opening\nboth sides\nclosing\n");
    beginProjectionCommand();
    expect(await checkProjectionRemoval(h.input.checkout, context)).toEqual({ kind: "passes" });
    expect(await persistProjectionRemoval(h.input.checkout, context)).toEqual({ kind: "persisted" });
    expect(await h.stored()).toMatchObject({ content: "opening\nboth sides\nclosing\n", conflicts: [] });
  });

  it("stays open when the checkout is removed with the file left as it was", async () => {
    const h = await conflictedFile(kind), context = { store: h.input.store, identity: SlugSchema.parse("andrew") }, before = await h.stored();
    await h.stop("afterRecheck");
    beginProjectionCommand();
    expect(await checkProjectionRemoval(h.input.checkout, context)).toEqual({ kind: "passes" });
    expect(await persistProjectionRemoval(h.input.checkout, context)).toEqual({ kind: "persisted" });
    expect(await h.stored()).toEqual(before);
  });

  it("closes once settled by hand when the stop came after the markers were in place, even by keeping the stored side", async () => {
    const h = await conflictedFile(kind);
    await h.stop("afterFirstCheck");
    expect(await readFile(h.file, "utf8")).toContain("incoming side");
    await h.settle(STORED);
    await h.command();
    expect(await h.stored()).toMatchObject({ content: STORED, conflicts: [] });
    expect(await h.entry()).toMatchObject({ pending: false, markers: null });
  });
});

describe.each(["Markdown file", "attachment"] as const)("a conflict settled by a save that replaced the drawn %s", kind => {
  it("closes after a save that landed in a replacement was refused and the drawn file was put back", async () => {
    const h = await conflictedFile(kind), native = createProjectionEnginePorts(h.input.checkout);
    await h.command();
    const { reference, version } = await h.stored();
    success(await h.input.store.write({ action: "put", reference, expected: version, content: `${STORED}a later line\n`, provenance: { verb: "save", lifecycleAction: "save" } }));
    const partly = (await readFile(h.file, "utf8")).replace(/^<{7}.*\n/mu, "");
    beginProjectionCommand();
    await startProjection({ ...h.input, ports: () => ({ ...native, hooks: { afterRecheck: async (at: string) => {
      if (at !== h.path) return;
      await writeFile(join(h.input.checkout, "editor.tmp"), partly); await rename(join(h.input.checkout, "editor.tmp"), h.file);
    } } }) });
    await endProjection(h.input);
    expect(await readFile(h.file, "utf8")).toBe(partly);
    expect(await h.entry()).toMatchObject({ refused: { reason: expect.stringContaining("marker-malformed") }, unshown: [] });
    await writeFile(join(h.input.checkout, "editor.tmp"), partly.replace(/^=======\nincoming side\n>{7}.*\n/mu, "")); await rename(join(h.input.checkout, "editor.tmp"), h.file);
    await h.command();
    // an attachment carries no stamp, so its save can wait for its base to be chosen
    expect((await h.stored()).conflicts).toHaveLength(kind === "attachment" ? 1 : 0);
    expect(await h.entry()).toMatchObject({ unshown: [] });
  });

  it("closes where the save that settles it lands just as a command replaces the file", async () => {
    const h = await conflictedFile(kind), native = createProjectionEnginePorts(h.input.checkout);
    await h.command();
    const { reference, version } = await h.stored();
    success(await h.input.store.write({ action: "put", reference, expected: version, content: `${STORED}a later line\n`, provenance: { verb: "save", lifecycleAction: "save" } }));
    // the save carries the stamp of the version its editor opened
    const settled = kind === "attachment" ? STORED : renderStampedFile({ content: STORED, stamp: (await h.entry()).base.blob });
    let landed = 0;
    beginProjectionCommand();
    await startProjection({ ...h.input, ports: () => ({ ...native, hooks: { afterRecheck: async (at: string) => {
      if (at !== h.path || landed++ > 0) return;
      await writeFile(join(h.input.checkout, "editor.tmp"), settled); await rename(join(h.input.checkout, "editor.tmp"), h.file);
    } } }) });
    await endProjection(h.input);
    await h.command();
    expect(landed).toBeGreaterThan(0);
    expect(await h.stored()).toMatchObject({ content: `${STORED}a later line\n`, conflicts: [] });
    expect(await readFile(h.file, "utf8")).not.toContain("incoming side");
  });

  it("closes when no command stopped, though an earlier save left one of its markers", async () => {
    const h = await conflictedFile(kind);
    await h.command();
    await h.replace(`${STORED}=======\n`);
    await h.command();
    expect(await h.entry()).toMatchObject({ refused: { reason: expect.stringContaining("marker-malformed") }, unshown: [] });
    await h.replace(STORED);
    await h.command();
    expect(await h.stored()).toMatchObject({ content: STORED, conflicts: [] });
  });

  // no write recorded that the new version was in place, and the file no longer is that version
  it.each(["the command stopped before deleting the version it had put in place", "the command stopped before its last write", "the next command stopped after deleting the moved file"])("is shown once more where %s", async where => {
    const h = await conflictedFile(kind);
    if (where.endsWith("in place")) { await h.stopBeforeDeletingStaged(); await h.replace(STORED); }
    else if (where.endsWith("last write")) { await h.stop("afterFirstCheck"); await h.replace(STORED); }
    else { await h.stop("afterFirstCheck"); await h.replace(STORED); await h.stopAfterDeleting("aside"); }
    await h.command(); await h.command();
    await h.expectDrawn(STORED);
    await h.settle(STORED);
    await h.command();
    expect(await h.stored()).toMatchObject({ content: STORED, conflicts: [] });
  });
});

it.each(["", ", though a link stood in place of its folder for one command"])("is drawn when a deleted file's rebuild stops and a save brings the file back%s", async linked => {
  const h = await conflictedFile("Markdown file"), folder = dirname(h.file), elsewhere = join(h.input.checkout, "elsewhere");
  await rm(h.file);
  await h.stop("beforeRebuildLink"); await h.replace(EDITED);
  if (linked !== "") {
    await rename(folder, elsewhere); await symlink(elsewhere, folder, "junction");
    await startProjection(h.input); await endProjection(h.input);
    await rm(folder); await rename(elsewhere, folder);
  }
  await h.command(); await h.command();
  await h.expectDrawn(EDITED);
});

it("stays open in a sibling checkout when its record moves to the archive before another checkout's command refreshes it", async () => {
  const h = await createFanOutFixture(directories, { kind: "work-item/notes", path: ".arc/active/current/notes-work-item-one.md" }), reference = h.h.record.reference;
  const write = async (content: string) => {
    const current = success(await h.h.store.read({ reference }));
    success(await h.h.store.write({ action: "put", reference, expected: current.version, content, provenance: { verb: "save", lifecycleAction: "save" } }));
  };
  const sibling = { store: h.h.store, checkout: h.sibling.checkout };
  await endProjection(h.input);
  await write(STORED);
  expect(await startProjection(sibling)).toMatchObject({ kind: "ready" });
  await endProjection(sibling);
  success(await h.h.store.write({ action: "put", reference, expected: h.h.record.version, content: INCOMING, provenance: { verb: "save", lifecycleAction: "save" } }));
  const path = Object.entries((await h.disk()).entries).find(([, entry]) => entry.kind === "record" && entry.reference.kind === "work-item/notes")?.[0] ?? "";
  await stopAt(sibling, path, "afterRecheck");
  const primary = success(await h.h.store.read({ reference: h.h.reference("work-item/meta") }));
  success(await h.h.store.write({ ...update(h.h, primary, primary.content.replace("`Active`", "`Shipped`").replace("`process-task-loop`", "[none]")),
    placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") }, provenance: { verb: "fixture", lifecycleAction: "archive" } }));
  expect(await startProjection(h.input)).toMatchObject({ kind: "ready" });
  success(await h.store.write({ action: "put", reference: h.h.reference("personal/document", "unrelated"), expected: null,
    content: "An unrelated note.\n", provenance: { verb: "save", lifecycleAction: "save" } }));
  await endProjection(h.input);
  await expect(readFile(join(h.sibling.checkout, path), "utf8")).rejects.toMatchObject({ code: "ENOENT" });
  expect(success(await h.h.store.read({ reference }))).toMatchObject({ content: STORED, conflicts: [expect.anything()] });
});

it("is drawn in a sibling checkout by a command run in another one", async () => {
  const h = await createFanOutFixture(directories), reference = h.h.record.reference;
  const write = async (content: string) => success(await h.h.store.write({ action: "put", reference, expected: h.h.record.version,
    content, provenance: { verb: "save", lifecycleAction: "save" } }));
  const sibling = { store: h.h.store, checkout: h.sibling.checkout };
  await endProjection(h.input);
  await write(STORED);
  expect(await startProjection(sibling)).toMatchObject({ kind: "ready" });
  await endProjection(sibling);
  await write(INCOMING);
  await stopAt(sibling, h.siblingPath, "afterRecheck");
  expect(await startProjection(h.input)).toMatchObject({ kind: "ready" });
  // an unrelated write's fan-out visits the sibling
  success(await h.store.write({ action: "put", reference: h.h.reference("personal/document", "unrelated"), expected: null,
    content: "An unrelated note.\n", provenance: { verb: "save", lifecycleAction: "save" } }));
  await endProjection(h.input);
  expect(success(await h.h.store.read({ reference }))).toMatchObject({ content: STORED, conflicts: [expect.anything()] });
  expect(await h.file()).toContain("incoming side");
});

describe.each(["Markdown file", "attachment"] as const)("a save that replaces a drawn %s and keeps its markers", kind => {
  const change = async (h: Awaited<ReturnType<typeof conflictedFile>>, edit: (drawn: string) => string) => {
    await writeFile(join(h.input.checkout, "editor.tmp"), edit(await readFile(h.file, "utf8")));
    await rename(join(h.input.checkout, "editor.tmp"), h.file);
  };
  const addLine = (h: Awaited<ReturnType<typeof conflictedFile>>) => change(h, drawn => `${drawn}an edit\n`);

  it("leaves the conflict open and the markers out of the record after a stop before the staged file was deleted", async () => {
    const h = await conflictedFile(kind);
    await h.stopBeforeDeletingStaged(); await addLine(h);
    await h.command(); await h.command();
    await h.expectDrawn(EDITED);
  });

  it.each(["the save took the opening line", "a link hid the file from a command before the save"])("leaves the markers of a rebuilt file out of the record where %s", async how => {
    const h = await conflictedFile(kind), folder = dirname(h.file), elsewhere = join(h.input.checkout, "elsewhere");
    await rm(h.file); await h.stopBeforeDeletingStaged();
    if (how.startsWith("a link")) {
      await rename(folder, elsewhere); await symlink(elsewhere, folder, "junction");
      await startProjection(h.input); await endProjection(h.input);
      await rm(folder); await rename(elsewhere, folder);
      await addLine(h);
    } else await change(h, drawn => drawn.replace(/^<{7}.*\n/mu, ""));
    await h.command(); await h.command();
    const { content, conflicts } = await h.stored();
    expect(conflicts).toEqual([expect.anything()]);
    expect(content).not.toMatch(/^(?:<{7}|={7}|>{7})/mu);
  });

  it("leaves the rest of its markers out of the record where the save took their opening line and the next command stopped after deleting the moved file", async () => {
    const h = await conflictedFile(kind);
    await h.stopBeforeDeletingStaged(); await change(h, drawn => drawn.replace(/^<{7}.*\n/mu, ""));
    await h.stopAfterDeleting("aside");
    await h.command(); await h.command();
    expect(await h.stored()).toMatchObject({ content: STORED, conflicts: [expect.anything()] });
  });

  it.each([["opening line", /^<{7}.*\n/mu], ["opening line and separator", /^(?:<{7}.*|={7})\n/gmu], ["opening and closing lines", /^[<>]{7}.*\n/gmu]] as const)(
    "leaves the conflict open and the rest of its markers out of the record where the save removed their %s", async (_, removed) => {
      const h = await conflictedFile(kind);
      await h.stopBeforeDeletingStaged(); await change(h, drawn => drawn.replace(removed, ""));
      await h.command(); await h.command();
      const { content, conflicts } = await h.stored();
      expect(conflicts).toEqual([expect.anything()]);
      expect(content).not.toMatch(/^(?:<{7}|={7}|>{7})/mu);
    });

  it.each(["in place", "over it"])("leaves the conflict open and the markers out of the record where a link hides the file from a command and the save was %s", async how => {
    const h = await conflictedFile(kind), folder = dirname(h.file), elsewhere = join(h.input.checkout, "elsewhere");
    await h.stopBeforeDeletingStaged();
    if (how === "over it") await addLine(h);
    else { await chmod(h.file, 0o644); await writeFile(h.file, `${await readFile(h.file, "utf8")}an edit\n`); }
    await rename(folder, elsewhere); await symlink(elsewhere, folder, "junction");
    await startProjection(h.input); await endProjection(h.input);
    await rm(folder); await rename(elsewhere, folder);
    await h.command(); await h.command();
    await h.expectDrawn(EDITED);
  });

  it("leaves the conflict open and the markers out of the record where it had just been drawn again with longer ones", async () => {
    const h = await conflictedFile(kind), content = `${STORED}Long\n=========\n`;
    await h.command();
    const { reference, version } = await h.stored();
    success(await h.input.store.write({ action: "put", reference, expected: version, content, provenance: { verb: "save", lifecycleAction: "save" } }));
    await h.stopBeforeDeletingStaged();
    await change(h, drawn => `${drawn.replace(/^<!-- arc-resolve-by-hand.*\n/mu, "")}an edit\n`);
    await h.command(); await h.command();
    // an attachment's edit can wait in the file for its base to be chosen, since it carries no stamp
    const record = await h.stored();
    expect(record.conflicts).toEqual([expect.anything()]);
    expect(record.content.replace("an edit\n", "")).toBe(content);
    expect(await readFile(h.file, "utf8")).toContain("an edit\n");
  });

  it("leaves the markers of an older, shorter drawing out of the record where a save put it back after a stop", async () => {
    const h = await conflictedFile(kind), [unseen] = (await h.stored()).conflicts;
    const lengthen = async (line: string) => {
      const { reference, version } = await h.stored();
      success(await h.input.store.write({ action: "put", reference, expected: version, content: `${STORED}Long\n${line}\n`, provenance: { verb: "save", lifecycleAction: "save" } }));
    };
    await lengthen("=".repeat(9)); await h.command();
    const older = await readFile(h.file, "utf8");
    expect(older).toMatch(/^<{13} /mu);
    await lengthen("=".repeat(13)); await h.stop("afterMove");
    const put = async (text: string) => { await writeFile(join(h.input.checkout, "editor.tmp"), text); await rename(join(h.input.checkout, "editor.tmp"), h.file); };
    await put(older.replace("opening\n", "opening\nan edit\n")); await h.command();
    await change(h, text => text.replace(/^<!-- arc-resolve-by-hand.*\n/gmu, ""));
    await h.command(); await h.command();
    const { content, conflicts } = await h.stored();
    expect(conflicts).toContainEqual(unseen);
    expect(content).not.toMatch(/^(?:<{7,}|>{7,}|={17})/mu);
  });

  it("leaves the markers out of the record where the conflict was closed elsewhere and the version without them never reached the path", async () => {
    const h = await conflictedFile(kind);
    await h.command();
    const { reference, version, conflicts } = await h.stored();
    success(await h.input.store.write({ action: "put", reference, expected: version, content: `${STORED}closed\n`, resolves: conflicts, provenance: { verb: "save", lifecycleAction: "save" } }));
    await h.stop("afterRecheck"); await addLine(h);
    await h.command(); await h.command();
    expect((await h.stored()).content).not.toMatch(/^(?:<{7}|={7}|>{7})/mu);
  });

  it("leaves the markers out of the record where a regular file hides whether a later version waits", async () => {
    const h = await conflictedFile(kind), folder = join(h.input.checkout, asideFolderOf(h.path)), exclude = join(h.input.checkout, ".git/info/exclude");
    const rules = await readFile(exclude, "utf8");
    await h.command();
    const { reference, version } = await h.stored();
    success(await h.input.store.write({ action: "put", reference, expected: version, content: `${STORED}a later line\n`, provenance: { verb: "save", lifecycleAction: "save" } }));
    await writeFile(exclude, rules.replace(`.arc/${h.path.split("/")[1]}/\n`, ""));
    await startProjection(h.input); await endProjection(h.input);
    await writeFile(exclude, rules);
    expect(await h.entry()).toMatchObject({ pending: true, copies: [], markers: { sets: [expect.anything()] } });
    await addLine(h); await mkdir(dirname(folder), { recursive: true }); await writeFile(folder, "not a folder\n");
    await startProjection(h.input).then(() => endProjection(h.input), (error: NodeJS.ErrnoException) => { expect(error.code).toMatch(/EEXIST|ENOTDIR/u); });
    await rm(folder);
    await h.command(); await h.command();
    expect((await h.stored()).content).toBe(`${STORED}a later line\n`);
  });
});

it("starts though a regular file stands where a waiting file's copies would go", async () => {
  const h = await conflictedFile("Markdown file"), folder = join(h.input.checkout, asideFolderOf(h.path)), exclude = join(h.input.checkout, ".git/info/exclude");
  const rules = await readFile(exclude, "utf8");
  await writeFile(exclude, rules.replace(`.arc/${h.path.split("/")[1]}/\n`, ""));
  await startProjection(h.input); await endProjection(h.input);
  await rm(folder, { recursive: true, force: true }); await mkdir(dirname(folder), { recursive: true }); await writeFile(folder, "not a folder\n");
  await writeFile(join(h.input.checkout, "editor.tmp"), await readFile(h.file)); await rename(join(h.input.checkout, "editor.tmp"), h.file);
  expect(await h.entry()).toMatchObject({ pending: true });
  await h.command();
});

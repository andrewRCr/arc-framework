/** a conflict stays open, and is drawn, when a command stops before the file that would show it is in place */
import { chmod, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createAdoptionFixture } from "../../../helpers/store/projection/adoption-fixture.js";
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
beforeEach(() => { beginProjectionCommand(); });
afterEach(async () => { beginProjectionCommand(); await removeGitBackedDirs(directories.splice(0)); });

class Stop extends Error {}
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
    edit,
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

  it("is drawn though the new version the stopped command had ready is gone", async () => {
    const h = await conflictedFile(kind);
    await h.stop("afterRecheck"); await h.dropStaged();
    await h.command();
    await h.expectDrawn(STORED);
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

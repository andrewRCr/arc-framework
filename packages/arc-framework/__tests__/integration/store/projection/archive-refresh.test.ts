/** a refresh keeps an archived file's unopened edit out of the store unless the file's own record changed */
import { chmod, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { createAdoptionFixture } from "../../../helpers/store/projection/adoption-fixture.js";
import { projectionCommand } from "../../../helpers/store/projection/command.js";
import { removeGitBackedDirs } from "../../../helpers/temp-repo.js";
import { seed, success, update } from "../../../helpers/store/suite-tools.js";
import { ArchiveQuarterSchema } from "../../../../src/lib/kernel/index.js";
import { recordReferences } from "../../../../src/lib/store/identity.js";
import { startProjection, endProjection } from "../../../../src/lib/store/projection/engine.js";
import { readProjectionIndex } from "../../../../src/lib/store/projection/index-file.js";
import { createProjectionReporter } from "../../../../src/lib/store/projection/report.js";
import { renderStampedFile } from "../../../../src/lib/store/projection/stamp.js";

const directories: string[] = [];
afterEach(async () => { await removeGitBackedDirs(directories.splice(0)); });

type Kind = "attachment" | "Markdown file" | "conflicted file";

/** an archived item with one laid file beside its metadata, or a local file where that one arrives, and an edit to it ready to write */
async function archivedFile(kind: Kind, owner = "andrew", local?: string) {
  const h = await createAdoptionFixture({ owner, placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } });
  directories.push(h.f.root);
  const input = { store: h.f.store, checkout: h.f.root }, item = h.primary.reference.owner;
  const reference = kind === "attachment" ? recordReferences["work-item/companion"](item, "data.txt") : recordReferences["work-item/notes"](item);
  const path = `${h.folder}/${kind === "attachment" ? "data.txt" : "notes-alpha.md"}`, file = join(h.f.root, path);
  if (local !== undefined) await writeFile(file, local);
  const seeded = await seed(h.f, reference, "opening\nbase\nclosing\n");
  if (kind === "conflicted file") {
    success(await h.f.store.write(update(h.f, seeded, "opening\nstored side\nclosing\n")));
    success(await h.f.store.write(update(h.f, seeded, "opening\nincoming side\nclosing\n")));
  }
  const command = async (options: { rebuildProjection?: true } = {}) => {
    expect(await startProjection({ ...input, ...options })).toMatchObject({ kind: "ready" });
    await endProjection(input);
    let output = "";
    createProjectionReporter(input.store, text => { output += text; })();
    return output;
  };
  const entry = async () => {
    const disk = await readProjectionIndex(h.projected.location, true, { groups: "all" });
    const found = disk.kind === "index" ? disk.index.entries[path] : undefined;
    if (found?.kind !== "record") throw new Error("Missing archived entry");
    return found;
  };
  await command();
  const laid = await entry(), text = await readFile(file, "utf8");
  const corrected = "opening\na correction\nclosing\n";
  const edited = kind === "attachment" ? corrected : kind === "Markdown file" ? renderStampedFile({ content: corrected, stamp: laid.base.blob })
    : text.replace(/<<<<<<<[\s\S]*>>>>>>>[^\n]*\n/u, "a correction\n");
  return { f: h.f, input, path, file, laid, text, corrected, edited, command, entry,
    stored: async () => success(await h.f.store.read({ reference })),
    edit: async () => { await chmod(file, 0o644); await writeFile(file, edited); },
    changeStored: async (content: string) => { success(await h.f.store.write(update(h.f, seeded, content))); },
    changeItem: async () => { success(await h.f.store.write(update(h.f, h.primary,
      h.primary.content.replace("- **Next Action:** —", "- **Next Action:** A stored change.")))); } };
}

/** run one command while the checkout's ignore rule for archived files is missing */
async function withoutIgnoreRule(checkout: string, run: () => Promise<unknown>): Promise<void> {
  const excludes = join(checkout, ".git/info/exclude"), rules = await readFile(excludes, "utf8");
  expect(rules).toContain(".arc/completed/\n");
  await writeFile(excludes, rules.replace(".arc/completed/\n", ""));
  try { await run(); } finally { await writeFile(excludes, rules); }
}

describe.each(["attachment", "Markdown file", "conflicted file"] as const)("an unopened edit to an archived %s", kind => {
  it.each(["refresh", "refresh after one that met a missing ignore rule", "rebuild after a refresh that met a missing ignore rule"])(
    "is left alone by a %s when only its item's main record changed, and lands once opened", async route => {
      const h = await archivedFile(kind), before = await h.stored();
      await h.edit(); await h.changeItem();
      if (route !== "refresh") await withoutIgnoreRule(h.input.checkout, h.command);
      const said = await h.command(route.startsWith("rebuild") ? { rebuildProjection: true } : {});
      expect(await h.stored()).toEqual(before);
      expect(await readFile(h.file, "utf8")).toBe(h.edited);
      expect(said).toContain(`Run arc edit ${h.path} then arc save`);
      if (route === "refresh") expect(await h.entry()).toEqual(h.laid);
      expect((await projectionCommand(h.input, ["edit", h.file])).result).toMatchObject({ status: "ok" });
      expect((await projectionCommand(h.input, ["save"])).result).toMatchObject({ status: "ok" });
      expect(await h.stored()).toMatchObject({ content: h.corrected, conflicts: [] });
      expect(await h.command()).toBe("");
    });
});

it("clears an archived file left pending once its laid text is put back", async () => {
  const h = await archivedFile("Markdown file");
  await h.edit(); await h.changeItem();
  await withoutIgnoreRule(h.input.checkout, h.command);
  expect(await h.command()).toContain(`arc edit ${h.path}`);
  await writeFile(h.file, h.text);
  expect(await h.command()).toBe("");
  expect(await h.entry()).toMatchObject({ pending: false, refused: null });
});

it.each(["opened", "removed"])("keeps a file found where an archived attachment arrives out of the store until it is %s", async remedy => {
  const h = await archivedFile("attachment", "andrew", "a local file\n"), stored = await h.stored();
  expect(stored.content).toBe("opening\nbase\nclosing\n");
  expect(await h.command()).toContain(`Run arc edit ${h.path} then arc save`);
  expect(await h.stored()).toEqual(stored);
  expect(await readFile(h.file, "utf8")).toBe("a local file\n");
  if (remedy === "opened") {
    expect((await projectionCommand(h.input, ["edit", h.file])).result).toMatchObject({ status: "ok" });
    expect((await projectionCommand(h.input, ["save"])).result).toMatchObject({ status: "ok" });
  } else {
    await rm(h.file);
    await h.command();
  }
  const content = remedy === "opened" ? "a local file\n" : stored.content;
  expect(await h.stored()).toMatchObject({ content });
  expect(await readFile(h.file, "utf8")).toBe(content);
  expect(await h.command()).toBe("");
});

it("merges an unopened archive edit with a change to the file's own record", async () => {
  const h = await archivedFile("Markdown file");
  await chmod(h.file, 0o644);
  await writeFile(h.file, renderStampedFile({ content: "a local opening\nbase\nclosing\n", stamp: h.laid.base.blob }));
  await h.changeStored("opening\nbase\na stored closing\n"); await h.changeItem();
  await h.command();
  expect(await h.stored()).toMatchObject({ content: "a local opening\nbase\na stored closing\n", conflicts: [] });
});

it.each([["attachment", "andrew"], ["Markdown file", "andrew"], ["conflicted file", "andrew"], ["attachment", "riley"]] as const)(
  "has one sync warn once about an unopened edit to an archived %s of %s's, in its refresh and its archive check alike", async (kind, owner) => {
    const h = await archivedFile(kind, owner), before = await h.stored();
    await h.edit(); await h.changeItem();
    const { diagnostics } = await projectionCommand(h.input, ["sync"]);
    expect(diagnostics.split(`projection: ${h.path}: `)).toHaveLength(2);
    expect(diagnostics).toContain(owner === "andrew" ? `Run arc edit ${h.path}` : owner);
    expect(await h.stored()).toEqual(before);
    expect(await readFile(h.file, "utf8")).toBe(h.edited);
  });

it("names the owner of another person's archived file edited without opening it", async () => {
  const h = await archivedFile("Markdown file", "bob"), before = await h.stored();
  await h.edit(); await h.changeItem();
  const said = await h.command();
  expect(said).toContain("bob");
  expect(said).not.toContain("arc edit");
  expect(await h.stored()).toEqual(before);
  expect(await readFile(h.file, "utf8")).toBe(h.edited);
  expect(await h.entry()).toEqual(h.laid);
});

/** `arc save`, whatever its outcome, reports only the rebuild marks it leaves selectable after a rebuild with no usable index. */
import { timeStoreSetup } from "../helpers/store/profile-timing.js";
import { readFile, rename, symlink, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import type { Store } from "../../src/lib/store/contract.js";
import type { SwapHooks } from "../../src/lib/store/projection/swap.js";
import { createAdoptionFixture } from "../helpers/store/projection/adoption-fixture.js";
import { dispatchRegisteredCli } from "../helpers/registered-cli.js";
import { readProjectionIndex } from "../../src/lib/store/projection/index-file.js";
import { withProjectionLock, type ProjectionLockResult } from "../../src/lib/store/projection/lock.js";
import type { ProjectionLocation } from "../../src/lib/store/projection/location.js";
import { createRefusingStore } from "../helpers/store/projection/refusing-store.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import { RecordReferenceSchema } from "../../src/lib/store/index.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { seed } from "../helpers/store/suite-tools.js";

const binding = vi.hoisted(() => ({ store: null as Store | null, hooks: undefined as SwapHooks | undefined, maxWaitMs: undefined as number | undefined }));
vi.mock("../../src/lib/store/create.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/create.js")>();
  return { ...original, createStore: (...args: Parameters<typeof original.createStore>) => binding.store ?? original.createStore(...args) };
});
vi.mock("../../src/lib/store/projection/engine-ports.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/projection/engine-ports.js")>();
  return { ...original, createProjectionEnginePorts: (...args: Parameters<typeof original.createProjectionEnginePorts>) =>
    ({ ...original.createProjectionEnginePorts(...args), hooks: binding.hooks, ...(binding.maxWaitMs === undefined ? {} : { maxWaitMs: binding.maxWaitMs }) }) };
});

async function run(argv: string[], store: Store, checkout: string, hooks?: SwapHooks, configure?: Parameters<typeof dispatchRegisteredCli>[1]) {
  const cwd = process.cwd(), exitCode = process.exitCode;
  let stdout = "", stderr = "";
  const out = vi.spyOn(process.stdout, "write").mockImplementation(chunk => { stdout += String(chunk); return true; });
  const err = vi.spyOn(process.stderr, "write").mockImplementation(chunk => { stderr += String(chunk); return true; });
  try {
    binding.store = store; binding.hooks = hooks; process.chdir(checkout); process.exitCode = undefined;
    await dispatchRegisteredCli(argv, configure);
    return { result: JSON.parse(stdout) as unknown, stderr };
  } finally {
    binding.store = null; binding.hooks = undefined; out.mockRestore(); err.mockRestore();
    process.chdir(cwd); process.exitCode = exitCode;
  }
}

async function rebuiltFixture() {
  return timeStoreSetup(async () => {
    const { f, projected } = await createAdoptionFixture({ placement: { kind: "active" }, ownLayout: "nested" });
    const path = Object.keys(projected.index.entries)[0];
    if (path === undefined) throw new Error("No projected metadata");
    await unlink(join(projected.location.stateDir, "index"));
    return { f, projected, path };
  });
}

it("gives no rebuild notice when arc save clears every rebuild mark itself", async () => {
  const { f, projected, path } = await rebuiltFixture();
  const saved = await run(["save", "--json"], f.store, f.root);
  expect(saved.result).toMatchObject({ status: "ok" });
  expect(saved.stderr).not.toContain("rebuilt with none usable");
  const disk = await readProjectionIndex(projected.location, true, { groups: "all" });
  if (disk.kind !== "index") throw new Error("No rebuilt index");
  expect(disk.index.entries[path]).toMatchObject({ kind: "record", changed: false });
});

it("reports a rebuild mark arc save leaves selected, such as a file an editor re-created during the rebuild", async () => {
  const { f, projected, path } = await rebuiltFixture();
  const original = await readFile(join(f.root, path));
  let recreations = 0;
  const saved = await run(["save", "--json"], f.store, f.root, { afterMove: async moved => {
    if (moved !== path) return;
    recreations += 1;
    await writeFile(join(f.root, path), original, { flag: "wx" });
  } });
  expect(recreations).toBe(1);
  expect(saved.result).toMatchObject({ status: "ok" });
  const disk = await readProjectionIndex(projected.location, true, { groups: "all" });
  if (disk.kind !== "index") throw new Error("No rebuilt index");
  expect(disk.index.entries[path]).toMatchObject({ kind: "record", changed: true, pending: true });
  expect((await run(["selection", "--json", "--changed"], f.store, f.root)).result).toEqual({ paths: [path] });
  expect(saved.stderr).toContain("The projection index was rebuilt with none usable, so 1 Markdown file is marked changed");
});

const rebuildNotice = "The projection index was rebuilt with none usable, so 1 Markdown file is marked changed";

/** The rebuilt mark is still on disk and still selected, so the refused save has to have said why. */
async function expectMarkLeft(location: ProjectionLocation, store: Store, checkout: string, path: string, stderr: string) {
  const disk = await readProjectionIndex(location, true, { groups: "all" });
  if (disk.kind !== "index") throw new Error("No rebuilt index");
  expect(disk.index.entries[path]).toMatchObject({ kind: "record", changed: true });
  expect((await run(["selection", "--json", "--changed"], store, checkout)).result).toEqual({ paths: [path] });
  expect(stderr).toContain(rebuildNotice);
}

it("reports the rebuild marks a save left when its --resolve request is refused", async () => {
  const { f, projected, path } = await rebuiltFixture();
  const saved = await run(["save", "--json", "--resolve", "work-item/work-item/alpha/missing"], f.store, f.root);
  expect(saved.result).toMatchObject({ status: "refused", refusal: { code: "resolution-refused" } });
  await expectMarkLeft(projected.location, f.store, f.root, path, saved.stderr);
});

it("reports the rebuild marks a save left when the store refuses its version", async () => {
  const { f, projected, path } = await rebuiltFixture();
  const { store, refuse } = createRefusingStore(f.store);
  const saved = await run(["save", "--json"], store, f.root, undefined, program => {
    program.hook("preAction", () => {
      refuse("version", { code: "namespace-corrupt", class: "terminal", namespace: "shared",
        condition: "Synthetic version refusal.", remedy: { text: "Remove the test fault." } });
    });
  });
  expect(saved.result).toMatchObject({ status: "refused", refusal: { code: "namespace-corrupt" } });
  await expectMarkLeft(projected.location, f.store, f.root, path, saved.stderr);
});

it("reports the rebuild marks a save left when another process holds the projection lock", async () => {
  const { f, projected, path } = await rebuiltFixture();
  let release = (): void => {};
  let holding: Promise<ProjectionLockResult<void>> | undefined;
  let saved: Awaited<ReturnType<typeof run>>;
  binding.maxWaitMs = 100;
  try {
    saved = await run(["save", "--json"], f.store, f.root, undefined, program => {
      program.hook("preAction", async () => {
        let acquired = (): void => {};
        const entered = new Promise<void>(resolve => { acquired = resolve; });
        holding = withProjectionLock(projected.location, async () => {
          acquired();
          await new Promise<void>(resolve => { release = resolve; });
        });
        await entered;
      });
    });
  } finally { binding.maxWaitMs = undefined; release(); await holding; }
  expect(saved.result).toMatchObject({ status: "refused", refusal: { code: "projection-skipped" } });
  await expectMarkLeft(projected.location, f.store, f.root, path, saved.stderr);
});

it("reports the rebuild marks a save left though an archive partition outside the selection is unreadable", async () => {
  const { f, projected, path } = await rebuiltFixture();
  const quarter = ArchiveQuarterSchema.parse("2026-q4");
  await seed(f, RecordReferenceSchema.parse({ kind: "work-item/meta", owner: { type: "work-item", name: "done" } }),
    makeMetaFixture("done", { state: "Shipped", currentWorkflow: null, workClass: "Light", priority: "P1", owner: "andrew" }),
    { kind: "completed", quarter });
  const saved = await run(["save", "--json", "--resolve", "work-item/work-item/alpha/missing"], f.store, f.root, undefined, program => {
    program.hook("preAction", async () => {
      const header = JSON.parse(await readFile(join(projected.location.stateDir, "index"), "utf8")) as { groups: Record<string, { name: string; unsettled: boolean }> };
      const archive = header.groups[`.arc/completed/${quarter}`];
      if (archive === undefined) throw new Error("No archive partition");
      expect(archive).toMatchObject({ unsettled: false });
      await writeFile(join(projected.location.stateDir, archive.name), "corrupted archive partition");
    });
  });
  expect(saved.result).toMatchObject({ status: "refused", refusal: { code: "resolution-refused" } });
  const disk = await readProjectionIndex(projected.location, true, { groups: "non-completed" });
  expect(disk).toMatchObject({ kind: "index", index: { entries: { [path]: { changed: true } } } });
  expect((await run(["selection", "--json", "--changed"], f.store, f.root)).result).toEqual({ paths: [path] });
  expect(saved.stderr).toContain(rebuildNotice);
});

it("leaves out a rebuild mark on a path that became a symbolic link during the save", async () => {
  const { f, projected, path } = await rebuiltFixture();
  const saved = await run(["save", "--json", "--resolve", "work-item/work-item/alpha/missing"], f.store, f.root, undefined, program => {
    program.hook("preAction", async () => {
      const file = join(f.root, path), original = join(f.root, "original.md");
      await rename(file, original);
      await symlink(original, file, "file");
    });
  });
  expect(saved.result).toMatchObject({ status: "refused", refusal: { code: "resolution-refused" } });
  const disk = await readProjectionIndex(projected.location, true, { groups: "non-completed" });
  expect(disk).toMatchObject({ kind: "index", index: { entries: { [path]: { changed: true } } } });
  expect((await run(["selection", "--json", "--changed"], f.store, f.root)).result).toEqual({ paths: [] });
  expect(saved.stderr).not.toContain("rebuilt with none usable");
});

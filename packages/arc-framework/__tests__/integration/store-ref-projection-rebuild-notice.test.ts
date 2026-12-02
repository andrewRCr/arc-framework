/** `arc save` reports only the rebuild marks it leaves selectable after a rebuild with no usable index. */
import { readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, vi } from "vitest";
import type { Store } from "../../src/lib/store/contract.js";
import type { SwapHooks } from "../../src/lib/store/projection/swap.js";
import { createAdoptionFixture } from "../helpers/store/projection/adoption-fixture.js";
import { dispatchRegisteredCli } from "../helpers/registered-cli.js";
import { readProjectionIndex } from "../../src/lib/store/projection/index-file.js";

const binding = vi.hoisted(() => ({ store: null as Store | null, hooks: undefined as SwapHooks | undefined }));
vi.mock("../../src/lib/store/create.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/create.js")>();
  return { ...original, createStore: (...args: Parameters<typeof original.createStore>) => binding.store ?? original.createStore(...args) };
});
vi.mock("../../src/lib/store/projection/engine-ports.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/projection/engine-ports.js")>();
  return { ...original, createProjectionEnginePorts: (...args: Parameters<typeof original.createProjectionEnginePorts>) =>
    ({ ...original.createProjectionEnginePorts(...args), hooks: binding.hooks }) };
});

async function run(argv: string[], store: Store, checkout: string, hooks?: SwapHooks) {
  const cwd = process.cwd(), exitCode = process.exitCode;
  let stdout = "", stderr = "";
  const out = vi.spyOn(process.stdout, "write").mockImplementation(chunk => { stdout += String(chunk); return true; });
  const err = vi.spyOn(process.stderr, "write").mockImplementation(chunk => { stderr += String(chunk); return true; });
  try {
    binding.store = store; binding.hooks = hooks; process.chdir(checkout); process.exitCode = undefined;
    await dispatchRegisteredCli(argv);
    return { result: JSON.parse(stdout) as unknown, stderr };
  } finally {
    binding.store = null; binding.hooks = undefined; out.mockRestore(); err.mockRestore();
    process.chdir(cwd); process.exitCode = exitCode;
  }
}

async function rebuiltFixture() {
  const { f, projected } = await createAdoptionFixture({ placement: { kind: "active" }, ownLayout: "nested" });
  const path = Object.keys(projected.index.entries)[0];
  if (path === undefined) throw new Error("No projected metadata");
  await unlink(join(projected.location.stateDir, "index"));
  return { f, projected, path };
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

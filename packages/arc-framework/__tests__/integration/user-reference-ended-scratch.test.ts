/** the reconcile command lists an ended design unit's scratch folder, and session entry leaves it out */
import { mkdir, readdir, rmdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import type { Store } from "../../src/lib/store/contract.js";
import { createTempRepo, cleanupTempDir, makeGitExec } from "../helpers/integration.js";
import { createLifecycleHarness } from "../helpers/store/lifecycle-harness.js";
import { dispatchRegisteredCli } from "../helpers/registered-cli.js";
import { createStoreSessionProbes } from "../../src/handlers/status/store-session.js";
import { timeLimit } from "../helpers/time-limit.js";
const binding = vi.hoisted(() => ({ store: null as Store | null }));
vi.mock("../../src/lib/store/create.js", async (importOriginal) => {
  const original = await importOriginal<typeof import("../../src/lib/store/create.js")>();
  return { ...original, createStore: (...args: Parameters<typeof original.createStore>) => binding.store ?? original.createStore(...args) };
});

it("lists an ended unit's scratch folder from the command and leaves it out of session entry", async () => {
  const cwd = await createTempRepo();
  onTestFinished(() => cleanupTempDir(cwd));
  const exec = makeGitExec(cwd);
  await exec("git", ["config", "arc.identity", "andrew"]);
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"), "branch.base: main\nbranch.protection: full\nsession.remote_sync: disabled\n");
  const h = createLifecycleHarness();
  await h.seedMeta("ended", { owner: "andrew", state: "Shipped", currentWorkflow: null });
  const root = join(cwd, ".arc/user/andrew/scratch/work-unit"), ended = join(root, "ended"), unknown = join(root, "unknown");
  for (const path of [ended, unknown]) await mkdir(path, { recursive: true });
  const probe = () => createStoreSessionProbes({ cwd, store: h.store, exec, identity: "andrew",
    readFrame: async () => null, readSettings: async () => ({}), readUserInbox: async () => "" }).userReferenceReconcile();
  const both = await probe();
  expect(both).toMatchObject({ status: "advisory", plan: { scratch: { advisories: [{ reason: "missing", path: unknown }] } } });
  expect(JSON.stringify(both)).not.toContain(ended);
  await rmdir(unknown);
  expect(await probe()).toMatchObject({ status: "clean", recommendedAction: "skip", plan: { scratch: { advisories: [] } } });
  const originalCwd = process.cwd(), originalExit = process.exitCode;
  let output = "";
  const stdout = vi.spyOn(process.stdout, "write").mockImplementation(chunk => { output += String(chunk); return true; });
  try {
    binding.store = h.store;
    process.chdir(cwd);
    process.exitCode = undefined;
    await dispatchRegisteredCli(["--no-input", "user", "reconcile-references", "--json"]);
    expect(JSON.parse(output)).toMatchObject({ status: "advisory", plan: { scratch: { advisories: [{ reason: "ended", path: ended }] } } });
    output = "";
    await dispatchRegisteredCli(["--no-input", "user", "reconcile-references"]);
    expect(output).toContain(`Design unit 'ended' has ended. Its scratch folder is kept at ${ended}.`);
    expect(output).not.toContain("Remove");
    expect(await readdir(root)).toEqual(["ended"]);
  } finally { binding.store = null; stdout.mockRestore(); process.chdir(originalCwd); process.exitCode = originalExit; }
}, timeLimit("derived43790ms"));

/** The seed is written only after the composing store snapshot has passed its final check. */
import { appendFile, mkdir, readFile, rename, unlink, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { expect, it, vi } from "vitest";
import { resolveCompactionSeedPath } from "../../src/lib/compaction-seed/emitter.js";
import type { GitExec } from "../../src/lib/git/exec.js";
import type { StoreHandle } from "../../src/lib/store/create.js";
import { moveReadStore } from "../helpers/store/move-read-store.js";
import { failOnSessionWrites } from "../helpers/store/read-only-session-handle.js";
import { readSessionCli, readSessionFixture } from "../helpers/store/read-session-cli.js";
import { prepareIntegration, removeLocalHistory } from "../helpers/store/session-review-fixture.js";
import { seed, success } from "../helpers/store/suite-tools.js";

const readOnlyHandle = failOnSessionWrites();

const binding = vi.hoisted(() => ({
  exec: undefined as ((exec: GitExec) => GitExec) | undefined,
  wrap: undefined as ((handle: StoreHandle) => StoreHandle) | undefined,
}));
vi.mock("../../src/lib/store/create.js", async importOriginal => {
  const original = await importOriginal<typeof import("../../src/lib/store/create.js")>();
  return { ...original, createStoreHandle: (ports: Parameters<typeof original.createStoreHandle>[0]) => {
    const handle = original.createStoreHandle({ ...ports, exec: binding.exec?.(ports.exec) ?? ports.exec });
    return readOnlyHandle(binding.wrap?.(handle) ?? handle);
  } };
});

const args = ["status", "--session-init", "--write-compaction-seed", "--json"];

async function fixture() {
  const f = await readSessionFixture();
  await appendFile(join(f.root, ".git", "info", "exclude"), "\n.arc-fixture/\n");
  const seedPath = resolveCompactionSeedPath({ cwd: f.root, identity: "test-user" });
  return { ...f, seedPath };
}

async function readSeed(path: string) {
  return JSON.parse(await readFile(path, "utf8"));
}

it("writes the version carried by the envelope after a busy keeper becomes available", async () => {
  const f = await fixture();
  await f.exec("git", ["config", "core.filesRefLockTimeout", "0"]);
  const lock = join(f.root, ".git", "refs", "arc", "tmp", "version.lock");
  let firstRefusal: string | undefined;
  binding.wrap = handle => ({ ...handle, store: { ...handle.store, version: async () => {
    if (firstRefusal !== undefined) return handle.store.version();
    await mkdir(dirname(lock), { recursive: true });
    await writeFile(lock, "", { flag: "wx" });
    try {
      const version = await handle.store.version();
      if (version.status === "refused") firstRefusal = version.refusal.code;
      return version;
    } finally {
      await unlink(lock);
    }
  } } });
  const output = await readSessionCli(f.root, args).finally(() => { binding.wrap = undefined; });
  expect(output.exitCode, output.stderr).toBe(0);
  expect(firstRefusal).toBe("lock-held");
  const envelope = JSON.parse(output.stdout);
  expect(envelope).toMatchObject({
    compactionSeedWrite: { status: "written" },
    derivedLocusState: { ok: true, value: { identityDiscovery: { errands: { asOf: expect.any(String) } } } },
  });
  expect(await readSeed(f.seedPath)).toMatchObject({ stateVersion: envelope.derivedLocusState.value.identityDiscovery.errands.asOf });
});

it("refuses a move found during version retention and writes a seed on rerun", async () => {
  const f = await fixture();
  let detected: string | undefined;
  binding.wrap = handle => ({ ...handle, store: { ...handle.store, version: async () => {
    if (detected !== undefined) return handle.store.version();
    success(await handle.store.read({ reference: f.reference("project-registry/identity") }));
    const directory = await moveReadStore(f.root, f.exec, "default");
    try {
      const version = await handle.store.version();
      if (version.status === "refused") detected = version.refusal.code;
      return version;
    } finally {
      await rename(directory, `${directory}-returned`);
    }
  } } });
  const output = await readSessionCli(f.root, args).finally(() => { binding.wrap = undefined; });
  expect(detected).toBe("store-moved");
  await expectRefusalAndRerun(f, output, "location");
});

async function expectRefusalAndRerun(f: Awaited<ReturnType<typeof fixture>>, output: Awaited<ReturnType<typeof readSessionCli>>,
  moved: "location" | "state") {
  expect.soft(output.exitCode).toBe(1);
  expect.soft(JSON.parse(output.stdout)).toMatchObject({ status: "refused", refusal: {
    code: "store-moved", condition: expect.stringContaining(`${moved} moved`), remedy: { text: "Run the command again." },
  } });
  await expect(readFile(f.seedPath, "utf8")).rejects.toMatchObject({ code: "ENOENT" });
  const rerun = await readSessionCli(f.root, args);
  expect(rerun.exitCode, rerun.stderr).toBe(0);
  expect(JSON.parse(rerun.stdout)).toMatchObject({ compactionSeedWrite: { status: "written" } });
  expect(await readSeed(f.seedPath)).toMatchObject({ stateVersion: expect.any(String) });
}

async function stageRemoteState(f: Awaited<ReturnType<typeof fixture>>) {
  const ref = "refs/arc/user/test-user/personal";
  const pending = "refs/pending/inbox";
  const inbox = f.reference("personal/inbox");
  await seed(f, inbox, "# User Inbox\n");
  await f.exec("git", ["push", "origin", `${ref}:${pending}`]);
  await f.exec("git", ["update-ref", "-d", ref]);
  const remote = (await f.exec("git", ["remote", "get-url", "origin"])).stdout.trim();
  const { stdout } = await f.exec("git", [`--git-dir=${remote}`, "rev-parse", pending]);
  return async () => { await f.exec("git", [`--git-dir=${remote}`, "update-ref", ref, stdout.trim()]); };
}

it.each(["state", "location"] as const)("refuses %s movement during a history pull before writing a seed", async moved => {
  const f = await fixture();
  await prepareIntegration(f);
  const history = await removeLocalHistory(f);
  const move = moved === "state" ? await stageRemoteState(f) : async () => {
    await moveReadStore(f.root, f.exec, "default");
  };
  let intercepted = false;
  binding.exec = exec => async (command, argv, options) => {
    if (!intercepted && argv.includes("fetch") && typeof options?.input === "string" && options.input.includes(history)) {
      intercepted = true;
      await move();
    }
    return exec(command, argv, options);
  };
  const output = await readSessionCli(f.root, args).finally(() => { binding.exec = undefined; });
  expect(intercepted).toBe(true);
  await expectRefusalAndRerun(f, output, moved);
});

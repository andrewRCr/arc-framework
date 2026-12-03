/** Workspace rename behavior against a real repository and notes lock. */
import { access, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import * as advisoryLock from "../../src/lib/advisory-lock.js";
import { getNotesLockPath } from "../../src/lib/user-sync/notes-lock.js";
import { runUserRenameWorkspace } from "../../src/lib/work-unit/rename-user-workspace.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";
import { cleanupTempDir, createTempRepo, makeCommit, makeGitExec } from "../helpers/integration.js";

const identity = "test-user";
const oldWuName = "old-name";
const newWuName = "new-name";
let cwd: string;
let source: string;
let destination: string;

useInRepoStoreForEach();
beforeEach(async () => {
  cwd = await createTempRepo();
  onTestFinished(() => cleanupTempDir(cwd));
  await makeCommit(cwd, "Initial code commit");
  source = join(cwd, ".arc", "user", identity, oldWuName);
  destination = join(cwd, ".arc", "user", identity, newWuName);
});

it("moves a workspace without writing a notes ref", async () => {
  const exec = makeGitExec(cwd);
  await mkdir(source, { recursive: true });
  await writeFile(join(source, "SESSION-NOTES.md"), "# Continuity\n", "utf8");

  const result = await runUserRenameWorkspace({ cwd, exec, identity, oldWuName, newWuName });

  const { stdout } = await exec("git", ["for-each-ref", "refs/notes/"]);
  expect(stdout).toBe("");
  expect(result).toEqual({ status: "moved" });
});

it("reports an already-moved workspace", async () => {
  const exec = makeGitExec(cwd);
  await mkdir(destination, { recursive: true });
  await writeFile(join(destination, "SESSION-NOTES.md"), "# Continuity\n", "utf8");

  await expect(runUserRenameWorkspace({ cwd, exec, identity, oldWuName, newWuName }))
    .resolves.toEqual({ status: "already-moved" });
});

it("reports an absent workspace", async () => {
  await expect(runUserRenameWorkspace({ cwd, exec: makeGitExec(cwd), identity, oldWuName, newWuName }))
    .resolves.toEqual({ status: "absent" });
});

it("waits for the notes lock before moving the workspace", async () => {
  const exec = makeGitExec(cwd);
  await mkdir(source, { recursive: true });
  await writeFile(join(source, "SESSION-NOTES.md"), "# Continuity\n", "utf8");
  const acquire = advisoryLock.acquireAdvisoryLock;
  const held = await acquire(await getNotesLockPath(exec, cwd, identity));
  let signalWaiting = () => {};
  const waiting = new Promise<void>((resolve) => { signalWaiting = resolve; });
  const spy = vi.spyOn(advisoryLock, "acquireAdvisoryLock").mockImplementation((path, options) =>
    acquire(path, { ...options, onWait: () => signalWaiting() }));
  const move = Promise.resolve().then(() => runUserRenameWorkspace({ cwd, exec, identity, oldWuName, newWuName }));

  try {
    await expect(Promise.race([waiting, move])).resolves.toBeUndefined();
    await expect(access(source)).resolves.toBeUndefined();
    await expect(access(destination)).rejects.toMatchObject({ code: "ENOENT" });
  } finally {
    spy.mockRestore();
    await advisoryLock.releaseAdvisoryLock(held);
    await move;
  }

  await expect(move).resolves.toMatchObject({ status: "moved" });
  await expect(access(source)).rejects.toMatchObject({ code: "ENOENT" });
  await expect(access(destination)).resolves.toBeUndefined();
});

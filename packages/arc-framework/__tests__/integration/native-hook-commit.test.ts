/** Native fixture commits keep process termination distinct from a completed hook verdict. */
import { existsSync } from "node:fs";
import { chmod, mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it, vi } from "vitest";
import { commitThroughManager } from "../fixtures/checks/hook-manager.js";
import { createTempRepoCore, removeGitBackedDirs } from "../helpers/temp-repo.js";
import { git } from "../e2e/helpers.js";
import { timeLimit, unscaledTimeLimit } from "../helpers/time-limit.js";
import { TestTimeLimitError } from "../helpers/test-time-limit-error.js";
import { expectedRejection } from "../helpers/expected-rejection.js";

const roots: string[] = [];
afterEach(async () => { await removeGitBackedDirs(roots.splice(0)); });

async function repository(script: string): Promise<string> {
  const root = await createTempRepoCore({ prefix: "arc-hook-termination-" });
  roots.push(root);
  await writeFile(join(root, "input.txt"), "candidate\n");
  await git(root, ["add", "input.txt"]);
  await mkdir(join(root, "hooks"));
  await git(root, ["config", "core.hooksPath", "hooks"]);
  await hook(root, script);
  return root;
}

async function hook(root: string, script: string): Promise<void> {
  const path = join(root, "hooks/pre-commit");
  const node = `'${process.execPath.replaceAll("'", "'\\''")}'`;
  await writeFile(path, `#!/bin/sh\nprintf 'hook diagnostic before termination\\n' >&2\nexec ${node} -e '${script}'\n`);
  await chmod(path, 0o755);
}

it("preserves a fixture timeout and hook diagnostics, then commits after repair", async () => {
  const root = await repository(
    'setTimeout(() => { require("node:fs").writeFileSync("hook-finished", ""); process.exit(1); }, 2000)');
  const commit = commitThroughManager(root, undefined, {}, [], {
    // eslint-disable-next-line arc/time-limit-class -- the case verifies that the two-second hook times out at this budget
    timeoutMs: unscaledTimeLimit(1000),
  });
  await expect(commit).rejects.toThrow(TestTimeLimitError);
  await expect(commit).rejects.toMatchObject({
    timedOut: true, stderr: expect.stringContaining("hook diagnostic before termination"),
    durationMs: expect.any(Number),
  });
  // the commit settles at its limit while the hook still runs, and a Windows hook keeps the repository busy until it ends
  await vi.waitFor(() => expect(existsSync(join(root, "hook-finished"))).toBe(true), { timeout: timeLimit("derived12975ms"), interval: 50 });
  await hook(root, "process.exit(0)");
  await expect(commitThroughManager(root)).resolves.toMatchObject({ exitCode: 0 });
  expect(await git(root, ["show", "HEAD:input.txt"])).toBe("candidate");
});

it.skipIf(process.platform === "win32")("preserves native signal termination instead of reporting a hook refusal", async () => {
  const root = await repository('process.kill(process.ppid, "SIGTERM")');
  expect(await expectedRejection(commitThroughManager(root))).toMatchObject({
    timedOut: false, signal: "SIGTERM", stderr: expect.stringContaining("hook diagnostic before termination"),
  });
});

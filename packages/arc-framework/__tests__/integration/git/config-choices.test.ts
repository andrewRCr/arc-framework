/** settings read from Git configuration alone, against real Git: what someone chose, what can't be used, and no tracked file */
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { readDiffCommand } from "../../../src/lib/config/diff-command.js";
import { readCommitInterlockChoice, readPushInterlockChoice } from "../../../src/lib/config/resolved-settings.js";
import type { GitExec } from "../../../src/lib/git/exec.js";
import { createExecaGitExec } from "../../../src/lib/git/process-executor.js";

async function repository() {
  const root = await mkdtemp(join(tmpdir(), "arc-config-choices-"));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  // the developer's own configuration must not reach the read
  const native = createExecaGitExec(undefined, { ...process.env, GIT_CONFIG_GLOBAL: join(root, "no-global"),
    GIT_CONFIG_NOSYSTEM: "1" });
  const exec: GitExec = (command, args, options) => native(command, args, { ...options, cwd: root });
  await exec("git", ["init", "--quiet"]);
  return { root, exec };
}

it.each([
  { key: "arc.commitInterlock", name: "commitInterlock", read: readCommitInterlockChoice },
  { key: "arc.pushInterlock", name: "pushInterlock", read: readPushInterlockChoice },
])("tells a chosen $key from an unset one and from each it cannot use", async ({ key, name, read }) => {
  const { root, exec } = await repository();
  await expect(read(exec)).resolves.toEqual({ state: "absent" });
  await exec("git", ["config", key, "manual"]);
  await expect(read(exec)).resolves.toEqual({ state: "chosen", value: "manual" });
  await exec("git", ["config", key, "sometimes"]);
  await expect(read(exec)).resolves.toMatchObject({ state: "withheld", cause: "invalid", reason: expect.stringContaining(key) });
  for (const empty of [`${name} =`, name]) {
    await writeFile(join(root, ".git", "config"), `[arc]\n\t${empty}\n`);
    await expect(read(exec)).resolves.toMatchObject({ state: "withheld", cause: "empty", reason: expect.stringContaining(key) });
  }
  await writeFile(join(root, ".git", "config"), "not a configuration line\n");
  await expect(read(exec)).resolves.toMatchObject({ state: "withheld", cause: "unreadable", reason: expect.stringContaining(key) });
});

it("takes the diff command from Git configuration and never from a tracked file", async () => {
  const { root, exec } = await repository();
  await mkdir(join(root, ".arc", "system"), { recursive: true });
  await writeFile(join(root, ".gitconfig"), "[arc]\n\tdiffCommand = planted {from} {to}\n");
  await exec("git", ["add", ".gitconfig"]);
  await exec("git", ["-c", "user.name=t", "-c", "user.email=t@example.test", "commit", "--quiet", "-m", "Share a Git configuration"]);
  await expect(readDiffCommand(exec)).resolves.toBeNull();
  await writeFile(join(root, ".arc", "system", "arc-config.yml"), "arc.diffCommand: planted {from} {to}\n");
  await exec("git", ["rm", "--quiet", ".gitconfig"]);
  await exec("git", ["add", ".arc"]);
  await exec("git", ["-c", "user.name=t", "-c", "user.email=t@example.test", "commit", "--quiet", "-m", "Share a project setting"]);
  await expect(readDiffCommand(exec)).resolves.toBeNull();

  await exec("git", ["config", "arc.diffCommand", "difft --range {from}..{to}"]);
  await expect(readDiffCommand(exec)).resolves.toBe("difft --range {from}..{to}");
});

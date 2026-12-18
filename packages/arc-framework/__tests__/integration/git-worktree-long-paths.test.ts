import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { createExecaGitExec } from "../../src/lib/git/process-executor.js";
import { sanitizeGitRepositoryEnvironment } from "../../src/lib/git/repository-environment.mjs";

// fixed lengths, so the result does not depend on how long a runner's temp folder is: a worktree root of exactly
// 200 characters, which a process can still use as its working directory, holding a file 284 characters from the drive
const ROOT_LENGTH = 200;
const DEEP_FILE = `deep/${"d".repeat(70)}/file.md`;
const WINDOWS_PATH_LIMIT = 260;
const onWindows = process.platform === "win32";

const bases: string[] = [];
afterEach(async () => {
  await Promise.all(bases.splice(0).map((base) => rm(base, { recursive: true, force: true })));
});

/** run Git as a person or another tool would, outside ARC's executor and away from the caller's own repository */
function plainGit(cwd: string, args: readonly string[]): { status: number | null; output: string } {
  const run = spawnSync("git", args, { cwd, encoding: "utf8", env: sanitizeGitRepositoryEnvironment(process.env) });
  return { status: run.status, output: `${run.stdout ?? ""}${run.stderr ?? ""}`.trim() };
}

async function repository(files: Readonly<Record<string, string>>): Promise<{ repo: string; root: (tag: string) => string }> {
  const base = await mkdtemp(join(tmpdir(), "arc-lp-"));
  bases.push(base);
  const repo = join(base, "r");
  await mkdir(repo);
  for (const args of [["init", "-q"], ["config", "user.email", "test@example.com"], ["config", "user.name", "test"]]) {
    expect(plainGit(repo, args).status).toBe(0);
  }
  for (const [path, body] of Object.entries(files)) {
    await mkdir(dirname(join(repo, path)), { recursive: true });
    await writeFile(join(repo, path), body);
  }
  expect(plainGit(repo, ["add", "-A"]).status).toBe(0);
  expect(plainGit(repo, ["commit", "-q", "-m", "init"]).status).toBe(0);
  return {
    repo,
    root: (tag) => {
      const prefix = join(base, `${tag}-`);
      expect(prefix.length).toBeLessThan(ROOT_LENGTH);
      return prefix + "p".repeat(ROOT_LENGTH - prefix.length);
    },
  };
}

describe("worktrees past Windows' path limit", () => {
  it("creates, reads and removes a worktree whose file runs past the limit", async () => {
    const { repo, root } = await repository({ [DEEP_FILE]: "x\n" });
    const checkout = root("add");
    expect(checkout.length + 1 + DEEP_FILE.length).toBeGreaterThan(WINDOWS_PATH_LIMIT);
    const exec = createExecaGitExec();

    await exec("git", ["worktree", "add", "--detach", checkout, "HEAD"], { cwd: repo });

    expect(plainGit(checkout, ["status", "--porcelain"])).toEqual({ status: 0, output: "" });
    expect(plainGit(repo, ["config", "--local", "--get", "core.longpaths"]))
      .toEqual(onWindows ? { status: 0, output: "true" } : { status: 1, output: "" });
    await exec("git", ["worktree", "remove", checkout], { cwd: repo });
    expect(existsSync(checkout)).toBe(false);
  });

  it("removes a worktree holding an ignored copy past the limit", async () => {
    const { repo, root } = await repository({ "readme.md": "x\n", ".gitignore": "ignored/\n" });
    const checkout = root("aside");
    // added outside ARC, so only the removal can set the key
    expect(plainGit(repo, ["worktree", "add", "--detach", checkout, "HEAD"]).status).toBe(0);
    expect(plainGit(repo, ["config", "--get", "core.longpaths"])).toEqual({ status: 1, output: "" });
    const copy = join(checkout, "ignored", "a".repeat(30), `${"n".repeat(90)}.aside`);
    await mkdir(dirname(copy), { recursive: true });
    await writeFile(copy, "withheld\n");
    expect(copy.length).toBeGreaterThan(WINDOWS_PATH_LIMIT);

    await createExecaGitExec()("git", ["worktree", "remove", checkout], { cwd: repo });

    expect(existsSync(checkout)).toBe(false);
    expect(plainGit(repo, ["config", "--local", "--get", "core.longpaths"]))
      .toEqual(onWindows ? { status: 0, output: "true" } : { status: 1, output: "" });
  });

  it.runIf(onWindows)("names core.longpaths when the repository sets it false", async () => {
    const { repo, root } = await repository({ [DEEP_FILE]: "x\n" });
    expect(plainGit(repo, ["config", "core.longpaths", "false"]).status).toBe(0);

    await expect(createExecaGitExec()("git", ["worktree", "add", "--detach", root("refused"), "HEAD"], { cwd: repo }))
      .rejects.toThrow(/core\.longpaths is false/u);
    expect(plainGit(repo, ["config", "--local", "--get", "core.longpaths"])).toEqual({ status: 0, output: "false" });
  });
});

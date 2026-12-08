/**
 * User command E2E tests.
 */

import { execFile } from "node:child_process";
import { access, mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { runArc, runArcNoTty, createTempRepo, cleanupTempDir } from "./helpers.js";
import { initializedRepository } from "../helpers/initialized-repository.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";
import { expectPersonalFileSet, expectStoredPersonalFileSet } from "./personal-file-set.js";
import { LocalSyncStateSchema } from "../../src/lib/user-sync/sync-state.js";

const execFileAsync = promisify(execFile);

/** Check whether a path exists. */
async function pathExists(p: string): Promise<boolean> {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}

/** Run a git command in a given directory. */
async function git(args: string[], cwd: string): Promise<string> {
  const { stdout } = await execFileAsync("git", args, { cwd });
  return stdout.trim();
}

/** Commit initialized ARC so git notes can attach.
 *  Bypasses hooks — these are scaffolding commits for test setup, not hook tests. */
async function commitInitializedRepository(tmpDir: string): Promise<void> {
  await git(["add", "."], tmpDir);
  await git(["-c", "core.hooksPath=/dev/null", "commit", "-m", "initial commit"], tmpDir);
}

describe("user add", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await initializedRepository("initialized");
  });

  afterEach(async () => {
    await cleanupTempDir(tmpDir);
  });

  it("reports setup without claiming a directory for another identity on first and repeated adds", async () => {
    for (const attempt of ["first", "repeat"]) {
      const result = await runArcNoTty(["--no-input", "user", "add", "alice"], tmpDir);
      const output = result.stdout + result.stderr;
      expect(result.exitCode, output).toBe(0);
      expect(await git(["config", "--get", "arc.identity"], tmpDir)).toBe("test-user");
      expect(await pathExists(join(tmpDir, ".arc", "user", "alice"))).toBe(false);
      if (attempt === "repeat") expect(output).toContain("already has personal records");
      else await expectStoredPersonalFileSet(tmpDir, "alice");
      expect.soft(output, `${attempt} add`).not.toMatch(/creating user directory|user directory created/i);
      expect.soft(output, `${attempt} add`).toMatch(/(?:personal records|inbox and working memory).*alice/i);
    }
    await expectPersonalFileSet(tmpDir, "alice");
  });

  it("seeds the same per-user file set under arc-in-git PM mode (no user/ATOMIC-INBOX)", async () => {
    // Re-init with arc-in-git so config reflects PM mode
    const tmpDir2 = await createTempRepo();

    try {
      const init = await runArc(
        ["init", "--yes", "--name", "test-project", "--pm-mode", "arc-in-git"],
        tmpDir2,
      );
      expect(init.exitCode).toBe(0);

      const result = await runArc(["user", "add", "bob"], tmpDir2);

      expect(result.exitCode).toBe(0);
      await expectPersonalFileSet(tmpDir2, "bob");
      // Legacy user/ATOMIC-INBOX seed path retired in WOR.
      expect(await pathExists(join(tmpDir2, ".arc", "user", "bob", "ATOMIC-INBOX.md"))).toBe(false);
    } finally {
      await cleanupTempDir(tmpDir2);
    }
  });
});

describe("user save", () => {
  useInRepoStoreForEach();
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await initializedRepository("initialized");
  });

  afterEach(async () => {
    await cleanupTempDir(tmpDir);
  });

  it("save", async () => {
    await commitInitializedRepository(tmpDir);

    // User directory exists after init (WORKING-MEMORY.md)
    const userDir = join(tmpDir, ".arc", "user", "test-user");
    expect(await pathExists(join(userDir, "WORKING-MEMORY.md"))).toBe(true);

    // Save user directory to git note
    const save = await runArc(["user", "save"], tmpDir);
    expect(save.exitCode).toBe(0);
    const saveOutput = save.stdout + save.stderr;
    expect(saveOutput).toContain("Save");
    const syncStatePath = join(userDir, ".internal", ".sync-state.json");
    expect(LocalSyncStateSchema.parse(JSON.parse(await readFile(syncStatePath, "utf8")))).toMatchObject({
      version: 4,
      sourceOperation: "save",
    });
  });

  it("save without identity exits non-zero", async () => {
    await commitInitializedRepository(tmpDir);

    // Unset local arc.identity — user.name may still exist in global config,
    // so also isolate HOME to prevent fallback to global git config
    await git(["config", "--unset", "arc.identity"], tmpDir);
    await git(["config", "--unset", "user.name"], tmpDir);

    const result = await runArc(["user", "save"], tmpDir, {
      env: { HOME: tmpDir, GIT_CONFIG_NOSYSTEM: "1" },
    });

    expect(result.exitCode).not.toBe(0);
  });
});

describe("user status from a subdirectory", () => {
  let tmpDir: string;

  beforeEach(async () => {
    tmpDir = await initializedRepository("initialized");
    await commitInitializedRepository(tmpDir);
  });

  afterEach(async () => {
    await cleanupTempDir(tmpDir);
  });

  it("matches the repo-root result when invoked from a nested directory", async () => {
    const nestedDir = join(tmpDir, "nested", "deep");
    await mkdir(nestedDir, { recursive: true });

    const rootResult = await runArc(["user", "status", "--offline", "--json"], tmpDir);
    const nestedResult = await runArc(["user", "status", "--offline", "--json"], nestedDir);

    expect(rootResult.exitCode).toBe(0);
    expect(nestedResult.exitCode).toBe(0);
    expect(JSON.parse(nestedResult.stdout)).toEqual(JSON.parse(rootResult.stdout));
  });
});

describe("sync orchestrator", () => {
  // Saving the identity's files as a user note on `arc sync` is the in-repo store's: the store retires user notes and
  // publishes its records itself.
  useInRepoStoreForEach();
  let tmpDir: string;
  let bareDir: string;
  const tempDirs: string[] = [];

  beforeEach(async () => {
    tmpDir = await initializedRepository("initialized");
    tempDirs.push(tmpDir);
  });

  afterEach(async () => {
    for (const dir of tempDirs) {
      await cleanupTempDir(dir);
    }
    tempDirs.length = 0;
  });

  it("default config on a clean worktree saves a user note on HEAD", async () => {
    await commitInitializedRepository(tmpDir);

    bareDir = join(tmpDir, "sync-remote.git");
    await git(["init", "-b", "main", "--bare", bareDir], tmpDir);
    await git(["remote", "add", "origin", bareDir], tmpDir);
    const branch = await git(["branch", "--show-current"], tmpDir);
    await git(["push", "-u", "origin", branch], tmpDir);

    const result = await runArc(["sync"], tmpDir);

    expect(result.exitCode).toBe(0);
    await expect(
      git(["notes", "--ref", "refs/notes/arc/user/test-user", "show", "HEAD"], tmpDir),
    ).resolves.toContain("WORKING-MEMORY.md");
  });
});

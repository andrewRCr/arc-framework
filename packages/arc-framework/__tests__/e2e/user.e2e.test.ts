/**
 * User command E2E tests.
 */

import { execFile } from "node:child_process";
import { access } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { runArc, runArcNoTty, createTempRepo, cleanupTempDir } from "./helpers.js";
import { initializedRepository } from "../helpers/initialized-repository.js";
import { expectPersonalFileSet, expectStoredPersonalFileSet } from "./personal-file-set.js";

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

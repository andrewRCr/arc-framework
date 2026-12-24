/** the clone a rewrite checks and writes: its head and test tree through Git, its files on disk */

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sanitizeGitRepositoryEnvironment } from "../git/repository-environment.mjs";
import { compareText } from "./arithmetic.js";
import { TEST_DIRECTORY } from "./source-index.js";
import type { SourceFiles, SourceTree } from "./source-writes.js";
import { VITEST_CONFIG } from "./vitest-projects.js";

const commitId = /^[0-9a-f]{40}$/u;

function git(cwd: string, args: readonly string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", env: sanitizeGitRepositoryEnvironment(process.env),
    maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
}

function paths(listed: string): string[] {
  return listed.split("\0").filter(path => path !== "");
}

/** the clone's head and how the package's test tree and Vitest config differ from a commit, through Git */
export function gitSourceTree(packageRoot: string): SourceTree {
  const scope = ["--", TEST_DIRECTORY, VITEST_CONFIG];
  return {
    head: () => git(packageRoot, ["rev-parse", "HEAD"]).trim(),
    differences: commit => {
      try {
        if (!commitId.test(commit)) throw new Error("it is not a full commit ID");
        git(packageRoot, ["cat-file", "-e", `${commit}^{commit}`]);
      } catch (error) {
        const reason = error instanceof Error ? error.message.split("\n", 1)[0] ?? "" : String(error);
        throw new Error(`Commit ${commit} cannot be read in this clone (${reason}). Fetch it with \`git fetch origin `
          + `${commit}\` and retry.`, { cause: error });
      }
      // a tracked file the working tree changed, added or removed, then a file Git does not track and does not ignore
      const tracked = git(packageRoot, ["diff", "--no-renames", "--name-only", "--relative", "-z", commit, ...scope]);
      const untracked = git(packageRoot, ["ls-files", "--others", "--exclude-standard", "-z", ...scope]);
      return [...new Set([...paths(tracked), ...paths(untracked)])].sort(compareText);
    },
  };
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error && error.code === "ENOENT";
}

/** the package's files on disk, read and written by package-relative path */
export function packageSourceFiles(packageRoot: string): SourceFiles {
  return {
    read: path => {
      try {
        return readFileSync(join(packageRoot, path), "utf8");
      } catch (error) {
        if (isMissing(error)) return undefined;
        throw error;
      }
    },
    write: (path, text) => {
      writeFileSync(join(packageRoot, path), text);
    },
  };
}

/** the checkout revision and derivation inputs through Git, and the package files on disk */

import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { sanitizeGitRepositoryEnvironment } from "../git/repository-environment.mjs";
import { KNOWN_FAILURES_FILE } from "../portability-known-failures.js";
import { compareText } from "./arithmetic.js";
import { TEST_DIRECTORY } from "./source-index.js";
import type { SourceFiles, SourceTree } from "./source-writes.js";
import { TABLE_FILE } from "./table-file.js";
import { VITEST_CONFIG } from "./vitest-projects.js";

const commitId = /^[0-9a-f]{40}$/u;

function git(cwd: string, args: readonly string[]): string {
  return execFileSync("git", args, { cwd, encoding: "utf8", env: sanitizeGitRepositoryEnvironment(process.env),
    maxBuffer: 64 * 1024 * 1024, stdio: ["ignore", "pipe", "pipe"] });
}

function paths(listed: string): string[] {
  return listed.split("\0").filter(path => path !== "");
}

/** the checkout's head and how its derivation inputs differ from a commit, through Git */
export function gitSourceTree(packageRoot: string): SourceTree {
  const scope = ["--", TEST_DIRECTORY, VITEST_CONFIG, KNOWN_FAILURES_FILE, TABLE_FILE,
    "src/lib/time-limit-derivation/", "src/scripts/time-limit-derivation.ts"];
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
      // checking the index too catches a staged change whose working copy was restored
      const tracked = git(packageRoot, ["diff", "--no-renames", "--name-only", "--relative", "-z", commit, ...scope]);
      const staged = git(packageRoot, ["diff", "--cached", "--no-renames", "--name-only", "--relative", "-z", commit, ...scope]);
      const untracked = git(packageRoot, ["ls-files", "--others", "--exclude-standard", "-z", ...scope]);
      return [...new Set([...paths(tracked), ...paths(staged), ...paths(untracked)])].sort(compareText);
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

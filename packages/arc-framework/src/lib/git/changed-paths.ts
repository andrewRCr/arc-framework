/** a change's paths, read apart from the reach check so that the shipped CLI can use it without loading Vitest */

import type { GitExec } from "./exec.js";

/**
 * Read a change's paths, deletions included, from its base to its tree, or to the working tree when it names none.
 * @param git - Git process boundary
 * @param checkoutRoot - Repository root
 * @param base - Commit the change starts from
 * @param tree - Tree the change ends at
 * @returns Repository-relative paths
 */
export async function readChangedPaths(git: GitExec, checkoutRoot: string, base: string,
  tree: string | undefined): Promise<string[]> {
  // without a tree the read covers uncommitted files, where a person's submodule setting holds
  const { stdout } = await git("git", ["diff", "--name-only", "--no-renames",
    ...tree === undefined ? [] : ["--ignore-submodules=none"], "-z", "--end-of-options", base,
    ...tree === undefined ? [] : [tree], "--"], { cwd: checkoutRoot });
  return stdout.split("\0").filter(path => path !== "");
}

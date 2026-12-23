/** staged input paths whose worktree bytes differ from the commit */
import { matchTreeInputs, selectChangedInputs, type TreeMatchIO } from "./matching.js";
import { readCheckDivergence } from "./divergence.js";

/** a selected check's affected staged inputs */
export interface PartiallyStagedCheck { id: string; paths: string[] }

/**
 * find overlap between staged changes and differing worktree inputs
 * @param io - repository matching boundaries
 * @param root - repository root
 * @param content - exact checked, worktree, and optional first-parent coordinates
 * @param checks - checks selected for this commit
 * @returns only checks containing partially staged paths
 */
export async function findPartiallyStagedChecks(
  io: TreeMatchIO, root: string, content: { base?: string; tree: string; worktree: string; mergePaths?: string[]; mergePathsUnresolved?: true },
  checks: Array<{ id: string; inputs: string[] }>,
): Promise<PartiallyStagedCheck[]> {
  if (content.tree === content.worktree) return [];
  const affected: PartiallyStagedCheck[] = [];
  for (const { id, inputs } of checks) {
    const staged = content.base === undefined ? await matchTreeInputs(io, root, content.tree, inputs)
      : await selectChangedInputs(io.git, root, content.base, content.tree, inputs);
    if (staged.status === "unresolved") throw new Error(`Could not resolve staged inputs for ${id}; retry git commit.`);
    const unstaged = new Set(await readCheckDivergence(io.git, root, content.tree, content.worktree, inputs));
    const carried = content.mergePathsUnresolved ? [...unstaged]
      : [...(staged.status === "not selected" ? [] : staged.paths.map(path => path.path)), ...(content.mergePaths ?? [])];
    const paths = [...new Set(carried.filter(path => unstaged.has(path)))];
    if (paths.length > 0) affected.push({ id, paths });
  }
  return affected;
}

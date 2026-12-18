import { resolve } from "node:path";

/** resolve checkout roots from Git's NUL-delimited worktree listing */
export function resolvedWorktreePaths(stdout: string): string[] {
  return stdout.split("\0")
    .filter(field => field.startsWith("worktree "))
    .map(field => resolve(field.slice("worktree ".length)));
}

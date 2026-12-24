/**
 * Worktree-identity detection — answers "which physical worktree is this
 * session running in?" from local git plumbing alone.
 *
 * Distinct concern from {@link ./worktree-sync.js | worktree-sync} (local HEAD
 * vs. `origin`) and {@link ./pushability.js | pushability} ("can a push fire
 * now?"): this resolves filesystem topology, not remote relationship. Cheap and
 * always-on — no fetch, no network — so it can ride every session-init pass.
 *
 * The primary-vs-linked test is a string comparison of two `git rev-parse`
 * outputs: a worktree's `--git-dir` equals its `--git-common-dir` only in the
 * main worktree. In a linked worktree the git-dir is `<common>/worktrees/<id>`,
 * so the two always differ. The working-tree path is resolved lazily — only
 * the linked arm needs it.
 *
 * @module
 */

import { z } from "zod";

/** strict physical-worktree identity, once established */
export const WorktreeIdentitySchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("primary") }),
  z.strictObject({ kind: z.literal("linked"), path: z.string().min(1) }),
]);

/** strict reading of the physical worktree shared by session envelope slots, including one that established nothing */
export const WorktreeIdentityReadingSchema = z.discriminatedUnion("kind", [
  ...WorktreeIdentitySchema.options,
  z.strictObject({ kind: z.literal("unknown") }),
]);

import type { GitExec } from "./exec.js";
import { nativeGitPath } from "../local-path-identity.js";

/**
 * Which physical worktree the session is in.
 *
 * - `primary` — the main worktree; orientation surfaces nothing.
 * - `linked` — an added worktree; `path` is its absolute working-tree root,
 *   the datum orientation renders (e.g. `worktree: ../arc-wu-b`).
 */
export type WorktreeIdentity = z.infer<typeof WorktreeIdentitySchema>;

/**
 * what a session could read of its physical worktree. `unknown` means the check failed, so nothing that needs a
 * confirmed primary may run on it.
 */
export type WorktreeIdentityReading = z.infer<typeof WorktreeIdentityReadingSchema>;

/**
 * resolve whether the current session is in the primary or a linked worktree
 *
 * @param exec - injectable command executor
 * @returns the worktree identity, where `linked` carries the working-tree path, or `unknown` when Git answers any
 * needed read with a failure or nothing
 */
export async function resolveWorktreeIdentity(exec: GitExec): Promise<WorktreeIdentityReading> {
  const commonDir = await revParse(exec, "--git-common-dir");
  const gitDir = await revParse(exec, "--git-dir");

  // two failed reads are equal too, so a failure is ruled out before the comparison
  if (commonDir === null || gitDir === null) return { kind: "unknown" };
  if (commonDir === gitDir) return { kind: "primary" };

  const toplevel = await revParse(exec, "--show-toplevel");
  if (toplevel === null) return { kind: "unknown" };
  return { kind: "linked", path: nativeGitPath(toplevel) };
}

/** Run `git rev-parse <flag>` and return the trimmed value, or `null` on failure/empty. */
async function revParse(exec: GitExec, flag: string): Promise<string | null> {
  try {
    const { stdout } = await exec("git", ["rev-parse", flag]);
    const value = stdout.trim();
    return value === "" ? null : value;
  } catch {
    return null;
  }
}

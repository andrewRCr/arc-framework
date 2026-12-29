/** Shared include-file, post-create, and registered-harness setup for linked worktrees. */

import { constants, statSync } from "node:fs";
import { cp } from "node:fs/promises";
import { join } from "node:path";

import type { GitExec } from "./exec.js";
import { resolveHooksPathVerdict } from "./hooks-path.js";
import { parseRegisteredHarnessDirs } from "./worktree-harness-dirs.js";
import { copyWorktreeIncludes, type WorktreeIncludeFs } from "./worktree-include.js";
import { resolvePrimaryWorktreePath } from "./worktree-roster.js";

/** Recursively copy a worktree directory without rewriting symlink targets. */
export async function nodeCopyWorktreeDirectory(source: string, destination: string): Promise<void> {
  await cp(source, destination, { recursive: true, force: true, verbatimSymlinks: true, mode: constants.COPYFILE_FICLONE });
}

export interface LinkedWorktreeSetupFs extends WorktreeIncludeFs {
  directoryExists(path: string): Promise<boolean>;
  copyDirectory(source: string, destination: string): Promise<void>;
}

export interface LinkedWorktreeSetupContext {
  exec: GitExec;
  fs: LinkedWorktreeSetupFs;
}

export interface LinkedWorktreeSetupOptions {
  worktreePath: string;
  primaryWorktreePath?: string;
  postCreateScript?: string;
  registeredHarnessDirs?: string;
}

export interface LinkedWorktreeSetupResult {
  readonly postCreateNotice?: string;
}

/** Notice surfaced when the project has not configured its worktree provisioning script. */
export const POST_CREATE_UNCONFIGURED_NOTICE =
  "No `worktree.post_create` script configured; deps must be provisioned before running ARC commands in this worktree.";

/**
 * Copy `.worktreeinclude` matches, run project setup, then copy registered harness directories.
 *
 * Include-file copies land before the post-create script so it can read them.
 */
export async function setupLinkedWorktree(
  context: LinkedWorktreeSetupContext,
  options: LinkedWorktreeSetupOptions,
): Promise<LinkedWorktreeSetupResult> {
  const primaryWorktreePath = options.primaryWorktreePath ?? (await resolvePrimaryWorktreePath(context.exec));
  if (primaryWorktreePath !== null) {
    await copyWorktreeIncludes(context, primaryWorktreePath, options.worktreePath);
  }

  const postCreateScript = options.postCreateScript?.trim();
  let postCreateNotice: string | undefined;
  if (postCreateScript) {
    const { command, args, ...shellOptions } = postCreateShellCommand(postCreateScript);
    try {
      await context.exec(command, args, { cwd: options.worktreePath, ...shellOptions });
      const hooks = await resolveHooksPathVerdict(
        options.worktreePath,
        (command, args, opts) => context.exec(command, [...args], opts),
        (path) => statSync(path, { throwIfNoEntry: false })?.isDirectory() ?? false,
      );
      if (hooks.kind === "missing" && hooks.configured !== null) {
        throw new Error(
          `Configured core.hooksPath '${hooks.configured}' has no directory at '${hooks.resolvedPath}' after setup. `
          + `Repair the setup command '${postCreateScript}' so it creates the hooks directory, or correct core.hooksPath, then retry.`,
        );
      }
    } catch (error) {
      const detail = error instanceof Error ? error.message : String(error);
      throw new Error(`worktree.post_create failed: ${detail}`, { cause: error });
    }
  } else {
    postCreateNotice = POST_CREATE_UNCONFIGURED_NOTICE;
  }

  const dirs = parseRegisteredHarnessDirs(options.registeredHarnessDirs);
  if (dirs.length > 0) {
    if (primaryWorktreePath === null) {
      throw new Error("could not resolve the primary worktree path to copy registered harness dirs");
    }
    for (const dir of dirs) {
      const source = join(primaryWorktreePath, dir);
      if (!(await context.fs.directoryExists(source))) continue;
      await context.fs.copyDirectory(source, join(options.worktreePath, dir));
    }
  }
  return postCreateNotice === undefined ? {} : { postCreateNotice };
}

function postCreateShellCommand(script: string): { command: string; args: string[]; windowsVerbatimArguments?: true } {
  // cmd.exe /s strips the outer quote pair and interprets the script's own quotes
  return process.platform === "win32"
    ? { command: "cmd.exe", args: ["/d", "/s", "/c", '"' + script + '"'], windowsVerbatimArguments: true }
    : { command: "sh", args: ["-c", script] };
}

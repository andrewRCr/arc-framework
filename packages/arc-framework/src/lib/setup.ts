/**
 * Shared setup operations for `arc init` and `arc join`.
 *
 * Git integration (hooks path) and post-init user setup (identity, user
 * directory). Extracted from init.ts so both commands share the same setup
 * sequence.
 */

import { ensureDir } from "./template/index.js";
import { detectHookManager } from "./hook-manager.js";
import { ARC_GIT_HOOKS_DIR, integrateHooks } from "./hook-integration.js";
import { join, dirname } from "node:path";
import { preparePersonalIdentitySetup, seedPersonalIdentityRecords, type PersonalIdentitySetupOptions, type PreparedPersonalIdentitySetup } from "./personal-identity-setup.js";
import type { CoreIO } from "./types.js";
import type { ReadFileFn, WriteFileFn } from "./template/index.js";
import type { AccessFn } from "./hook-manager.js";

/** Options for git integration setup. */
export interface GitIntegrationOptions {
  cwd: string;
  exec: CoreIO["exec"];
  readFile: ReadFileFn;
  writeFile: WriteFileFn;
  access: AccessFn;
}

/**
 * Configure git integration for an ARC project.
 *
 * Sets up the hooks path (integrating with an existing hook manager when
 * present, otherwise falling back to native git hooks). Both fresh init
 * and join need this.
 *
 * @param options - Git integration options with injectable I/O
 * @returns what is left for a person to do: hook entries to add by hand, and native hook-manager installation
 */
export async function configureGitIntegration(
  options: GitIntegrationOptions,
): Promise<string[]> {
  const { cwd, exec, readFile, writeFile, access } = options;

  const hookManager = await detectHookManager(cwd, access);
  let messages: string[] = [];
  if (hookManager) {
    messages = await integrateHooks(hookManager, readFile, writeFile);
  } else {
    await exec("git", ["config", "core.hooksPath", ARC_GIT_HOOKS_DIR]);
  }

  return messages;
}

/**
 * Cross-WU per-user instance files seeded into `user/{identity}/` at user-directory
 * creation (`arc init` / `arc join` via {@link runPostInitSetup}, and `arc user add`).
 * Work-unit session notes are seeded when a legacy workspace is created.
 * Every user-directory creation path in the legacy filesystem arm seeds this same set.
 */
export const CROSS_WU_INSTANCE_FILES = [
  "WORKING-MEMORY.md",
  "INBOX.USER.md",
] as const;

/** Options for post-init user setup. */
export interface PostInitSetupOptions extends PersonalIdentitySetupOptions {
  preparedIdentity?: PreparedPersonalIdentitySetup | null;
  command?: "init" | "join";
  arcDir: string;
  internalTemplateDir: string;
  io: CoreIO;
  identityResult: string | null;
}

/**
 * Run post-init user setup shared by both fresh and join modes.
 *
 * Stores identity in git config and creates the user directory with the
 * cross-WU instance files (WORKING-MEMORY, USER-INBOX) seeded from the
 * internal templates. With off-branch state, confirmation precedes identity
 * changes and only absent personal records are created in the selected Store.
 * Legacy workspaces seed SESSION-NOTES when they are created for a work unit.
 * Per-user files are seeded across project management modes.
 * @returns Whether personal setup selected off-branch state.
 */
export async function runPostInitSetup(
  options: PostInitSetupOptions,
): Promise<boolean> {
  const { arcDir, internalTemplateDir, io, identityResult } = options;

  if (identityResult) {
    const prepared = options.preparedIdentity !== undefined ? options.preparedIdentity
      : await preparePersonalIdentitySetup({ ...options, cwd: dirname(arcDir), identity: identityResult, command: options.command ?? "init" });
    await io.exec("git", ["config", "--local", "arc.identity", identityResult]);

    if (prepared !== null) {
      await seedPersonalIdentityRecords({ prepared, identity: identityResult, io, internalTemplateDir });
      return prepared.store.capabilities.stateOffBranch;
    }
    const userDir = join(arcDir, "user", identityResult);
    await ensureDir(userDir, io.mkdir);

    for (const filename of CROSS_WU_INSTANCE_FILES) {
      const content = await io.readFile(join(internalTemplateDir, "user", filename));
      await io.writeFile(join(userDir, filename), content);
    }
  }
  return false;
}

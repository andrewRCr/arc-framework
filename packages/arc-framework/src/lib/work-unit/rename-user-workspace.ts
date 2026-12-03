/**
 * Filesystem state machine for moving a work unit's per-identity workspace.
 *
 * The operation preserves the directory as a unit, including session notes,
 * and classifies resume states before any mutation.
 *
 * @module
 */

import { rename as renamePath, stat } from "node:fs/promises";
import type { GitExec } from "../git/index.js";
import { SlugSchema } from "../kernel/index.js";
import { refuseWriteIfStoreImported } from "../store/store-imported.js";
import { acquireAdvisoryLock, releaseAdvisoryLock } from "../advisory-lock.js";
import { getNotesLockPath } from "../user-sync/notes-lock.js";
import { resolveUserSurfaceResolver } from "../user-surfaces.js";

/** Filesystem boundary for the workspace directory move. */
export interface RenameUserWorkspaceFs {
  directoryExists(path: string): Promise<boolean>;
  renameDirectory(source: string, destination: string): Promise<void>;
}

/** Source and destination directories for a workspace rename. */
export interface RenameUserWorkspacePaths {
  source: string;
  destination: string;
}

/** Result of reconciling the workspace's directory identity. */
export type RenameUserWorkspaceDirectoryResult =
  | { status: "moved" }
  | { status: "already-moved" }
  | { status: "absent" };

/**
 * Move the old workspace directory, accept its post-state, or skip an absent
 * workspace. A split state refuses rather than choosing between note sets.
 *
 * @param fs - Filesystem seam
 * @param paths - Old and new workspace directories
 * @returns The observed or applied directory state
 */
export async function reconcileRenameUserWorkspaceDirectory(
  fs: RenameUserWorkspaceFs,
  paths: RenameUserWorkspacePaths,
): Promise<RenameUserWorkspaceDirectoryResult> {
  const [sourcePresent, destinationPresent] = await Promise.all([
    fs.directoryExists(paths.source),
    fs.directoryExists(paths.destination),
  ]);

  if (sourcePresent && destinationPresent) {
    throw new Error(
      `cannot rename user workspace while both directories exist: ${paths.source}, ${paths.destination}`,
    );
  }
  if (destinationPresent) return { status: "already-moved" };
  if (!sourcePresent) return { status: "absent" };

  await fs.renameDirectory(paths.source, paths.destination);
  return { status: "moved" };
}

const nodeRenameUserWorkspaceFs: RenameUserWorkspaceFs = {
  directoryExists: async (path) => {
    try {
      return (await stat(path)).isDirectory();
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ENOENT") return false;
      throw error;
    }
  },
  renameDirectory: renamePath,
};

/**
 * Refuse while retired notes writes are sealed, then move the per-identity workspace under the notes lock and report
 * the resulting directory state.
 */
export async function runUserRenameWorkspace(options: {
  cwd: string;
  exec: GitExec;
  identity: string;
  oldWuName: string;
  newWuName: string;
}): Promise<RenameUserWorkspaceDirectoryResult> {
  await refuseWriteIfStoreImported(options.cwd, options.exec, "projected-files");
  const oldWuName = SlugSchema.parse(options.oldWuName);
  const newWuName = SlugSchema.parse(options.newWuName);
  const resolver = await resolveUserSurfaceResolver({
    cwd: options.cwd,
    identity: SlugSchema.parse(options.identity),
    exec: options.exec,
  });
  const lock = await acquireAdvisoryLock(await getNotesLockPath(options.exec, options.cwd, options.identity));
  try {
    return await reconcileRenameUserWorkspaceDirectory(nodeRenameUserWorkspaceFs, {
      source: resolver.workUnitRoot(oldWuName),
      destination: resolver.workUnitRoot(newWuName),
    });
  } finally {
    await releaseAdvisoryLock(lock);
  }
}

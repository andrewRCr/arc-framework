/** Executable-mode policy for installing, updating, and reconfiguring the framework. */

import { join } from "node:path";

const GITHOOKS_DIR = "system/.internal/githooks/";
const GITHOOKS_README = `${GITHOOKS_DIR}README.md`;

/** Filesystem boundary used to apply one installed mode. */
export type InstallChmod = (path: string, mode: number) => Promise<void>;

/**
 * Whether an ARC-relative path is installed as an executable: every file under the Git hooks directory except
 * its README, and every shell script.
 *
 * @param relativePath - Path relative to the installed `.arc` directory
 * @returns Whether installation owns its executable mode
 */
export function isExecutableInstallPath(relativePath: string): boolean {
  if (relativePath.startsWith(GITHOOKS_DIR)) return relativePath !== GITHOOKS_README;
  return relativePath.endsWith(".sh");
}

/**
 * Apply installed executable modes without changing tracked source modes.
 *
 * @param arcDir - Absolute installed `.arc` directory
 * @param relativePaths - Installed paths to inspect
 * @param chmod - Injected filesystem mode writer
 * @returns Resolves after every executable path has mode `755`
 */
export async function applyExecutableInstallPermissions(
  arcDir: string,
  relativePaths: Iterable<string>,
  chmod: InstallChmod,
): Promise<void> {
  for (const relativePath of relativePaths) {
    if (isExecutableInstallPath(relativePath)) {
      await chmod(join(arcDir, relativePath), 0o755);
    }
  }
}

/** Select manifest paths whose executable modes are still managed after applying a change plan. */
export function installPermissionPaths(
  files: Record<string, unknown>,
  skipped: readonly { outputPath: string }[],
): string[] {
  const projectOwned = new Set(skipped.map(({ outputPath }) => outputPath));
  return Object.keys(files).filter((path) => !projectOwned.has(path));
}

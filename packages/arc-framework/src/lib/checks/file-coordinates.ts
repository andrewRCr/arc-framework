/** resolve directory coordinates used by native file-check arguments */
import { realpath } from "node:fs/promises";

/** absolute base paths for native relative file arguments */
export interface CheckFileCoordinates { root: string; cwd: string }

/**
 * resolve the repository and working directories without dereferencing selected file paths
 * @param root - absolute repository root
 * @param cwd - absolute authored check working directory
 * @param resolveDirectory - filesystem directory lookup
 * @returns physical coordinates; directory-resolution errors propagate to the caller
 */
export async function resolveCheckFileCoordinates(root: string, cwd: string,
  resolveDirectory: (path: string) => Promise<string> = realpath): Promise<CheckFileCoordinates> {
  const [physicalRoot, physicalCwd] = await Promise.all([resolveDirectory(root), resolveDirectory(cwd)]);
  return { root: physicalRoot, cwd: physicalCwd };
}

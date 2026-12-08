/** List the files bundled in the installed package's template directory. */

import { readdir, stat } from "node:fs/promises";
import { join, resolve } from "node:path";
import { UserFacingError } from "../errors.js";

/** Filesystem operations used to read the package tree. */
export interface PackageListingFs {
  readdir(path: string): Promise<string[]>;
  stat(path: string): Promise<{ isDirectory(): boolean; isFile(): boolean }>;
}

/**
 * Return sorted, forward-slash file paths relative to the package template root.
 * Skip descendants that disappear during the walk.
 *
 * @throws {UserFacingError} When a filesystem error prevents a complete listing.
 */
export async function listPackageFiles(root: string, fs: PackageListingFs = { readdir, stat }): Promise<string[]> {
  const files: string[] = [];

  async function walk(directory: string, prefix: string): Promise<void> {
    const entries = await readPackagePath(directory, () => fs.readdir(directory), prefix !== "");
    for (const entry of entries ?? []) {
      const path = join(directory, entry);
      const relativePath = prefix + entry;
      const stats = await readPackagePath(path, () => fs.stat(path), true);
      if (stats === undefined) continue;
      if (stats.isDirectory()) {
        await walk(path, relativePath + "/");
      } else if (stats.isFile()) {
        files.push(relativePath);
      }
    }
  }

  await walk(resolve(root), "");
  return files.sort();
}

async function readPackagePath<T>(
  path: string,
  read: () => Promise<T>,
  skipMissing: boolean,
): Promise<T | undefined> {
  try {
    return await read();
  } catch (error) {
    const code = typeof error === "object" && error !== null && "code" in error ? error.code : undefined;
    if (skipMissing && code === "ENOENT") return undefined;
    const message = error instanceof Error ? error.message : String(error);
    throw new UserFacingError({
      code: "package.listing-failed",
      whatHappened: `Could not list installed package files at "${path}"`,
      why: typeof code === "string" ? `${code}: ${message}` : message,
      whatToDo: "Resolve the reported error, for example by restoring read access or reinstalling the package, then retry.",
    });
  }
}

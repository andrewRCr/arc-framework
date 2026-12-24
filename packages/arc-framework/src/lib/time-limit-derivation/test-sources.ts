/** the package's source files as the source index reads them, through a port a test can fake */

import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

/** a package's files by package-relative path with forward slashes */
export interface TestSourcePort {
  /** every file under a package-relative directory, recursively, in any order */
  list(directory: string): readonly string[];
  /** a file's text, or undefined when there is no such file */
  read(path: string): string | undefined;
}

function isMissing(error: unknown): boolean {
  return error instanceof Error && "code" in error && (error.code === "ENOENT" || error.code === "EISDIR");
}

/** read a package's files from the file system under its root */
export function packageSourcePort(packageRoot: string): TestSourcePort {
  return {
    list: directory => readdirSync(join(packageRoot, directory), { recursive: true, withFileTypes: true })
      .filter(entry => entry.isFile())
      .map(entry => relative(packageRoot, join(entry.parentPath, entry.name)).replaceAll("\\", "/")),
    read: path => {
      try {
        return readFileSync(join(packageRoot, path), "utf8");
      } catch (error) {
        if (isMissing(error)) return undefined;
        throw error;
      }
    },
  };
}

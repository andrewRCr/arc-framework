/** The ignore patterns ARC's code writes for the installed `.arc/` tree. */

import { PROJECTED_PERSONAL_PATTERN, PROJECTED_PERSONAL_ROOT, resolveArcPath } from "../layout/index.js";
import { projectionExcludePatterns } from "../store/projection/excludes.js";
import { ARC_GITIGNORE_ENTRIES } from "../template/files.js";

/** The `.gitignore` entries the install writes, the projection's exclude patterns, and the editor-schema root. */
export const INSTALL_IGNORE_PATTERNS: readonly string[] = [
  ...ARC_GITIGNORE_ENTRIES,
  ...projectionExcludePatterns(),
  `${resolveArcPath({ kind: "editor-document-root" })}/`,
];

/**
 * Return the install ignore pattern a repository-relative path falls under.
 * @param isDirectory - Whether the path names a directory, which a directory pattern matches as well as its contents.
 */
export function matchingInstallIgnorePattern(path: string, isDirectory = false): string | undefined {
  const asDirectory = isDirectory ? `${path}/` : path;
  return INSTALL_IGNORE_PATTERNS.find((pattern) => {
    if (pattern === PROJECTED_PERSONAL_PATTERN) {
      const prefix = `${PROJECTED_PERSONAL_ROOT}/`;
      return asDirectory.startsWith(prefix) && asDirectory.indexOf("/", prefix.length) > prefix.length;
    }
    return pattern.endsWith("/") ? asDirectory.startsWith(pattern) : path === pattern || path.startsWith(`${pattern}/`);
  });
}

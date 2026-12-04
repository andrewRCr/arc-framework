/** Template rendering eligibility and manifest entries for resolved installs. */

import { hashContent } from "./manifest/hash.js";
import type { InstallResolution } from "./template/claims-resolution.js";
import type { FileEntry } from "./types.js";

/**
 * Check whether a template file requires rendering (token/conditional processing).
 *
 * Files with a `.template` suffix contain tokens (`{{TOKEN}}`) or conditional
 * blocks (`<!-- arc:if -->`) that must be processed during init/update. Files
 * without the suffix are copied as-is. `arc-config.yml` has its own render
 * path and is handled separately.
 *
 * @param templatePath - Template-relative path
 * @returns true if the file should go through the render pipeline
 */
export function needsRendering(templatePath: string): boolean {
  return /\.template\.[^/]+$/.test(templatePath);
}

/** Build manifest entries from the rendered contents and their resolved install classes. */
export function buildManifestFiles(
  fileContents: Record<string, string>,
  installed: readonly InstallResolution["installed"][number][],
): Record<string, FileEntry> {
  const entries: Record<string, FileEntry> = {};
  for (const { outputPath, classification } of installed) {
    const content = fileContents[outputPath];
    if (content === undefined) throw new Error(`Missing rendered content for "${outputPath}"`);
    entries[outputPath] = { classification, pristine_hash: hashContent(content) };
  }
  return entries;
}

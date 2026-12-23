/** compare the manifest's recorded hashes with the content the package installs */

import { buildConfigKeyOverrides, buildConfigMap, buildTokenMap } from "../config/index.js";
import { renderTemplate } from "../manifest/apply.js";
import { hashContent } from "../manifest/hash.js";
import { resolveInstallSet } from "../template/claims-resolution.js";
import type { InstallClaimsTable } from "../template/claims-schema.js";
import type { Manifest } from "../types.js";

/** an installed file and the hash its manifest entry should record */
export interface PristineHash {
  /** manifest key, relative to the ARC root */
  outputPath: string;
  pristineHash: string;
}

/** the package and installed copies whose hashes are compared */
export interface PristineHashSources {
  /** tracked source paths relative to the package template root */
  listing: readonly string[];
  table: InstallClaimsTable;
  readSource: (templatePath: string) => Promise<string>;
  /** return an installed copy's text, or undefined when there is none */
  readCopy: (outputPath: string) => Promise<string | undefined>;
}

/**
 * find entries whose recorded hash is not the hash of what the package installs.
 *
 * a Configurable copy the project has edited is left out. its hash says which package content the copy last took in,
 * and the copy's text cannot show that.
 */
export async function findStalePristineHashes(manifest: Manifest, sources: PristineHashSources): Promise<PristineHash[]> {
  const { listing, table, readSource, readCopy } = sources;
  const tokens = buildTokenMap(manifest.install_config);
  const conditions = buildConfigMap(manifest.install_config);
  const overrides = buildConfigKeyOverrides(manifest.install_config);
  const stale: PristineHash[] = [];
  for (const { templatePath, outputPath, classification } of resolveInstallSet(table, listing, conditions).installed) {
    const entry = manifest.files[outputPath];
    if (entry === undefined || classification === "Scaffolded") continue;
    const content = await renderTemplate("", templatePath, tokens, conditions, overrides, () => readSource(templatePath));
    const pristineHash = hashContent(content);
    if (entry.pristine_hash === pristineHash) continue;
    if (classification === "Configurable" && await readCopy(outputPath) !== content) continue;
    stale.push({ outputPath, pristineHash });
  }
  return stale;
}

/** return the manifest with the given hashes recorded, or undefined when its entries already hold them */
export function recordPristineHashes(manifest: Manifest, hashes: readonly PristineHash[]): Manifest | undefined {
  const files = { ...manifest.files };
  let changed = false;
  for (const { outputPath, pristineHash } of hashes) {
    const entry = files[outputPath];
    if (entry === undefined || entry.pristine_hash === pristineHash) continue;
    files[outputPath] = { ...entry, pristine_hash: pristineHash };
    changed = true;
  }
  return changed ? { ...manifest, files } : undefined;
}

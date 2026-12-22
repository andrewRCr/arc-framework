/** Refresh the self-hosting manifest's recorded hashes from the package sources in the worktree. */

import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { formatUnexpectedError } from "../lib/errors.js";
import { findStalePristineHashes, recordPristineHashes } from "../lib/install-check/pristine-hashes.js";
import { gitExec } from "../lib/io-context.js";
import { isMainModule } from "../lib/main-module.mjs";
import { readConfigurableCopy } from "../lib/manifest/apply.js";
import { readManifest, writeManifest } from "../lib/manifest/index.js";
import { loadRecipeFile } from "../lib/template/recipe.js";
import { resolveRepoRoot } from "./repo-root.js";

const packagePath = "packages/arc-framework";
const templatePrefix = `${packagePath}/arc/`;
const manifestPath = ".arc/system/.internal/manifest.json";

const readText = (path: string): Promise<string> => readFile(path, "utf8");

async function trackedSources(root: string): Promise<string[]> {
  const list = async (...flags: string[]): Promise<string[]> => {
    const { stdout } = await gitExec("git", ["ls-files", ...flags, "-z", "--", `:(literal)${templatePrefix}`], {
      cwd: root, clearPathspecEnvironment: true,
    });
    return stdout.split("\0").filter(Boolean);
  };
  const [tracked, deleted] = await Promise.all([list(), list("--deleted")]);
  const missing = new Set(deleted);
  return tracked.filter(path => !missing.has(path)).map(path => path.slice(templatePrefix.length));
}

/** Rewrite only the hashes that differ from what the package now installs. */
export async function main(root = resolveRepoRoot()): Promise<number> {
  try {
    const manifestFile = join(root, manifestPath);
    const manifest = await readManifest(manifestFile, readText);
    if (manifest === null) throw new Error(`Missing ${manifestPath}. Restore the file and retry.`);
    const stale = await findStalePristineHashes(manifest, {
      listing: await trackedSources(root),
      table: await loadRecipeFile(join(root, packagePath, "init-recipe.json"), readText),
      readSource: path => readText(join(root, templatePrefix, path)),
      readCopy: path => readConfigurableCopy(join(root, ".arc"), path, readText),
    });
    const refreshed = recordPristineHashes(manifest, stale);
    if (refreshed === undefined) {
      process.stdout.write("Recorded hashes are current.\n");
      return 0;
    }
    await writeManifest(manifestFile, refreshed);
    process.stdout.write(`Refreshed ${stale.length} hash(es) in ${manifestPath}:\n${stale.map(({ outputPath }) => `  ${outputPath}\n`).join("")}`);
    return 0;
  } catch (error) {
    process.stderr.write(`${formatUnexpectedError(error)}\n`);
    return 1;
  }
}

if (await isMainModule(import.meta, process.argv[1])) process.exitCode = await main();

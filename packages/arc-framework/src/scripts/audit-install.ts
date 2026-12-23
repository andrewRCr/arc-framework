/** Audit the package install against the Git index. */

import { readFile } from "node:fs/promises";
import { formatUnexpectedError, UserFacingError } from "../lib/errors.js";
import { checkInstallClosure } from "../lib/install-check/closure.js";
import { checkInstallCoverage } from "../lib/install-check/coverage.js";
import type { InstallCheckDiagnostic } from "../lib/install-check/diagnostics.js";
import { findStalePristineHashes, type PristineHashSources } from "../lib/install-check/pristine-hashes.js";
import { gitExec } from "../lib/io-context.js";
import { isMainModule } from "../lib/main-module.mjs";
import { readManifest } from "../lib/manifest/store.js";
import {
  assertIndexedMarkdownCheckerAlignment, resolveIndexedMarkdownCheckerPaths,
} from "../lib/markdown/checker-alignment.js";
import { createIndexedMarkdownReader } from "../lib/markdown/indexed-reader.js";
import { loadRecipeFile } from "../lib/template/recipe.js";
import type { Manifest } from "../lib/types.js";
import { resolveRepoRoot } from "./repo-root.js";

const packagePath = "packages/arc-framework";
const templatePrefix = `${packagePath}/arc/`;
const recipePath = `${packagePath}/init-recipe.json`;
const copyPrefix = ".arc/";
const manifestPath = `${copyPrefix}system/.internal/manifest.json`;
const entryPaths = [`${packagePath}/src/scripts/audit-install.ts`];

async function parseIndexedRecipe(content: string) {
  try {
    return await loadRecipeFile(recipePath, () => Promise.resolve(content));
  } catch (error) {
    if (!(error instanceof UserFacingError)) throw error;
    throw new UserFacingError({
      code: error.code,
      whatHappened: error.whatHappened,
      why: error.why,
      whatToDo: `Fix and stage ${recipePath}, then rerun the audit.`,
    });
  }
}

async function parseIndexedManifest(content: string): Promise<Manifest> {
  const manifest = await readManifest(manifestPath, () => Promise.resolve(content));
  if (manifest === null) throw new Error(`Missing indexed install input: ${manifestPath}. Restore or stage the file and retry.`);
  return manifest;
}

async function checkRecordedHashes(manifest: Manifest, sources: PristineHashSources): Promise<InstallCheckDiagnostic[]> {
  const stale = await findStalePristineHashes(manifest, sources);
  return stale.length === 0 ? [] : [{
    code: "stale-manifest-hash",
    path: manifestPath,
    message: `recorded hashes do not match what the package installs: ${stale.map(({ outputPath }) => outputPath).join(", ")}`,
    remedy: `Run \`npm run -s manifest:hashes\`, then stage ${manifestPath}.`,
  }];
}

function printDiagnostics(diagnostics: readonly InstallCheckDiagnostic[]): void {
  if (diagnostics.length === 0) return;
  const blocks = diagnostics.map(({ path, message, remedy }) => `${path}: ${message}\n  Remedy: ${remedy}`);
  process.stderr.write(`${blocks.join("\n\n")}\n`);
}

/** Audit indexed install inputs after proving the executing checker matches the index. */
export async function main(root = resolveRepoRoot()): Promise<number> {
  try {
    const indexFile = process.env.GIT_INDEX_FILE;
    const reader = createIndexedMarkdownReader(indexFile);
    const runtimePaths = await resolveIndexedMarkdownCheckerPaths({ root, ...reader, entryPaths });
    await assertIndexedMarkdownCheckerAlignment({ root, ...reader, readFile, runtimePaths });

    const { stdout } = await gitExec("git", ["ls-files", "-z", "--", `:(literal)${templatePrefix}`, `:(literal)${copyPrefix}`], {
      cwd: root, indexFile, clearPathspecEnvironment: true,
    });
    const indexed = stdout.split("\0").filter(Boolean);
    const paths = indexed.filter((path) => path.startsWith(templatePrefix));
    const requiredPaths = [recipePath, manifestPath, ...paths];
    const blobs = await reader.readBlobs(root, [...new Set([...requiredPaths, ...indexed])]);
    const missing = requiredPaths.find((path) => !blobs.has(path));
    if (missing !== undefined) {
      throw new Error(`Missing indexed install input: ${missing}. Restore or stage the file and retry.`);
    }

    // Keep a leading byte-order mark, as the installer's reads and the shipped hook do
    const decoder = new TextDecoder("utf-8", { fatal: true, ignoreBOM: true });
    const readText = (path: string): string => {
      const bytes = blobs.get(path);
      if (bytes === undefined) throw new Error(`Missing indexed install source: ${path}`);
      return decoder.decode(bytes);
    };
    const listing = paths.map((path) => path.slice(templatePrefix.length));
    const table = await parseIndexedRecipe(readText(recipePath));
    const readContent = (path: string): string => readText(`${templatePrefix}${path}`);
    const coverage = checkInstallCoverage(listing, table, readContent);
    const closure = await checkInstallClosure(listing, table, readContent);
    const manifest = await parseIndexedManifest(readText(manifestPath));
    const hashes = await checkRecordedHashes(manifest, { listing, table,
      readSource: (path) => Promise.resolve(readContent(path)),
      readCopy: (path) => Promise.resolve(blobs.has(copyPrefix + path) ? readText(copyPrefix + path) : undefined) });
    const diagnostics = [...coverage, ...closure, ...hashes];
    printDiagnostics(diagnostics);
    process.stdout.write(`audit-install: ${paths.length} indexed file(s) checked, ${diagnostics.length} diagnostic(s)\n`);
    return diagnostics.length === 0 ? 0 : 1;
  } catch (error) {
    process.stderr.write(`${formatUnexpectedError(error)}\n`);
    process.stdout.write("audit-install: check refused\n");
    return 1;
  }
}

if (await isMainModule(import.meta, process.argv[1])) process.exitCode = await main();

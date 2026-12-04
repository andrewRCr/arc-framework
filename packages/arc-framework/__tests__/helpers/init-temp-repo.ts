/**
 * A real `arc init` from the package's shipped templates, for tests that need a working installation.
 *
 * Kept apart from the integration helpers so that a suite needing only a temporary repository does not reach the
 * shipped methodology and templates.
 */

import { readFile } from "node:fs/promises";

import { runInit } from "../../src/commands/init.js";
import type { Recipe } from "../../src/lib/types.js";
import type { InitPromptResult } from "../../src/prompts/init-prompts.js";
import { getArcTemplatePath, getInternalTemplatePath, getRecipePath } from "../../src/lib/paths.js";
import { buildConfigMap } from "../../src/lib/config/index.js";
import { resolveInstallSet, type InstallResolution } from "../../src/lib/template/claims-resolution.js";
import { listPackageFiles } from "../../src/lib/template/package-listing.js";
import { loadRecipeFile } from "../../src/lib/template/recipe.js";
import { createTempRepo, DEFAULT_PROMPTS, makeIOContext } from "./integration.js";

/** Load the shipped, schema-parsed claims table. */
export function loadRecipe(): Promise<Recipe> {
  return loadRecipeFile(getRecipePath(), (path) => readFile(path, "utf-8"));
}

/** Resolve the shipped templates against the given install answers. */
export async function resolvePackagedInstall(prompts = DEFAULT_PROMPTS): Promise<InstallResolution> {
  const [table, listing] = await Promise.all([loadRecipe(), listPackageFiles(getArcTemplatePath())]);
  return resolveInstallSet(table, listing, buildConfigMap(prompts));
}

/**
 * Run a full `arc init` in a temp repo with the given prompt values.
 *
 * Returns the temp directory path. Caller is responsible for cleanup.
 */
export async function initInTempRepo(
  prompts: InitPromptResult,
  identity = "test-user",
): Promise<string> {
  const dir = await createTempRepo();
  const templateDir = getArcTemplatePath();
  const recipe = await loadRecipe();
  const io = makeIOContext(dir);

  await runInit({
    cwd: dir,
    io,
    templateDir,
    internalTemplateDir: getInternalTemplatePath(),
    recipe,
    prompts,
    identityResult: identity,
  });

  return dir;
}

export { getArcTemplatePath, getInternalTemplatePath };

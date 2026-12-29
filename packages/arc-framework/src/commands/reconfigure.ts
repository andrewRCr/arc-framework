/**
 * Reconfigure command — change structural install settings post-init.
 *
 * Updates the manifest's install_config, then uses the shared file-change
 * pipeline to add, remove, and re-render files to match the new config.
 * Reuses buildChangePlan/applyChangePlan from the manifest module.
 *
 * @module
 */

import { join } from "node:path";
import { lt as semverLt } from "semver";

import { bootstrapRetiredChecks, type CheckBootstrapReport } from "../lib/checks/bootstrap.js";
import type { IOContext } from "./init.js";
import {
  buildConfigMap,
  buildConfigKeyOverrides,
  buildInstallConfig,
  buildTokenMap,
} from "../lib/config/index.js";
import { claimedSkillNames, resolveInstallSet, type InstallResolution } from "../lib/template/claims-resolution.js";
import { listPackageFiles, type PackageListingFs } from "../lib/template/package-listing.js";
import { refuseAmbiguousInstallClaims } from "../lib/template/recipe.js";
import {
  readManifest,
  buildChangePlan,
  applyChangePlan,
  resolveMissingBaselines,
  missingBaselineError,
  refuseUnsafePlanWrites,
  writeManifest,
  type FileChangePlan,
  type RenderContext,
} from "../lib/manifest/index.js";
import { readRaisedCopies } from "../lib/manifest/raised-copies.js";
import { preflightIgnoreFiles, writeArcIgnoreBlocks, ensureDir } from "../lib/template/index.js";
import { applyExecutableInstallPermissions, installPermissionPaths } from "../lib/install-permissions.js";
import { getFrameworkVersion } from "../lib/version.js";
import { UserFacingError, manifestMissingError } from "../lib/errors.js";
import { atomicWriteJson } from "../lib/fs.js";
import type { Recipe, Manifest, InstallConfig } from "../lib/types.js";
import type { RemovalDecision } from "../prompts/removal-prompts.js";
import { materializeArcPath, resolveArcPath } from "../lib/layout/index.js";
import { applyRemovalDecisions } from "../prompts/removal-prompts.js";
import {
  INTERNAL_DIR_SEGMENTS, MANIFEST_FILENAME, PRISTINE_FILENAME,
  MANIFEST_SCHEMA_VERSION,
} from "../lib/constants.js";
import {
  generateSkills,
  writeSkillOutputs,
  skillGitignoreEntries,
  detectExistingSkillDirs,
} from "../lib/skills/index.js";

// Re-export createContentMergeFn from update (shared utility)
import { createContentMergeFn } from "./update.js";
export { createContentMergeFn };

// --- Types ---

/** Options for the reconfigure orchestrator. */
export interface ReconfigureOptions {
  cwd: string;
  io: IOContext;
  templateDir: string;
  fs?: PackageListingFs;
  recipe: Recipe;
  /** The new install config values (from settings screen prompts). */
  newInstallConfig: InstallConfig;
  /**
   * Optional callback to resolve file removal decisions interactively.
   * When provided, called with the planned removals before applying.
   * When absent, removals use default classification-based behavior
   * (Framework → delete, Configurable → keep for review, Scaffolded → untouched).
   */
  resolveRemovals?: (removals: import("../lib/manifest/plan.js").PlannedRemoval[]) => Promise<RemovalDecision[]>;
  /** When true, compute the change plan and return it without applying any changes. */
  dryRun?: boolean;
}

/** Result from a dry-run — the computed plan without disk writes. */
export interface DryRunResult {
  dryRun: true;
  /** Files that would be added. */
  wouldAdd: import("../lib/manifest/plan.js").PlannedAddition[];
  /** Files that would be removed (with classification for display). */
  wouldRemove: import("../lib/manifest/plan.js").PlannedRemoval[];
  /** Files that would be re-rendered via three-way merge. */
  wouldMerge: import("../lib/manifest/plan.js").PlannedMerge[];
  /** Scaffolded files that would be skipped. */
  wouldSkip: import("../lib/manifest/plan.js").PlannedSkip[];
  /** Classification changes detected. */
  reclassified: string[];
  /** Raised claims held under their recorded classes. */
  held: FileChangePlan["held"];
  /** Previous install config. */
  previousConfig: InstallConfig;
  /** New install config. */
  newConfig: InstallConfig;
}

/** Result from a successful reconfigure run. */
export interface ReconfigureResult {
  /** Preserved commands from retired check surfaces. */
  checkBootstrap: CheckBootstrapReport | null;
  /** Files cleanly updated with re-rendered content. */
  updated: number;
  /** Conflicted file paths requiring manual resolution. */
  conflicts: string[];
  /** Files whose pristine baseline was rebuilt. */
  pristineRebuilt: string[];
  /** Newly added file paths. */
  added: string[];
  /** Removed Framework file paths (auto-deleted). */
  removed: string[];
  /** Removed Configurable file paths (kept on disk for review). */
  keptForReview: string[];
  /** Files the user chose to keep on disk (removed from manifest only). */
  keptByUser: string[];
  /** Files with no changes needed. */
  unchanged: number;
  /** Scaffolded files skipped. */
  skipped: number;
  /** Files whose classification changed. */
  reclassified: string[];
  /** Raised claims held under their recorded classes. */
  held: FileChangePlan["held"];
  /** Previous install config. */
  previousConfig: InstallConfig;
  /** New install config. */
  newConfig: InstallConfig;
}

// --- Orchestrator ---

/**
 * Run the reconfigure command orchestration.
 *
 * Reads the existing manifest, computes the file delta between old and new
 * config, applies changes (additions, removals, re-renders), and writes
 * the updated manifest with the new install_config.
 *
 * @param options - Reconfigure options with all dependencies injected
 * @returns Reconfigure result with counts and file lists
 */
export async function runReconfigure(
  options: ReconfigureOptions,
): Promise<ReconfigureResult | DryRunResult> {
  const { cwd, io, templateDir, recipe, newInstallConfig } = options;
  const listing = await listPackageFiles(templateDir, options.fs);
  const config = buildConfigMap(newInstallConfig);
  const { installed, ambiguous } = resolveInstallSet(recipe, listing, config);
  refuseAmbiguousInstallClaims(ambiguous);
  const arcDir = materializeArcPath(cwd, resolveArcPath({ kind: "arc-root" }));
  const internalDir = join(arcDir, ...INTERNAL_DIR_SEGMENTS);
  const manifestPath = join(internalDir, MANIFEST_FILENAME);
  const pristineStorePath = join(internalDir, PRISTINE_FILENAME);

  // Read manifest — hard fail if missing or invalid
  let manifest: Manifest | null;
  try {
    manifest = await readManifest(manifestPath, io.readFile);
  } catch (err) {
    throw new UserFacingError({
      code: "MANIFEST_INVALID",
      whatHappened: "The manifest file is invalid",
      why: (err as Error).message,
      whatToDo: "Run 'arc init' to recreate the manifest, or fix the JSON manually.",
    });
  }
  if (!manifest) {
    throw manifestMissingError("reconfigure");
  }

  refuseOlderPackage(manifest.framework_version);

  const previousConfig = { ...manifest.install_config };

  // Build config maps from NEW install config
  const tokens = buildTokenMap(newInstallConfig);
  const configKeyOverrides = buildConfigKeyOverrides(newInstallConfig);

  const renderCtx = { templateDir, tokens, config, configKeyOverrides };
  const plan = await planReconfigure({
    cwd, arcDir, manifestPath, pristineStorePath, io, manifest, installed, renderCtx,
  });

  const reportDetails = { previousConfig, newConfig: newInstallConfig, reclassified: plan.reclassified, held: plan.held };

  // Dry-run: return the plan without applying any changes
  if (options.dryRun) {
    return {
      dryRun: true,
      wouldAdd: plan.additions,
      wouldRemove: plan.removals,
      wouldMerge: plan.merges,
      wouldSkip: plan.skipped,
      ...reportDetails,
    };
  }

  await preflightIgnoreFiles(cwd, io.readFile, io);

  const originalRemovals = [...plan.removals];

  // Resolve removals interactively if callback provided
  let keptByUser: string[] = [];
  if (plan.removals.length > 0 && options.resolveRemovals) {
    const decisions = await options.resolveRemovals(plan.removals);
    const applied = applyRemovalDecisions(plan.removals, decisions);
    // Replace plan removals with only the files to actually delete
    plan.removals = applied.toRemove;
    keptByUser = applied.toKeep.map((r) => r.outputPath);
    // A file chosen for deletion may be one the plan would have kept, so check the chosen plan before any write
    await refuseUnsafePlanWrites({
      plan, cwd, arcDir, manifestPath, renderCtx, exec: io.exec, readFile: io.readFile, command: "reconfigure",
    });
  }

  const checkBootstrap = await bootstrapRetiredChecks(arcDir, originalRemovals, io);

  // Apply change plan (I/O)
  const applyResult = await applyChangePlan(
    plan,
    arcDir,
    manifest,
    createContentMergeFn(io.exec),
    { readFile: io.readFile, writeFile: io.writeFile, mkdir: io.mkdir },
    renderCtx,
  );
  const { newManifestFiles, newPristineStore, ...fileChanges } = applyResult;

  // Restore executable installation modes, including on files this run adds
  await applyExecutableInstallPermissions(
    arcDir, installPermissionPaths(newManifestFiles, plan.skipped), io.chmod,
  );

  // Regenerate skills
  const existingSkillDirs = await detectExistingSkillDirs(cwd, io.access);
  const skillResult = await generateSkills(
    newInstallConfig.tools,
    join(templateDir, "system", ".internal", "skills"),
    existingSkillDirs,
    cwd,
    { readFile: io.readFile },
    claimedSkillNames(recipe, listing),
  );
  await writeSkillOutputs(skillResult, cwd, io.mkdir, io.writeFile);

  await writeArcIgnoreBlocks(cwd, skillGitignoreEntries(skillResult.targetDirs), io.readFile, io.writeFile, io);

  // Write updated manifest with NEW install_config and pristine store
  await ensureDir(internalDir, io.mkdir);
  const newManifest: Manifest = {
    schema_version: MANIFEST_SCHEMA_VERSION,
    framework_version: getFrameworkVersion(),
    installed_at: manifest.installed_at,
    install_config: buildInstallConfig(newInstallConfig),
    files: newManifestFiles,
  };
  await writeManifest(manifestPath, newManifest);
  await atomicWriteJson(pristineStorePath, newPristineStore);

  return {
    ...fileChanges,
    checkBootstrap,
    keptByUser,
    ...reportDetails,
  };
}

/** refuse to rewrite an installation with an older package, whose files would replace the newer ones it holds */
export function refuseOlderPackage(installedVersion: string): void {
  const packageVersion = getFrameworkVersion();
  if (!semverLt(packageVersion, installedVersion)) return;
  throw new UserFacingError({
    code: "MANIFEST_VERSION_UNSUPPORTED",
    whatHappened: "Cannot reconfigure from an older ARC version",
    why: `The installed version (${installedVersion}) is newer than the current CLI version (${packageVersion}). `
      + "Reconfiguring would put older files back and remove ones the older version does not have.",
    whatToDo: `Use arc CLI version ${installedVersion} or newer, then retry \`arc init --reconfigure\`.`,
  });
}

async function planReconfigure(options: {
  cwd: string;
  arcDir: string;
  manifestPath: string;
  pristineStorePath: string;
  io: IOContext;
  manifest: Manifest;
  installed: InstallResolution["installed"];
  renderCtx: RenderContext;
}): Promise<FileChangePlan> {
  const { cwd, arcDir, manifestPath, pristineStorePath, io, manifest, installed, renderCtx } = options;
  // Load pristine store
  let pristineStore: Record<string, string> = {};
  try {
    const raw = await io.readFile(pristineStorePath);
    try {
      pristineStore = JSON.parse(raw) as Record<string, string>;
    } catch {
      // Invalid JSON — proceed with empty store (rebuild during apply)
    }
  } catch {
    // Missing pristine store — proceed with empty
  }
  // Refuse before any preview, prompt, or write over a symbolic link on a path it writes, over uncommitted changes to
  // the files it writes, or over files already at the paths it adds, then where merging a customized file with no
  // baseline would drop its upstream changes
  const currentCopies = await readRaisedCopies(arcDir, manifest, installed, io.readFile);
  const initialPlan = buildChangePlan(manifest, installed, pristineStore, currentCopies);
  await refuseUnsafePlanWrites({
    plan: initialPlan, cwd, arcDir, manifestPath, renderCtx, exec: io.exec, readFile: io.readFile,
    command: "reconfigure",
  });
  const missing = await resolveMissingBaselines(initialPlan, manifest, arcDir, { readFile: io.readFile }, renderCtx);
  if (missing.edits.length > 0) {
    throw missingBaselineError(missing.edits, "reconfigure");
  }
  Object.assign(pristineStore, missing.recovered);

  // Build change plan (pure computation — old manifest vs new file list)
  return buildChangePlan(manifest, installed, pristineStore, currentCopies);
}

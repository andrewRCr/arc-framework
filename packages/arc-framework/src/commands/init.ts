/**
 * Init command — install ARC framework in a project.
 *
 * Fresh install only — scaffolds the full `.arc/` directory with templates,
 * configuration, and git integration. If ARC is already installed, errors
 * with guidance to use `arc join` or `arc update` instead.
 */

import { openPersonalIdentityStore, preparePersonalIdentitySetup, type PersonalIdentitySetupOptions } from "../lib/personal-identity-setup.js";
import type { Store } from "../lib/store/contract.js";
import type { StoreCreationDesignationResult } from "../lib/store/commands.js";
import { createStore, runStoreCreationDesignation } from "../lib/store/create.js";
import { createDefaultStorePorts } from "../lib/store/default-ports.js";
import { projectPull } from "../lib/store/operational-sync-bindings.js";
import { mintProjectIdentity } from "../lib/store/project-identity.js";
import type { Remedy } from "../lib/store/refusal.js";
import { createStoreCommandPorts } from "./store-ports.js";
import { join, dirname, relative, sep } from "node:path";
import {
  ensureDir, writeArcIgnoreBlocks, preflightIgnoreFiles,
} from "../lib/template/index.js";
import { CROSS_WU_INSTANCE_FILES, configureGitIntegration, runPostInitSetup } from "../lib/setup.js";
import { zedProjectionSettingsMessage } from "../lib/editor-settings.js";
import type { InitPromptResult } from "../prompts/init-prompts.js";
import type { Manifest, Recipe, CoreIO } from "../lib/types.js";
import {
  generateSkills,
  writeSkillOutputs,
  skillGitignoreEntries,
  detectExistingSkillDirs,
} from "../lib/skills/index.js";
import { getFrameworkVersion } from "../lib/version.js";
import {
  ARC_CONFIG_SUFFIX,
  INTERNAL_DIR_SEGMENTS, MANIFEST_FILENAME, PRISTINE_FILENAME,
  MANIFEST_SCHEMA_VERSION,
} from "../lib/constants.js";
import {
  buildConfigMap,
  buildConfigKeyOverrides,
  buildInstallConfig,
  buildTokenMap,
} from "../lib/config/index.js";
import { buildManifestFiles } from "../lib/classification.js";
import { renderTemplate, type RenderContext } from "../lib/manifest/apply.js";
import { claimedSkillNames, resolveInstallSet, type InstallResolution } from "../lib/template/claims-resolution.js";
import { UserFacingError } from "../lib/errors.js";
import { atomicWriteJson } from "../lib/fs.js";
import {
  findOccupiedPaths, findSymlinkedWritePaths, occupiedPathsError, symlinkedWritePathsError, writeManifest,
} from "../lib/manifest/index.js";
import {
  nodeEditorDocumentsFs, writeEditorDocumentsOrThrow, type EditorDocumentsWriter,
} from "../lib/schema-command/editor-documents.js";
import { applyExecutableInstallPermissions, isExecutableInstallPath } from "../lib/install-permissions.js";
import { materializeArcPath, resolveArcPath } from "../lib/layout/index.js";
import { listPackageFiles, type PackageListingFs } from "../lib/template/package-listing.js";
import { refuseAmbiguousInstallClaims } from "../lib/template/recipe.js";

// --- Types ---

/** Filesystem access check — resolves if path exists, rejects otherwise. */
export type AccessFn = (path: string) => Promise<void>;

/** Set file permissions (mode is octal, e.g. 0o755). */
export type ChmodFn = (path: string, mode: number) => Promise<void>;

/**
 * Atomically create a file, rejecting with a `NodeJS.ErrnoException` whose
 * `code` is `"EEXIST"` when the path already exists. Used for the init lock.
 */
export type ExclusiveCreateFn = (path: string, content: string) => Promise<void>;

/** Remove a file (unlink). Used to release the init lock. */
export type RemoveFileFn = (path: string) => Promise<void>;

/** Bundled I/O dependencies for testability. */
export interface IOContext extends CoreIO {
  writeEditorDocuments?: EditorDocumentsWriter;
  access: AccessFn;
  chmod: ChmodFn;
  exclusiveCreate: ExclusiveCreateFn;
  removeFile: RemoveFileFn;
}

// --- Installation Detection ---

/**
 * Check whether ARC is already installed in the given directory.
 *
 * Checks for `.arc/system/arc-config.yml` at the given root.
 *
 * @param cwd - Repository root directory
 * @param access - Injectable access check function
 * @returns true if ARC is installed
 */
export async function isArcInstalled(
  cwd: string,
  access: AccessFn,
): Promise<boolean> {
  try {
    await access(join(materializeArcPath(cwd, resolveArcPath({ kind: "arc-root" })), ...ARC_CONFIG_SUFFIX));
    return true;
  } catch {
    return false;
  }
}

// --- Orchestrator ---

/** Options for the init orchestrator. */
export interface InitOptions extends PersonalIdentitySetupOptions {
  cwd: string;
  io: IOContext;
  templateDir: string;
  fs?: PackageListingFs;
  /** CLI-internal templates directory (user templates, etc.). */
  internalTemplateDir: string;
  recipe: Recipe;
  /** Prompt results, or null if user cancelled. */
  prompts: InitPromptResult | null;
  /** Resolved identity, or null if cancelled/unavailable. */
  identityResult: string | null;
  /** Cancellation before the installation writes begin. */
  signal?: AbortSignal;
  /** Designates the state remote at creation; defaults to the checkout's ref store commands. */
  designateStateRemote?: () => Promise<StoreCreationDesignationResult>;
}

/** Result from a successful init run. */
export interface InitResult {
  stateOffBranch?: boolean;
  hookSetupMessages?: string[];
  zedSettingsMessage?: string;
  filesWritten: string[];
  tools: string[];
  team_mode: boolean;
}


/**
 * Run the init command orchestration.
 *
 * Coordinates file rendering, config writing, skill generation, and identity
 * storage. Errors if ARC is already installed. All I/O goes through the
 * IOContext for testability.
 *
 * @param options - Init options with all dependencies injected
 * @returns Init result, or null if user cancelled
 * @throws UserFacingError with code 'ALREADY_INSTALLED' if ARC is already installed
 * @throws UserFacingError with code 'manifest.install-path-symlinked' if a path it would write, or a directory
 *   above one inside the project, is a symbolic link
 * @throws UserFacingError with code 'manifest.install-paths-occupied' if files ARC did not install already hold
 *   other content at paths it would write
 * @throws UserFacingError with code 'INIT_IN_PROGRESS' if another init holds the lock file
 * @throws UserFacingError with code 'init.state-remote' if, on the store path, the state remote cannot be designated or a
 *   designated one pulled
 */
export async function runInit(options: InitOptions): Promise<InitResult | null> {
  const { cwd, io, templateDir, internalTemplateDir, recipe, prompts, identityResult, signal } = options;

  if (!prompts) return null;

  // Validate the complete template projection before acquiring the init lock
  // or performing any other filesystem effect.
  const config = buildConfigMap(prompts);
  const listing = await listPackageFiles(templateDir, options.fs);
  const { installed, ambiguous } = resolveInstallSet(recipe, listing, config);
  refuseAmbiguousInstallClaims(ambiguous);

  signal?.throwIfAborted();
  const lockPath = join(cwd, ".arc-init.lock");

  // Acquire the init lock. While another `arc init` holds the lock, installed
  // state is indeterminate — the holder may have written arc-config.yml but
  // still be mid-install — so a held lock always reports INIT_IN_PROGRESS, a
  // structured outcome instead of a raw filesystem error from a mid-install
  // collision. A retry after the lock clears detects a completed install.
  try {
    await io.exclusiveCreate(
      lockPath,
      `pid=${process.pid}\nstarted_at=${new Date().toISOString()}\n`,
    );
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "EEXIST") {
      throw err;
    }
    throw new UserFacingError({
      code: "INIT_IN_PROGRESS",
      whatHappened: "Another arc init appears to be in progress in this directory",
      why: "The lock file .arc-init.lock exists.",
      whatToDo: "Wait for the other init to finish, then re-run 'arc init' if needed.\nIf a previous init crashed, delete .arc-init.lock and retry.",
    });
  }

  try {
    signal?.throwIfAborted();
    const installedAlready = await isArcInstalled(cwd, io.access);
    signal?.throwIfAborted();
    if (installedAlready) {
      throw new UserFacingError({
        code: "ALREADY_INSTALLED",
        whatHappened: "ARC is already installed in this project",
        why: "The .arc/system/arc-config.yml file already exists.",
        whatToDo: "To change settings: arc init --reconfigure\nTo join as a developer: arc join\nTo update framework files: arc update",
      });
    }

    // On the store path, the state remote is designated, or a designated one pulled, before the first store read, and
    // the project ID minted before any install write, so a refused init leaves one ID for its re-run to keep.
    const store = options.store ?? (identityResult === null
      ? createStore(createDefaultStorePorts({ checkoutRoot: cwd, exec: io.exec }))
      : openPersonalIdentityStore(cwd, io.exec, identityResult));
    if (store.capabilities.stateOffBranch) {
      await prepareStateRemote(store, options.designateStateRemote ?? (() => runStoreCreationDesignation(createStoreCommandPorts(cwd))));
    }
    signal?.throwIfAborted();
    const preparedIdentity = identityResult === null ? null : await preparePersonalIdentitySetup({
      ...options, store, identity: identityResult, command: "init",
    });
    signal?.throwIfAborted();
    if (store.capabilities.stateOffBranch) await mintProjectIdentity(store);

    const arcDir = materializeArcPath(cwd, resolveArcPath({ kind: "arc-root" }));

    const renderCtx = {
      templateDir, config, tokens: buildTokenMap(prompts), configKeyOverrides: buildConfigKeyOverrides(prompts),
    };
    const renderedFiles = await renderInstallFiles(installed, renderCtx, io.readFile);
    const internalDir = join(arcDir, ...INTERNAL_DIR_SEGMENTS);
    await preflightInitWrites({ cwd, arcDir, internalDir, renderedFiles, io,
      identityDirName: preparedIdentity === null ? identityResult : null });

    // Once writes begin, finish the install under the lock to avoid a partial projection.
    signal?.throwIfAborted();
    const { filesWritten, manifestFiles, pristineStore } = await writeInstallFiles(arcDir, renderedFiles, io);
    const manifest: Manifest = {
      schema_version: MANIFEST_SCHEMA_VERSION,
      framework_version: getFrameworkVersion(),
      installed_at: new Date().toISOString(),
      install_config: buildInstallConfig(prompts),
      files: manifestFiles,
    };
    await ensureDir(internalDir, io.mkdir);
    await writeInitState(cwd, internalDir, manifest, pristineStore, io);

    await applyExecutableInstallPermissions(arcDir, filesWritten, io.chmod);

    // Git integration (hooks path)
    const hookSetupMessages = await configureGitIntegration({
      cwd, exec: io.exec, readFile: io.readFile, writeFile: io.writeFile, access: io.access,
    });

    // Skill generation — copy canonical skills to per-tool directories
    // Detect pre-existing skill dirs so universal tools (codex, cursor, etc.)
    // resolve to their native directory instead of the fallback .agents/skills/
    const existingSkillDirs = await detectExistingSkillDirs(cwd, io.access);
    const skillResult = await generateSkills(
      prompts.tools,
      join(templateDir, "system", ".internal", "skills"),
      existingSkillDirs,
      cwd,
      { readFile: io.readFile },
      claimedSkillNames(recipe, listing),
    );
    await writeSkillOutputs(skillResult, cwd, io.mkdir, io.writeFile);

    await writeArcIgnoreBlocks(cwd, skillGitignoreEntries(skillResult.targetDirs), io.readFile, io.writeFile, io);

    // Set role — init is always the maintainer (contributors use arc join)
    await io.exec("git", ["config", "--local", "arc.role", "maintainer"]);

    // Identity and user directory setup
    const stateOffBranch = await runPostInitSetup({
      arcDir, internalTemplateDir, io, identityResult, preparedIdentity,
    });

    return {
      ...(hookSetupMessages.length > 0 ? { hookSetupMessages } : {}),
      ...(store.capabilities.stateOffBranch ? { stateOffBranch: true } : {}),
      ...(stateOffBranch ? { zedSettingsMessage: zedProjectionSettingsMessage() } : {}),
      filesWritten,
      tools: prompts.tools,
      team_mode: prompts.team_mode,
    };
  } finally {
    await io.removeFile(lockPath).catch(() => {});
  }
}

type RenderedInstallFile = InstallResolution["installed"][number] & { renderedContent: string };

async function renderInstallFiles(
  installed: InstallResolution["installed"], context: RenderContext, readFile: IOContext["readFile"],
): Promise<RenderedInstallFile[]> {
  const renderedFiles: RenderedInstallFile[] = [];
  for (const entry of installed) {
    const renderedContent = await renderTemplate(
      context.templateDir, entry.templatePath, context.tokens, context.config, context.configKeyOverrides, readFile,
    );
    renderedFiles.push({ ...entry, renderedContent: isExecutableInstallPath(entry.outputPath)
      ? renderedContent.replaceAll("\r\n", "\n") : renderedContent });
  }
  return renderedFiles;
}

async function preflightInitWrites(options: {
  cwd: string;
  arcDir: string;
  internalDir: string;
  renderedFiles: RenderedInstallFile[];
  io: IOContext;
  identityDirName: string | null;
}): Promise<void> {
  const { cwd, arcDir, internalDir, renderedFiles, io, identityDirName } = options;
  const arcRoot = relative(cwd, arcDir).split(sep).join("/");
  const linked = await findSymlinkedWritePaths(cwd, [
    ...renderedFiles.map((file) => join(arcDir, file.outputPath)),
    join(internalDir, MANIFEST_FILENAME), join(internalDir, PRISTINE_FILENAME),
    ...(identityDirName
      ? CROSS_WU_INSTANCE_FILES.map((filename) => join(arcDir, "user", identityDirName, filename)) : []),
  ]);
  if (linked.length > 0) {
    throw symlinkedWritePathsError(linked, "init");
  }
  const occupied = await findOccupiedPaths(cwd, renderedFiles.map((file) => ({
    path: `${arcRoot}/${file.outputPath}`, content: file.renderedContent,
  })), io.readFile);
  if (occupied.length > 0) {
    throw occupiedPathsError(occupied, "init");
  }

  await preflightIgnoreFiles(cwd, io.readFile, io);
}

async function writeInstallFiles(arcDir: string, renderedFiles: RenderedInstallFile[], io: IOContext): Promise<{
  filesWritten: string[];
  manifestFiles: Manifest["files"];
  pristineStore: Record<string, string>;
}> {
  const fileContents: Record<string, string> = {};
  const pristineStore: Record<string, string> = {};
  for (const { outputPath, classification, renderedContent } of renderedFiles) {
    const destPath = join(arcDir, outputPath);
    await ensureDir(dirname(destPath), io.mkdir);
    await io.writeFile(destPath, renderedContent);
    fileContents[outputPath] = renderedContent;
    if (classification !== "Scaffolded") pristineStore[outputPath] = renderedContent;
  }
  return {
    filesWritten: renderedFiles.map(({ outputPath }) => outputPath),
    manifestFiles: buildManifestFiles(fileContents, renderedFiles),
    pristineStore,
  };
}

/** Designate the state remote at creation and acquire its registry before init can mint an identity. */
async function prepareStateRemote(store: Store, designate: () => Promise<StoreCreationDesignationResult>): Promise<void> {
  const designation = await designate();
  if (designation.status === "refused") {
    const refusal = designation.refusal.code === "store" ? designation.refusal.refusal : designation.refusal;
    throw stateRemoteError("ARC could not designate this project's state remote", refusal);
  }
  if (designation.status === "confirmation-needed") throw stateRemoteError("ARC could not designate this project's state remote", designation);
  if (designation.result.state === "local") return;
  const pulled = await store.pull();
  if (pulled.status === "refused") throw stateRemoteError("ARC could not pull the designated state remote", pulled.refusal);
  const failed = pulled.result.pulls.find(outcome => outcome.status === "failed");
  if (failed) throw stateRemoteError(`ARC could not pull state remote ${failed.remote}`, failed.failure);
  const result = projectPull(pulled.result);
  if (result.status === "incomplete") throw stateRemoteError("ARC could not pull the designated state remote", result);
  if (result.status === "designation-needed") throw stateRemoteError("ARC could not pull the designated state remote", {
    condition: `Remote ${result.remote} needs a store designation.`, remedy: result.remedy,
  });
  // Read sources can supply the project identity only when there is no publisher.
  const publisher = pulled.result.pulls.find(({ role }) => role === "state");
  const notice = (publisher?.notices ?? result.notices)?.find(item => "ref" in item && item.ref === "refs/arc/project/registry");
  if (notice) throw stateRemoteError("ARC could not pull the project registry", notice);
}

function stateRemoteError(whatHappened: string, cause: { condition: string; remedy: Remedy }): UserFacingError {
  return new UserFacingError({ code: "init.state-remote", whatHappened, why: cause.condition,
    whatToDo: `${cause.remedy.text}\nThen re-run 'arc init'.` });
}

// --- Post-Init Messaging ---

async function writeInitState(
  cwd: string, internalDir: string, manifest: Manifest, pristineStore: Record<string, string>, io: IOContext,
): Promise<void> {
  await writeManifest(join(internalDir, MANIFEST_FILENAME), manifest);
  await atomicWriteJson(join(internalDir, PRISTINE_FILENAME), pristineStore);
  await writeEditorDocumentsOrThrow(cwd, io.exec, nodeEditorDocumentsFs, undefined, io.writeEditorDocuments);
}

/** state how code review runs in a new install, what it reaches and needs, and how to change it. */
function reviewPostureLines(): string[] {
  return [
    "Code review runs locally by default: before a change is published, an",
    "evaluator in a fresh context (delegated-agent) reviews it. To change",
    "that, set review.standard_sources in .arc/system/arc-config.yml.",
    "",
    "  - Reviewed: a design unit delivered as one change, and a changed Errand",
    "    under branch.protection: full. An Errand under partial protection is",
    "    not reviewed.",
    "  - Needs: an origin that names a repository, reachable from here, and an",
    "    authenticated gh to look up the branch's pull requests.",
    "  - Off: review.standard_sources: [] turns standard review off. A review",
    "    already under way can still stop the work: run it, cancel it or",
    "    answer it. A design unit that holds a stored hosted reservation",
    "    keeps it.",
    "  - Hosted: add coderabbit-pr or codex-pr to the list. Each needs its",
    "    provider and a pull request.",
    "  - Private delivery plans: before the first review, set [] at any review",
    "    scope, or list a hosted source ahead of delegated-agent and run the",
    "    review whole-target.",
  ];
}

/**
 * Build the post-init message displayed after successful initialization.
 *
 * Two paths: skill invocation (primary) and copy-paste fallback for tools
 * that don't support skill discovery. The restart note exists because most
 * tools need a restart before newly installed skills become available.
 *
 * @param result - Result from a successful init run
 * @returns Formatted message string ready for display
 */
export function buildPostInitMessage(result: InitResult): string {
  const lines: string[] = [];

  const fileCount = result.filesWritten.length;
  lines.push(`ARC installed in .arc/ (${fileCount} ${fileCount === 1 ? "file" : "files"})`);
  for (const message of result.hookSetupMessages ?? []) lines.push("", message);
  if (result.zedSettingsMessage !== undefined) lines.push("", result.zedSettingsMessage);

  if (result.tools.length > 0) {
    lines.push("");
    lines.push(
      "Next: Restart your AI tool so the new /arc-setup skill is available, then run it.",
    );
    lines.push("");
    lines.push("  If your tool doesn't support skills, paste this prompt instead:");
  } else {
    lines.push("");
    lines.push("Next: Start a conversation with your AI tool and paste this prompt:");
  }

  lines.push("");
  lines.push(
    '  "Read .arc/reference/agent-briefs/AGENT-BRIEF.ARC.md for context, then follow',
  );
  lines.push(
    '   .arc/system/workflows/arc/initial-setup/01_verify-and-configure.md"',
  );

  if (result.team_mode) {
    lines.push("");
    lines.push("Team mode enabled. Other developers join by running 'arc join'");
    lines.push("in this repository after cloning.");
  }

  lines.push("", ...reviewPostureLines());

  return lines.join("\n");
}

/**
 * Join command — set up a developer workspace in an existing ARC project.
 *
 * Unlike `arc init` (which scaffolds the full `.arc/` directory), `arc join`
 * configures personal workspace: role, identity, hooks, skills, user directory.
 * Requires an existing ARC installation (`.arc/system/arc-config.yml`).
 */

import { preparePersonalIdentitySetup, type PersonalIdentitySetupOptions } from "../lib/personal-identity-setup.js";
import { join } from "node:path";
import { writeArcIgnoreBlocks, preflightIgnoreFiles } from "../lib/template/index.js";
import { configureGitIntegration, runPostInitSetup } from "../lib/setup.js";
import { zedProjectionSettingsMessage } from "../lib/editor-settings.js";
import {
  generateSkills,
  writeSkillOutputs,
  skillGitignoreEntries,
  removeArcSkills,
  removeUnchangedSkillCopies,
  usedSkillCopies,
  writtenSkillDirs,
  skillSourceName,
  detectExistingSkillDirs,
  resolveSkillTargets,
  type SkillCopyCleanup,
} from "../lib/skills/index.js";
import { hashContent, readManifest } from "../lib/manifest/index.js";
import { ARC_CONFIG_SUFFIX, INTERNAL_DIR_SEGMENTS, MANIFEST_FILENAME } from "../lib/constants.js";
import { materializeArcPath, resolveArcPath } from "../lib/layout/index.js";
import type { CoreIO } from "../lib/types.js";
import { UserFacingError } from "../lib/errors.js";
import {
  nodeEditorDocumentsFs, writeEditorDocumentsOrThrow, type EditorDocumentsWriter,
} from "../lib/schema-command/editor-documents.js";
import type { SkillRemovalIO } from "../lib/skills/index.js";

// --- Types ---

/** Filesystem access check — resolves if path exists, rejects otherwise. */
export type AccessFn = (path: string) => Promise<void>;

/** Bundled I/O dependencies for testability. */
export interface JoinIOContext extends CoreIO {
  writeEditorDocuments?: EditorDocumentsWriter;
  access: AccessFn;
}

/** Prompt results for the join command. */
export interface JoinPromptResult {
  role: "maintainer" | "contributor";
  tools: string[];
}

/** Options for the join orchestrator. */
export interface JoinOptions extends PersonalIdentitySetupOptions {
  cwd: string;
  io: JoinIOContext;
  templateDir: string;
  /** Names of package skill sources matched by the install claims. */
  skillNames: readonly string[];
  internalTemplateDir: string;
  prompts: JoinPromptResult;
  identityResult: string | null;
}

/** Result from a successful join run. */
export interface JoinResult {
  hookSetupMessages?: string[];
  zedSettingsMessage?: string;
  role: "maintainer" | "contributor";
  tools: string[];
  identity: string | null;
  stateOffBranch: boolean;
  /** Skill directories removed from tools this checkout no longer uses. */
  removedSkills: string[];
  /** Skill directories left in place because they hold content ARC did not install. */
  keptSkills: string[];
}

// --- Earlier tools ---

/** read the tools this checkout last selected, or none when its Git config records none */
export async function readRecordedTools(exec: JoinIOContext["exec"]): Promise<string[]> {
  try {
    const { stdout } = await exec("git", ["config", "--get", "arc.tools"]);
    return stdout.split(",").map((tool) => tool.trim()).filter(Boolean);
  } catch {
    return [];
  }
}

interface LeftoverSkillOptions {
  cwd: string;
  io: JoinIOContext;
  templateDir: string;
  skillNames: readonly string[];
  /** tools recorded for this checkout before the switch */
  recordedTools: readonly string[];
  existingSkillDirs: readonly string[];
  /** directories the new selection writes to */
  usedDirs: readonly string[];
  /** copies the new selection loads, from `usedSkillCopies` */
  usedCopies: ReadonlySet<string>;
}

/** remove the copies ARC made for the recorded and the installed tools outside the directories still in use */
async function removeLeftoverSkillCopies(options: LeftoverSkillOptions): Promise<SkillCopyCleanup> {
  const { cwd, io, templateDir, skillNames, recordedTools, existingSkillDirs, usedDirs, usedCopies } = options;
  // with no tools selected, as when only the role changes, the installed tools stay in use
  if (usedDirs.length === 0) return { removed: [], kept: [] };
  const arcDir = materializeArcPath(cwd, resolveArcPath({ kind: "arc-root" }));
  // init records its tools only in the manifest, and a damaged one must not stop the switch
  const manifest = await readManifest(join(arcDir, ...INTERNAL_DIR_SEGMENTS, MANIFEST_FILENAME), io.readFile).catch(() => null);
  const skillDirs = writtenSkillDirs([...recordedTools, ...manifest?.install_config.tools ?? []], existingSkillDirs)
    .filter((dir) => !usedDirs.includes(dir));
  if (skillDirs.length === 0) return { removed: [], kept: [] };

  const installedHashes = new Map<string, string[]>();
  for (const name of skillNames) {
    installedHashes.set(name, [hashContent(await io.readFile(join(templateDir, "system", ".internal", "skills", name, "SKILL.md")))]);
  }
  // the manifest also names skills this version no longer ships
  for (const [path, { pristine_hash: installed }] of Object.entries(manifest?.files ?? {})) {
    const name = skillSourceName(path);
    if (name !== undefined && installed !== undefined) installedHashes.set(name, [...installedHashes.get(name) ?? [], installed]);
  }
  return removeUnchangedSkillCopies({ cwd, skillDirs, installedHashes, usedCopies, readFile: io.readFile });
}

// --- Orchestrator ---

/**
 * Run the join command orchestration.
 *
 * Verifies an existing ARC installation, then configures the developer's
 * personal workspace: role in git config, git integration (hooks path),
 * skills, gitignore block, identity, and user directory.
 *
 * @param options - Join options with all dependencies injected
 * @returns Join result
 * @throws UserFacingError with code 'NO_ARC_INSTALLATION' if `.arc/` doesn't exist
 */
export async function runJoin(options: JoinOptions): Promise<JoinResult> {
  const { cwd, io, templateDir, skillNames, internalTemplateDir, prompts, identityResult } = options;

  // Verify ARC installation exists
  try {
    await io.access(join(materializeArcPath(cwd, resolveArcPath({ kind: "arc-root" })), ...ARC_CONFIG_SUFFIX));
  } catch {
    throw new UserFacingError({
      code: "NO_ARC_INSTALLATION",
      whatHappened: "No ARC installation found",
      why: "The .arc/system/arc-config.yml file does not exist in this project.",
      whatToDo: "Run 'arc init' to set up this project first.",
    });
  }

  await preflightIgnoreFiles(cwd, io.readFile, io);

  const preparedIdentity = identityResult === null ? null : await preparePersonalIdentitySetup({
    ...options, identity: identityResult, command: "join",
  });
  const arcDir = materializeArcPath(cwd, resolveArcPath({ kind: "arc-root" }));

  // Set role in git config
  await io.exec("git", ["config", "--local", "arc.role", prompts.role]);

  // Set identity in git config (before shared setup which also sets it)
  if (identityResult && preparedIdentity === null) {
    await io.exec("git", ["config", "--local", "arc.identity", identityResult]);
  }

  // Git integration (hooks path)
  const hookSetupMessages = await configureGitIntegration({
    cwd, exec: io.exec, readFile: io.readFile, writeFile: io.writeFile, access: io.access,
  });

  // Skill generation — detect pre-existing dirs so universal tools resolve to native dirs
  const existingSkillDirs = await detectExistingSkillDirs(cwd, io.access);
  const skillResult = await generateSkills(
    prompts.tools,
    join(templateDir, "system", ".internal", "skills"),
    existingSkillDirs,
    cwd,
    { readFile: io.readFile },
    skillNames,
  );
  await writeSkillOutputs(skillResult, cwd, io.mkdir, io.writeFile);

  await writeArcIgnoreBlocks(cwd, skillGitignoreEntries(skillResult.targetDirs), io.readFile, io.writeFile, io);

  // User directory and session templates
  const stateOffBranch = await runPostInitSetup({
    arcDir, internalTemplateDir, io, identityResult, preparedIdentity,
  });

  await writeEditorDocumentsOrThrow(cwd, io.exec, nodeEditorDocumentsFs, undefined, io.writeEditorDocuments);

  // clean up just before recording the new tools, so a join that stops earlier leaves the old ones working
  const leftover = await removeLeftoverSkillCopies({
    cwd, io, templateDir, skillNames, existingSkillDirs, recordedTools: await readRecordedTools(io.exec),
    usedDirs: skillResult.targetDirs, usedCopies: await usedSkillCopies(cwd, skillResult.targetDirs, skillNames),
  });

  // Persist tool selection for future reconfigure
  if (prompts.tools.length > 0) {
    await io.exec("git", ["config", "--local", "arc.tools", prompts.tools.join(",")]);
  }

  return {
    ...(hookSetupMessages.length > 0 ? { hookSetupMessages } : {}),
    ...(stateOffBranch ? { zedSettingsMessage: zedProjectionSettingsMessage() } : {}),
    role: prompts.role,
    tools: prompts.tools,
    identity: identityResult,
    stateOffBranch,
    removedSkills: leftover.removed,
    keptSkills: leftover.kept,
  };
}

// --- Join Reconfigure ---

/** Options for the join reconfigure orchestrator. */
export interface JoinReconfigureOptions {
  cwd: string;
  io: JoinIOContext;
  templateDir: string;
  /** Names of package skill sources matched by the install claims. */
  skillNames: readonly string[];
  /** New role and tools from prompts. */
  prompts: JoinPromptResult;
  /** Previous tools from git config arc.tools. */
  previousTools: string[];
  /** Injectable I/O for file removal (testability). */
  removeIO: SkillRemovalIO;
}

/** Result from a join reconfigure run. */
export interface JoinReconfigureResult {
  role: "maintainer" | "contributor";
  tools: string[];
  /** Skill directories removed during cleanup. */
  removedSkills: string[];
  /** Skill directories left in place because they hold content ARC did not install. */
  keptSkills: string[];
}

/**
 * Run the join reconfigure orchestration.
 *
 * Updates role and tools for an existing developer workspace. Safely removes
 * ARC-generated skill files from directories that are no longer targeted,
 * then regenerates skills for the new tool selection. Outside the directories
 * of the recorded tools, only copies that match what ARC installed are removed.
 *
 * @param options - Reconfigure options with all dependencies injected
 * @returns Reconfigure result
 * @throws UserFacingError with code 'NO_ARC_INSTALLATION' if `.arc/` doesn't exist
 */
export async function runJoinReconfigure(
  options: JoinReconfigureOptions,
): Promise<JoinReconfigureResult> {
  const { cwd, io, templateDir, skillNames, prompts, previousTools, removeIO } = options;

  // Verify ARC installation exists
  try {
    await io.access(join(materializeArcPath(cwd, resolveArcPath({ kind: "arc-root" })), ...ARC_CONFIG_SUFFIX));
  } catch {
    throw new UserFacingError({
      code: "NO_ARC_INSTALLATION",
      whatHappened: "No ARC installation found",
      why: "The .arc/system/arc-config.yml file does not exist in this project.",
      whatToDo: "Run 'arc init' to set up this project first.",
    });
  }

  await preflightIgnoreFiles(cwd, io.readFile, io);

  // Update role in git config
  await io.exec("git", ["config", "--local", "arc.role", prompts.role]);

  // Resolve OLD skill target directories for cleanup
  const existingSkillDirs = await detectExistingSkillDirs(cwd, io.access);
  const oldTargets = previousTools.length > 0
    ? resolveSkillTargets(previousTools, existingSkillDirs)
    : [];
  const oldTargetDirs = oldTargets.map((t) => t.skillDir);

  // Generate NEW skills
  const skillResult = await generateSkills(
    prompts.tools,
    join(templateDir, "system", ".internal", "skills"),
    existingSkillDirs,
    cwd,
    { readFile: io.readFile },
    skillNames,
  );
  const newTargetDirs = new Set(skillResult.targetDirs);

  // Write new skill files
  await writeSkillOutputs(skillResult, cwd, io.mkdir, io.writeFile);

  // Update the ignore blocks with the new skill directories
  await writeArcIgnoreBlocks(cwd, skillGitignoreEntries(skillResult.targetDirs), io.readFile, io.writeFile, io);

  // clean up just before recording the new tools, so a switch that stops earlier leaves the old ones working
  const dirsToClean = oldTargetDirs.filter((d) => !newTargetDirs.has(d));
  const usedCopies = await usedSkillCopies(cwd, skillResult.targetDirs, skillNames);
  const removedSkills = await removeArcSkills(dirsToClean, cwd, removeIO, skillNames, usedCopies);
  const leftover = await removeLeftoverSkillCopies({
    cwd, io, templateDir, skillNames, existingSkillDirs, recordedTools: previousTools, usedDirs: skillResult.targetDirs, usedCopies,
  });

  // Persist new tool selection
  if (prompts.tools.length > 0) {
    await io.exec("git", ["config", "--local", "arc.tools", prompts.tools.join(",")]);
  } else {
    // Clear tools config if no tools selected
    try {
      await io.exec("git", ["config", "--local", "--unset", "arc.tools"]);
    } catch {
      // Already unset — ignore
    }
  }

  return {
    role: prompts.role,
    tools: prompts.tools,
    removedSkills: [...removedSkills, ...leftover.removed],
    keptSkills: leftover.kept,
  };
}

// --- Post-Join Message ---

/**
 * Build the post-join message displayed after successful workspace setup.
 *
 * Includes workspace setup notices, a restart cue when tools are configured,
 * and guidance for the identity's storage backend when an identity is set.
 *
 * @param result - Result from a successful join run
 * @returns Formatted message string ready for display
 */
export function buildPostJoinMessage(result: JoinResult): string {
  const lines: string[] = [];

  lines.push(`Joined as ${result.role}.`);
  for (const message of result.hookSetupMessages ?? []) lines.push("", message);
  if (result.zedSettingsMessage !== undefined) lines.push("", result.zedSettingsMessage);

  if (result.tools.length > 0) {
    lines.push("");
    lines.push(
      "Next: Restart your AI tool so the new /arc-session skill is available, then run it.",
    );
  }

  if (result.identity && result.stateOffBranch) {
    lines.push(
      "",
      `Personal context lives in .arc/user/${result.identity}/ and is stored rather than`,
      "carried by commits.",
      "Use `arc sync` to synchronize your personal records through the store. It",
      "publishes and fetches them only when a state remote is designated.",
      "When you resume a design unit, session-init reads its session context",
      "from the design unit's meta.",
    );
  } else if (result.identity) {
    lines.push("");
    lines.push(
      `Personal session context lives in .arc/user/${result.identity}/ (gitignored). It`,
    );
    lines.push(
      "travels with your commits as user notes (a git notes ref), pushed and pulled",
    );
    lines.push(
      "by `arc sync` so you can resume work across machines.",
    );
  }

  return lines.join("\n");
}

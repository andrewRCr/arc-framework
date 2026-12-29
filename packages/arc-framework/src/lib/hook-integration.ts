/**
 * Hook manager integration for ARC CLI.
 *
 * Adds ARC hook calls (pre-commit, commit-msg, and pre-push) into the
 * configuration of a detected hook manager. Each manager has its own strategy:
 * - Husky: append shell commands to hook files in .husky/
 * - Lefthook: add command entries to lefthook.yml
 * - Pre-commit: add local repo hooks to .pre-commit-config.yaml
 *
 * All integrations are idempotent — safe to run multiple times.
 *
 * the YAML files keep their comments and layout. where an entry can't be added
 * without rewriting the rest, the file stays as it is and the entries are
 * reported.
 *
 * @module
 */

import { join, posix } from "node:path";
import yaml from "js-yaml";
import { INTERNAL_DIR_SEGMENTS } from "./constants.js";
import type { HookManagerResult } from "./hook-manager.js";
import { resolveArcPath } from "./layout/index.js";
import type { ReadFileFn, WriteFileFn } from "./template/index.js";
import { addToYamlText, readYaml } from "./yaml-text-update.js";

/** Relative path from repo root to the installed ARC Git hooks. */
export const ARC_GIT_HOOKS_DIR = posix.join(
  resolveArcPath({ kind: "arc-root" }),
  ...INTERNAL_DIR_SEGMENTS,
  "githooks",
);

/** Relative path from repo root to ARC's pre-commit hook. */
const ARC_PRE_COMMIT = posix.join(ARC_GIT_HOOKS_DIR, "pre-commit");

/** Relative path from repo root to ARC's commit-msg hook. */
const ARC_COMMIT_MSG = posix.join(ARC_GIT_HOOKS_DIR, "commit-msg");

const HUSKY_COMMIT_MSG = `${ARC_COMMIT_MSG} "$1"`;
const LEFTHOOK_COMMIT_MSG = `${ARC_COMMIT_MSG} "{1}"`;

/** Relative path from repo root to ARC's pre-push hook. */
const ARC_PRE_PUSH = posix.join(ARC_GIT_HOOKS_DIR, "pre-push");

/** Configuration rewrites, unresolved entries, and native installation instructions. */
export interface HookUpgradeReport { files: string[]; warnings: string[]; instructions: string[] }

/**
 * Upgrade existing generated entries without adding missing hooks.
 * @param detection - Detected native manager and configuration path
 * @param readFile - Configuration reader
 * @param writeFile - Configuration writer
 * @returns Rewritten files and actionable update notices
 */
export async function upgradeGeneratedHooks(
  detection: HookManagerResult, readFile: ReadFileFn, writeFile: WriteFileFn,
): Promise<HookUpgradeReport> {
  const report: HookUpgradeReport = { files: [], warnings: [], instructions: [] };
  if (detection.manager === "husky") return report;
  try {
    const content = await readFile(detection.configPath), parsed = readYaml(content);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("expected a configuration mapping");
    const config = parsed as LefthookConfig & PreCommitConfig, isLefthook = detection.manager === "lefthook";
    const changed = isLefthook ? upgradeLefthookDispatch(config, report, detection.configPath)
      : upgradePreCommitDispatch(config, report, detection.configPath);
    if (!changed) return report;
    const unsaved = await writeOrReport(detection.configPath, content, config, isLefthook ? LEFTHOOK_ENTRIES : PRE_COMMIT_ENTRIES, writeFile);
    report.warnings.push(...unsaved);
    if (unsaved.length === 0) report.files.push(detection.configPath);
  } catch (cause) {
    report.instructions = [];
    report.warnings.push(`${detection.configPath}: could not upgrade hook configuration (${cause instanceof Error ? cause.message : String(cause)}); repair the configuration and retry arc update.`);
  }
  return report;
}

function upgradeLefthookDispatch(config: LefthookConfig, report: HookUpgradeReport, path: string): boolean {
  const command = config["pre-push"]?.commands?.["arc-pre-push"];
  if (command === undefined) return false;
  if (command.run !== `${ARC_PRE_PUSH} {1} {2}`) {
    reportUnrecognizedHook(report, path, "arc-pre-push");
    return false;
  }
  if (command.use_stdin === true) return false;
  command.use_stdin = true;
  return true;
}

function upgradePreCommitDispatch(config: PreCommitConfig, report: HookUpgradeReport, path: string): boolean {
  let changed = false, recognized = false;
  for (const repo of config.repos ?? []) {
    if (repo.repo !== "local") continue;
    for (const hook of repo.hooks ?? []) {
      const outcome = upgradePreCommitHook(hook, report, path);
      recognized = outcome.recognized || recognized;
      changed = outcome.changed || changed;
    }
  }
  if (!recognized) return changed;
  const previous = config.default_install_hook_types ?? ["pre-commit"];
  const types = [...previous, ...ARC_HOOK_TYPES.filter(type => !previous.includes(type))];
  if (config.default_install_hook_types === undefined || types.length !== previous.length) {
    config.default_install_hook_types = types;
    report.instructions.push("Run pre-commit install to activate the configured Git hook types.");
    changed = true;
  }
  return changed;
}

function upgradePreCommitHook(hook: PreCommitHook, report: HookUpgradeReport, path: string): { recognized: boolean; changed: boolean } {
  const expected = ARC_PRE_COMMIT_HOOKS.find(entry => entry.id === hook.id);
  if (expected === undefined) return { recognized: false, changed: false };
  if (hook.entry !== expected.entry || (hook.id === "arc-commit-msg" && hook.files !== undefined && hook.files !== "^$")) {
    reportUnrecognizedHook(report, path, hook.id);
    return { recognized: false, changed: false };
  }
  const fields = hook.id === "arc-pre-commit" ? { pass_filenames: false, require_serial: true, always_run: true }
    : hook.id === "arc-pre-push" ? { always_run: true } : {};
  let changed = setHookFields(hook, fields);
  if (hook.id === "arc-commit-msg" && Object.hasOwn(hook, "files")) {
    delete hook.files;
    changed = true;
  }
  return { recognized: true, changed };
}

function reportUnrecognizedHook(report: HookUpgradeReport, path: string, id: string): void {
  report.warnings.push(`${path}: ${id} is not a recognized generated entry; left unchanged. Review its hook integration before retrying arc update.`);
}

function setHookFields(hook: PreCommitHook, fields: Record<string, unknown>): boolean {
  let changed = false;
  for (const [key, value] of Object.entries(fields)) {
    if (hook[key] === value) continue;
    hook[key] = value;
    changed = true;
  }
  return changed;
}

/**
 * Integrate ARC hooks into the detected hook manager's configuration.
 *
 * Dispatches to the appropriate strategy based on the detection result.
 * All strategies are idempotent — if ARC hooks are already present, no
 * changes are made and no files are written.
 *
 * @param detection - Hook manager detection result (from detectHookManager)
 * @param readFile - File reader (injectable for testing)
 * @param writeFile - File writer (injectable for testing)
 * @returns what is left for a person to do: entries to add by hand, and native installation when hook event types changed
 */
export async function integrateHooks(
  detection: HookManagerResult,
  readFile: ReadFileFn,
  writeFile: WriteFileFn,
): Promise<string[]> {
  switch (detection.manager) {
    case "husky":
      await integrateHusky(detection.configPath, readFile, writeFile);
      return [];
    case "lefthook":
      return integrateLefthook(detection.configPath, readFile, writeFile);
    case "pre-commit":
      return integratePreCommit(detection.configPath, readFile, writeFile);
  }
}

// -- Husky --

/**
 * Read a file, returning null if it doesn't exist.
 */
async function readFileOrNull(path: string, readFile: ReadFileFn): Promise<string | null> {
  try {
    return await readFile(path);
  } catch {
    return null;
  }
}

const HUSKY_SHEBANG = "#!/usr/bin/env sh\n";

async function integrateHusky(
  huskyDir: string,
  readFile: ReadFileFn,
  writeFile: WriteFileFn,
): Promise<void> {
  await integrateHuskyHook(
    join(huskyDir, "pre-commit"),
    ARC_PRE_COMMIT,
    readFile,
    writeFile,
  );
  await integrateHuskyHook(
    join(huskyDir, "commit-msg"),
    HUSKY_COMMIT_MSG,
    readFile,
    writeFile,
    ARC_COMMIT_MSG,
  );
  // Pre-push receives the remote name + URL as args and the ref list on stdin;
  // forward "$@" and let stdin pass through to the canonical hook.
  await integrateHuskyHook(
    join(huskyDir, "pre-push"),
    `${ARC_PRE_PUSH} "$@"`,
    readFile,
    writeFile,
  );
}

async function integrateHuskyHook(
  hookPath: string,
  arcLine: string,
  readFile: ReadFileFn,
  writeFile: WriteFileFn,
  arcCommand = arcLine,
): Promise<void> {
  const existing = await readFileOrNull(hookPath, readFile);

  if (existing !== null && existing.split(/\r?\n/).some(line => !line.trimStart().startsWith("#") && line.includes(arcCommand))) {
    return; // Already integrated — preserve the installed invocation.
  }

  if (existing === null) {
    await writeFile(hookPath, `${HUSKY_SHEBANG}${arcLine}\n`);
  } else {
    const separator = existing.endsWith("\n") ? "" : "\n";
    await writeFile(hookPath, `${existing}${separator}${arcLine}\n`);
  }
}

// -- Lefthook --

interface LefthookCommand {
  run: string;
  [key: string]: unknown;
}

interface LefthookHookSection {
  commands?: Record<string, LefthookCommand>;
  [key: string]: unknown;
}

interface LefthookConfig {
  "pre-commit"?: LefthookHookSection;
  "commit-msg"?: LefthookHookSection;
  "pre-push"?: LefthookHookSection;
  [key: string]: unknown;
}

/** ARC's Lefthook commands, by the hook event that runs each */
const ARC_LEFTHOOK_COMMANDS = [
  ["pre-commit", "arc-pre-commit", { run: ARC_PRE_COMMIT }],
  ["commit-msg", "arc-commit-msg", { run: LEFTHOOK_COMMIT_MSG }],
  ["pre-push", "arc-pre-push", { run: `${ARC_PRE_PUSH} {1} {2}`, use_stdin: true }],
] as const;

/** what a Lefthook file with all of them says */
const LEFTHOOK_ENTRIES = Object.fromEntries(ARC_LEFTHOOK_COMMANDS.map(([event, name, command]) => [event, { commands: { [name]: command } }]));

async function integrateLefthook(
  configPath: string,
  readFile: ReadFileFn,
  writeFile: WriteFileFn,
): Promise<string[]> {
  return addEntries(configPath, LEFTHOOK_ENTRIES, (config) => {
    let changed = false;
    for (const [event, name, command] of ARC_LEFTHOOK_COMMANDS) {
      const section = config[event] ||= {}, commands = section.commands ||= {};
      if (commands[name]) continue;
      commands[name] = command;
      changed = true;
    }
    return changed;
  }, readFile, writeFile);
}

/**
 * add ARC's entries to a configuration
 * @param want - puts them in the parsed content and says whether any was missing
 * @returns nothing when they are there; otherwise the entries to add by hand, with the file left as it was
 */
async function addEntries(
  configPath: string, entries: Record<string, unknown>, want: (config: LefthookConfig & PreCommitConfig) => boolean,
  readFile: ReadFileFn, writeFile: WriteFileFn,
): Promise<string[]> {
  const content = await readFile(configPath), config = readYaml(content) as LefthookConfig & PreCommitConfig;
  let changed: boolean;
  try {
    changed = want(config);
  } catch {
    // the file holds something other than the lists and maps its manager reads, such as an entry left blank
    return [manualEntries(configPath, entries)];
  }
  return changed ? writeOrReport(configPath, content, config, entries, writeFile) : [];
}

/**
 * save a configuration into its file's own text
 * @returns nothing when saved; otherwise the entries to add by hand, with the file left as it was
 */
async function writeOrReport(
  configPath: string, content: string, config: Record<string, unknown>, entries: Record<string, unknown>, writeFile: WriteFileFn,
): Promise<string[]> {
  const updated = addToYamlText(content, config);
  if (updated !== null) {
    await writeFile(configPath, updated);
    return [];
  }
  return [manualEntries(configPath, entries)];
}

function manualEntries(configPath: string, entries: Record<string, unknown>): string {
  return `${configPath}: ARC only adds lines to this file, and its hook entries need another kind of change, so it was left as it is. `
    + `Edit it so that its ARC entries match these, apart from what you changed on purpose:\n\n${yaml.dump(entries, { lineWidth: -1, noRefs: true })}`;
}

// -- Pre-commit --

interface PreCommitHook {
  id: string;
  name?: string;
  entry?: string;
  language?: string;
  stages?: string[];
  files?: string;
  [key: string]: unknown;
}

interface PreCommitRepo {
  repo: string;
  hooks?: PreCommitHook[];
  rev?: string;
  [key: string]: unknown;
}

interface PreCommitConfig {
  repos?: PreCommitRepo[];
  default_install_hook_types?: string[];
  [key: string]: unknown;
}

// "unsupported_script" is the official modern language for repo-local scripts
// in pre-commit v4.4.0+ (PR #3577). It runs the entry as-is without environment
// provisioning. The older name "script" still works but is headed for deprecation.
const ARC_PRE_COMMIT_HOOK: PreCommitHook = {
  id: "arc-pre-commit",
  name: "ARC Pre-Commit",
  entry: ARC_PRE_COMMIT,
  language: "unsupported_script",
  stages: ["commit"],
  files: ".",
  pass_filenames: false,
  require_serial: true,
  always_run: true,
};

const ARC_COMMIT_MSG_HOOK: PreCommitHook = {
  id: "arc-commit-msg",
  name: "ARC Commit Message",
  entry: ARC_COMMIT_MSG,
  language: "unsupported_script",
  stages: ["commit-msg"],
};

const ARC_PRE_PUSH_HOOK: PreCommitHook = {
  id: "arc-pre-push",
  name: "ARC Pre-Push",
  entry: ARC_PRE_PUSH,
  language: "unsupported_script",
  stages: ["pre-push"],
  files: "^$",
  always_run: true,
};

const ARC_PRE_COMMIT_HOOKS = [ARC_PRE_COMMIT_HOOK, ARC_COMMIT_MSG_HOOK, ARC_PRE_PUSH_HOOK];

/** the Git hooks that have to be installed for them to run */
const ARC_HOOK_TYPES = ["pre-commit", "commit-msg", "pre-push"];

/** what a pre-commit file with all of them says */
const PRE_COMMIT_ENTRIES = { default_install_hook_types: ARC_HOOK_TYPES, repos: [{ repo: "local", hooks: ARC_PRE_COMMIT_HOOKS }] };

async function integratePreCommit(
  configPath: string,
  readFile: ReadFileFn,
  writeFile: WriteFileFn,
): Promise<string[]> {
  let install = true as boolean;
  const report = await addEntries(configPath, PRE_COMMIT_ENTRIES, (config) => {
    const repos = config.repos ||= [];

    // find the first local repo entry, or create one
    let localRepo = repos.find((r) => r.repo === "local");
    if (!localRepo) {
      localRepo = { repo: "local", hooks: [] };
      repos.push(localRepo);
    }
    const hooks = localRepo.hooks ||= [];

    const previousHookTypes = config.default_install_hook_types ?? ["pre-commit"];
    const hookTypes = [...previousHookTypes, ...ARC_HOOK_TYPES.filter(type => !previousHookTypes.includes(type))];
    install = config.default_install_hook_types === undefined || hookTypes.length !== previousHookTypes.length;
    if (install) config.default_install_hook_types = hookTypes;

    // spreading refuses hooks that aren't a list, which would otherwise count as one hook
    const held = repos.flatMap(({ repo, hooks: own }) => repo === "local" ? [...own ?? []] : []);
    const missing = ARC_PRE_COMMIT_HOOKS.filter(({ id }) => !held.some((hook) => hook.id === id));
    hooks.push(...missing);
    return install || missing.length > 0;
  }, readFile, writeFile);
  return install ? [...report, "Run pre-commit install to activate the configured Git hook types."] : report;
}

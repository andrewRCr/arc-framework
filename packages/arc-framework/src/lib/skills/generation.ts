/**
 * skill generation pipeline — claimed skill sources to per-tool copies.
 *
 * reads claimed SKILL.md files, resolves target directories, produces
 * output entries for each skill × target combination, and writes them
 * to disk. also handles codex YAML supplement generation.
 */

import { basename, join, dirname } from "node:path";
import { lstat, realpath, rmdir, stat, unlink } from "node:fs/promises";
import {
  ensureDir,
  type WriteFileFn, type MkdirFn,
} from "../template/index.js";
import { hashContent } from "../manifest/hash.js";
import type { ReadIO } from "../types.js";
import { resolveSkillTargets } from "./resolution.js";

// --- types ---

/** a single generated output file ready to write to disk */
export interface SkillOutput {
  /** output path relative to repo root (e.g., `.agents/skills/arc-session/SKILL.md`) */
  path: string;
  /** file content */
  content: string;
}

/** injectable I/O for skill generation (testability) */
export type SkillGenerationIO = ReadIO;

/** result from skill generation — outputs to write and any warnings emitted */
export interface SkillGenerationResult {
  outputs: SkillOutput[];
  warnings: string[];
  /** resolved target directories (e.g., `.agents/skills`, `.claude/skills`) */
  targetDirs: string[];
}

// --- frontmatter parsing ---

/** parsed YAML frontmatter from a SKILL.md file */
export interface SkillFrontmatter {
  name: string;
  description: string;
}

/**
 * parse YAML frontmatter from a SKILL.md file.
 *
 * extracts `name` and `description` fields from the `---` delimited
 * frontmatter block. lightweight regex-based parser — no YAML library needed
 * since skill frontmatter uses only simple key-value pairs.
 *
 * @param content - full SKILL.md file content
 * @returns parsed frontmatter, or null if no valid frontmatter found
 */
export function parseSkillFrontmatter(
  content: string,
): SkillFrontmatter | null {
  const match = content.match(/^---\n([\s\S]*?)\n---/);
  if (!match) return null;

  const [, block = ""] = match;
  const name = block.match(/^name:\s*(.+)$/m)?.[1]?.trim();
  const description = block.match(/^description:\s*(.+)$/m)?.[1]?.trim();

  if (!name || !description) return null;
  return { name, description };
}

// --- Codex YAML generation ---

/**
 * convert a skill name to a display name for codex YAML.
 *
 * replaces hyphens with spaces, uppercases "arc", and title-cases other words.
 * example: "arc-session" → "ARC Session".
 */
function toDisplayName(name: string): string {
  return name
    .split("-")
    .map((w) => (w === "arc" ? "ARC" : w.charAt(0).toUpperCase() + w.slice(1)))
    .join(" ");
}

/**
 * generate a codex `openai.yaml` supplement from skill frontmatter
 *
 * @param frontmatter - parsed skill frontmatter
 * @returns YAML content string
 */
export function buildCodexYaml(frontmatter: SkillFrontmatter): string {
  const display = toDisplayName(frontmatter.name);
  const esc = (s: string): string => s.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  return [
    "interface:",
    `  display_name: "${esc(display)}"`,
    `  short_description: "${esc(frontmatter.description)}"`,
    `  default_prompt: "Use /${esc(frontmatter.name)} — ${esc(frontmatter.description)}"`,
    "",
  ].join("\n");
}

// --- generator ---

/**
 * generate per-tool copies of the claimed skill sources.
 *
 * reads claimed SKILL.md files, resolves target directories from selected
 * tools, and produces output entries for each skill × target combination.
 * for targets with codex-yaml supplement, also generates `openai.yaml`.
 *
 * modification detection: when an existing file at a target path differs from
 * the source content, a warning is emitted and the output contains the source content.
 *
 * @param tools - selected tool identifiers from init prompts
 * @param sourceSkillsDir - absolute path to the package's skill sources
 * @param existingDirs - existing skill directories, relative to the repository root
 * @param cwd - repository root (for reading existing files during modification detection)
 */
export async function generateSkills(
  tools: string[],
  sourceSkillsDir: string,
  existingDirs: string[],
  cwd: string,
  io: SkillGenerationIO,
  skillNames: readonly string[],
): Promise<SkillGenerationResult> {
  const targets = resolveSkillTargets(tools, existingDirs);
  if (targets.length === 0) {
    return { outputs: [], warnings: [], targetDirs: [] };
  }

  const sourceContents = new Map<string, string>();
  for (const name of skillNames) {
    const path = join(sourceSkillsDir, name, "SKILL.md");
    const content = await io.readFile(path);
    sourceContents.set(name, content);
  }

  const outputs: SkillOutput[] = [];
  const warnings: string[] = [];

  for (const target of targets) {
    for (const [name, content] of sourceContents) {
      const outputPath = `${target.skillDir}/${name}/SKILL.md`;

      if (await skillWasModified(join(cwd, outputPath), content, io)) {
        warnings.push(`Overwriting modified skill file: ${outputPath}`);
      }

      outputs.push({ path: outputPath, content });

      // generate codex-yaml supplement if needed
      if (target.supplements.includes("codex-yaml")) {
        const frontmatter = parseSkillFrontmatter(content);
        if (frontmatter) {
          const yamlPath = `${target.skillDir}/${name}/agents/openai.yaml`;
          const yamlContent = buildCodexYaml(frontmatter);
          outputs.push({ path: yamlPath, content: yamlContent });
        }
      }
    }
  }

  return {
    outputs,
    warnings,
    targetDirs: targets.map((t) => t.skillDir),
  };
}

async function skillWasModified(path: string, source: string, io: SkillGenerationIO): Promise<boolean> {
  try {
    return await io.readFile(path) !== source;
  } catch {
    return false;
  }
}

// --- write pipeline ---

/**
 * write generated skill outputs to disk.
 *
 * creates directories as needed and writes each output file. used by both
 * init and update commands after `generateSkills()` produces the output set.
 * a skill linked to the project's own source is left alone, since it already
 * loads that source and a write would replace any edits there.
 *
 * @param result - skill generation result from `generateSkills()`
 * @param cwd - repository root
 * @param mkdirFn - injectable mkdir function
 * @param writeFn - injectable write function
 */
export async function writeSkillOutputs(
  result: SkillGenerationResult,
  cwd: string,
  mkdirFn: MkdirFn,
  writeFn: WriteFileFn,
): Promise<void> {
  for (const output of result.outputs) {
    const dest = join(cwd, output.path);
    const source = join(cwd, ".arc", "system", ".internal", "skills", basename(dirname(dest)), basename(dest));
    if (await isSameFile(dest, source)) continue;
    await ensureDir(dirname(dest), mkdirFn);
    await writeFn(dest, output.content);
  }
}

/** whether both paths lead to one existing file, through any kind of link */
async function isSameFile(path: string, other: string): Promise<boolean> {
  const [left, right] = await Promise.all([path, other].map((file) => stat(file, { bigint: true }).catch(() => undefined)));
  return left !== undefined && right !== undefined && left.dev === right.dev && left.ino === right.ino;
}

/**
 * compute gitignore entries for generated skill directories.
 *
 * returns one entry per target directory with a glob matching all ARC skill
 * subdirectories. these are deterministic copies that `arc update`
 * regenerates — no need to track in git.
 *
 * @param targetDirs - resolved skill directories from generation result
 * @returns gitignore patterns to add
 */
export function skillGitignoreEntries(targetDirs: string[]): string[] {
  return targetDirs.map((dir) => `${dir}/arc-*/`);
}

// --- cleanup pipeline ---

/** injectable I/O for skill removal (testability) */
export interface SkillRemovalIO {
  access: (path: string) => Promise<void>;
  unlink: (path: string) => Promise<void>;
  rmdir: (path: string) => Promise<void>;
}

/**
 * remove ARC-generated skill files from the given target directories.
 *
 * removes `SKILL.md` and its generated supplement for each claimed skill.
 * removes the skill's directories when empty and preserves any other files.
 *
 * @param targetDirs - skill directories to clean (relative to cwd)
 * @param usedCopies - copies to leave alone, from `usedSkillCopies`
 * @returns paths relative to the repository root for skills whose files were removed
 */
export async function removeArcSkills(
  targetDirs: string[],
  cwd: string,
  io: SkillRemovalIO,
  skillNames: readonly string[],
  usedCopies: ReadonlySet<string> = new Set(),
): Promise<string[]> {
  const removed: string[] = [];
  const root = await resolvedPath(cwd);

  for (const dir of targetDirs) {
    for (const skillName of skillNames) {
      const skillDir = join(cwd, dir, skillName);
      const skillMdPath = join(skillDir, "SKILL.md");

      try {
        await io.access(skillMdPath);
      } catch {
        continue;
      }
      // a linked skill or folder leads to the canonical skills or another tool's copies
      if (await resolvedPath(skillDir) !== join(root, dir, skillName)) continue;
      if (usedCopies.has(await resolvedPath(skillMdPath))) continue;

      // remove known files (SKILL.md + optional codex supplement)
      await safeRemove(io.unlink, skillMdPath);
      const agentsDir = join(skillDir, "agents");
      // a linked settings folder leads to settings kept elsewhere
      if (await resolvedPath(agentsDir) === join(root, dir, skillName, "agents")) {
        await safeRemove(io.unlink, join(agentsDir, "openai.yaml"));
        await safeRemove(io.rmdir, agentsDir);
      }
      await safeRemove(io.rmdir, skillDir);

      removed.push(join(dir, skillName));
    }
  }

  return removed;
}

interface RetiredSkillCopiesOptions extends ReadIO {
  cwd: string;
  tools: string[];
  existingSkillDirs: string[];
  retiredSkills: ReadonlyMap<string, string>;
}

/** remove unchanged copies of retired skills and report copies with local edits */
export async function removeRetiredSkillCopies(options: RetiredSkillCopiesOptions): Promise<string[]> {
  const { cwd, tools, existingSkillDirs, retiredSkills, readFile } = options;
  if (retiredSkills.size === 0) return [];

  const { kept } = await removeUnchangedSkillCopies({
    cwd, skillDirs: writtenSkillDirs(tools, existingSkillDirs), readFile,
    installedHashes: new Map([...retiredSkills].map(([name, hash]) => [name, [hash]])),
  });
  return kept.map((dir) =>
    `Kept modified retired skill files in ${dir}. Move them aside to stop the harness loading the retired skill.`);
}

/** existing directories that can hold a tool's copies, written before or after its native directory appeared */
export function writtenSkillDirs(tools: string[], existingSkillDirs: readonly string[]): string[] {
  const targets = new Set([...resolveSkillTargets(tools, [...existingSkillDirs]), ...resolveSkillTargets(tools, [])]
    .map(({ skillDir }) => skillDir));
  return existingSkillDirs.filter((dir) => targets.has(dir));
}

/** the skill an installed source path holds, or undefined for any other path */
export function skillSourceName(path: string): string | undefined {
  return /^system\/\.internal\/skills\/(arc-[a-z0-9-]+)\/SKILL\.md$/u.exec(path)?.[1];
}

/** where the copies in the given directories really are, so a link from or to one of them is recognized */
export async function usedSkillCopies(
  cwd: string,
  skillDirs: readonly string[],
  skillNames: readonly string[],
): Promise<Set<string>> {
  const paths = skillDirs.flatMap((dir) => skillNames.map((name) => join(cwd, dir, name, "SKILL.md")));
  return new Set(await Promise.all(paths.map(resolvedPath)));
}

/** where a path leads, or the path itself when it leads nowhere */
async function resolvedPath(path: string): Promise<string> {
  return realpath(path).catch(() => path);
}

interface UnchangedSkillCopiesOptions extends ReadIO {
  cwd: string;
  /** skill directories to clean, relative to the repository root */
  skillDirs: readonly string[];
  /** hashes of the content ARC installed, by skill name */
  installedHashes: ReadonlyMap<string, readonly string[]>;
  /** copies to leave alone, from `usedSkillCopies` */
  usedCopies?: ReadonlySet<string>;
}

/** skill directories cleaned and kept, relative to the repository root with forward slashes */
export interface SkillCopyCleanup {
  removed: string[];
  /** copies holding a skill or settings file whose content ARC did not install */
  kept: string[];
}

/** remove the skill copies that still match what ARC installed, keeping edited ones */
export async function removeUnchangedSkillCopies(options: UnchangedSkillCopiesOptions): Promise<SkillCopyCleanup> {
  const { cwd, skillDirs, installedHashes, usedCopies, readFile } = options;
  const cleanup: SkillCopyCleanup = { removed: [], kept: [] };
  if (skillDirs.length === 0) return cleanup;

  const root = await realpath(cwd);
  for (const target of skillDirs) {
    const targetPath = join(root, target);
    // a harness directory can link to a shared directory or the canonical skills
    if (await missingAsUndefined(() => realpath(targetPath)) !== targetPath) continue;
    for (const [name, hashes] of installedHashes) {
      if (usedCopies?.has(await resolvedPath(join(targetPath, name, "SKILL.md")))) continue;
      const outcome = await removeUnchangedSkillCopy(join(targetPath, name), hashes, readFile);
      if (outcome !== "absent") cleanup[outcome].push(`${target}/${name}`);
    }
  }
  return cleanup;
}

async function removeUnchangedSkillCopy(
  dir: string,
  installedHashes: readonly string[],
  readFile: ReadIO["readFile"],
): Promise<"absent" | "removed" | "kept"> {
  if (!(await missingAsUndefined(() => lstat(dir)))?.isDirectory()) return "absent";
  const skillPath = join(dir, "SKILL.md");
  const skill = await readRegularFile(skillPath, readFile);
  if (skill === undefined) {
    await safeRemove(rmdir, dir);
    return "absent";
  }
  const lfSkill = skill.replaceAll("\r\n", "\n");
  const hashes = [skill, lfSkill, lfSkill.replaceAll("\n", "\r\n")].map(hashContent);
  if (!hashes.some((hash) => installedHashes.includes(hash))) return "kept";

  const frontmatter = parseSkillFrontmatter(lfSkill);
  const agentsDir = join(dir, "agents");
  const yamlPath = join(agentsDir, "openai.yaml");
  let editedYaml = false;
  if ((await missingAsUndefined(() => lstat(agentsDir)))?.isDirectory()) {
    const yaml = await readRegularFile(yamlPath, readFile);
    if (yaml !== undefined && frontmatter !== null && yaml.replaceAll("\r\n", "\n") === buildCodexYaml(frontmatter)) {
      await safeRemove(unlink, yamlPath);
      await safeRemove(rmdir, agentsDir);
    } else {
      editedYaml = yaml !== undefined;
    }
  }
  await safeRemove(unlink, skillPath);
  await safeRemove(rmdir, dir);
  return editedYaml ? "kept" : "removed";
}

async function readRegularFile(path: string, readFile: ReadIO["readFile"]): Promise<string | undefined> {
  if (!(await missingAsUndefined(() => lstat(path)))?.isFile()) return undefined;
  return missingAsUndefined(() => readFile(path));
}

/** read a path, or return undefined when it or a folder on the way to it does not exist */
async function missingAsUndefined<T>(read: () => Promise<T>): Promise<T | undefined> {
  try {
    return await read();
  } catch (error) {
    if (["ENOENT", "ENOTDIR"].includes((error as NodeJS.ErrnoException).code ?? "")) return undefined;
    throw error;
  }
}

/** remove a path, ignoring ENOENT and ENOTEMPTY */
async function safeRemove(fn: (path: string) => Promise<void>, path: string): Promise<void> {
  try {
    await fn(path);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    if (code !== "ENOENT" && code !== "ENOTEMPTY") throw err;
  }
}

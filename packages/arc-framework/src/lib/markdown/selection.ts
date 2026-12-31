/** Git and filesystem selection boundaries for repository Markdown operations */

import { basename, isAbsolute, join, relative, sep } from "node:path";

import { UserFacingError } from "../errors.js";
import type { GitExec } from "../git/index.js";
import { isGitProcessError } from "../git/process-error.js";
import { resolveCheckoutGitDir, resolveGitCommonDir } from "../git/exec.js";
import { ArcError, type ManagedPath } from "../kernel/index.js";
import { SlugSchema } from "../kernel/index.js";
import { resolveArcPath } from "../layout/index.js";
import { isMarkdownPathExcluded, validateMarkdownPath } from "./authority.js";

const PERSON = { kind: "identity", identity: SlugSchema.parse("person") } as const;
/** the names of a person's laid inbox and direction document, which the selection excludes */
const PERSONAL_INBOX_FILE = basename(resolveArcPath({ kind: "inbox", scope: PERSON })), PERSONAL_DIRECTION_FILE = basename(resolveArcPath({ kind: "direction", scope: PERSON }));
// everyone edits these two by hand, so one person's formatting must not fail the next person's checks
const PROJECT_LIST_PATHS: readonly string[] = [
  resolveArcPath({ kind: "inbox", scope: { kind: "project" } }), resolveArcPath({ kind: "direction", scope: { kind: "project" } }),
];

/** canonical Markdown patterns, which lint entry points pass explicitly */
export const MARKDOWN_PATH_GLOBS = ["**/*.md"] as const;

/** canonical Markdown exclusions mirrored by the root markdownlint config */
export const MARKDOWN_SELECTION = {
  gitignore: false,
  ignores: [
    "**/node_modules/**",
    "**/.venv*/**",
    "**/venv/**",
    ".arc/completed/**",
    ".arc/user/**/WORKING-MEMORY.md",
    ".arc/user/**/USER-INBOX.md",
    `.arc/user/**/${PERSONAL_INBOX_FILE}`,
    `.arc/user/**/${PERSONAL_DIRECTION_FILE}`,
    ...PROJECT_LIST_PATHS,
    ".arc/**/temp-*.md",
    "arc/**",
  ],
} as const;

/** whether a canonical Markdown path is excluded from style checks */
export function isMarkdownStylePathExcluded(path: ManagedPath): boolean {
  return PROJECT_LIST_PATHS.includes(path) || isMarkdownPathExcluded(path);
}

interface MarkdownPathStat {
  isFile(): boolean;
  isDirectory(): boolean;
  isSymbolicLink(): boolean;
}

/** structural config validation result for one markdownlint config */
export interface MarkdownSelectionValidationResult {
  readonly valid: boolean;
  readonly errors: readonly string[];
}

/** I/O boundaries for validating an explicit Markdown selection before content access */
export interface ValidateExplicitMarkdownPathsOptions {
  readonly root: string;
  readonly paths: readonly string[];
  /** only lint reads may follow a final symlink; migration reads require regular-file Git blobs */
  readonly operation: "mutate" | "worktree-read" | "lint-read";
  /**
   * literal formatting inputs bypass Git selection but keep physical and authority checks.
   * only the invocation checkout's contained Git directories are excluded; embedded repositories stay eligible.
   */
  readonly allowIgnoredPaths?: ReadonlySet<string>;
  /** optional invocation-owned reader for repeated validations with allowIgnoredPaths */
  readonly readGitDirectories?: () => Promise<readonly string[]>;
  readonly exec: GitExec;
  readonly lstat: (path: string) => Promise<MarkdownPathStat>;
  readonly realpath: (path: string) => Promise<string>;
}

/** pending repository-relative write targets and the boundaries needed to validate them */
export interface ValidatePendingMarkdownPathsOptions
  extends Pick<ValidateExplicitMarkdownPathsOptions, "root" | "exec" | "lstat" | "realpath"> {
  readonly paths: readonly ManagedPath[];
}

/**
 * inputs for selecting the complete Markdown corpus from one Git view
 *
 * - `index` — blobs present in the index (staged corpus; pre-commit certification)
 * - `worktree` — index paths plus untracked non-ignored worktree files, so mid-edit
 *   composition sees new Markdown that has not been staged yet
 */
export interface EnumerateTrackedMarkdownPathsOptions {
  readonly root: string;
  readonly exec: GitExec;
  readonly source: "worktree" | "index";
  readonly styleCheck?: true;
}

/** dependencies for resolving the repository that owns a Markdown operation */
export interface MarkdownRepositoryRootOptions {
  readonly cwd: string;
  readonly exec: GitExec;
  readonly realpath: (path: string) => Promise<string>;
}

function selectionError(message: string, code: `markdown.${Lowercase<string>}`): ArcError {
  return new ArcError(message, code);
}

function arraysEqual(left: unknown, right: readonly string[]): boolean {
  return Array.isArray(left)
    && left.length === right.length
    && left.every((value, index) => value === right[index]);
}

/**
 * validate root selection equality or prohibit selection options in a nested config
 *
 * @param candidate - parsed markdownlint configuration
 * @param options - whether this is the required repository-root configuration
 * @returns all structural selection errors
 */
export function validateMarkdownSelectionConfig(
  candidate: unknown,
  options: { readonly root: boolean },
): MarkdownSelectionValidationResult {
  if (typeof candidate !== "object" || candidate === null || Array.isArray(candidate)) {
    return { valid: false, errors: ["Markdown configuration must be an object"] };
  }
  const config = candidate as Record<string, unknown>;
  const errors: string[] = [];
  if (options.root) {
    if (config.gitignore !== MARKDOWN_SELECTION.gitignore) {
      errors.push("Root gitignore does not match the authoritative selector");
    }
    if (Object.hasOwn(config, "globs")) {
      errors.push("Root configuration must not define globs. Remove globs and pass paths to the linter.");
    }
    if (!arraysEqual(config.ignores, MARKDOWN_SELECTION.ignores)) {
      errors.push("Root ignores do not match the authoritative selector in order");
    }
  } else {
    for (const option of ["gitignore", "globs", "ignores"] as const) {
      if (Object.hasOwn(config, option)) errors.push(`Nested configuration must not define ${option}`);
    }
  }
  return { valid: errors.length === 0, errors };
}

function isNativeDescendant(directory: string, candidate: string): boolean {
  const fromDirectory = relative(directory, candidate);
  return fromDirectory.length > 0 && fromDirectory !== ".." && !fromDirectory.startsWith(`..${sep}`)
    && !isAbsolute(fromDirectory);
}

function assertNativePathContained(root: string, candidate: string, path: ManagedPath): void {
  if (!isNativeDescendant(root, candidate)) {
    throw selectionError(`Markdown path escapes the repository: ${path}`, "markdown.outside-repository");
  }
}

async function assertMarkdownPathSelected(
  options: ValidateExplicitMarkdownPathsOptions,
  path: ManagedPath,
): Promise<void> {
  try {
    await options.exec("git", ["ls-files", "--error-unmatch", "--", `:(literal)${path}`], { cwd: options.root });
  } catch {
    const worktreePaths = await enumerateTrackedMarkdownPaths({
      root: options.root, exec: options.exec, source: "worktree",
    }).catch((error: unknown): readonly ManagedPath[] => {
      if (error instanceof ArcError && error.code === "markdown.empty-selection") return [];
      throw error;
    });
    if (!worktreePaths.includes(path)) {
      throw selectionError(`Markdown path is ignored or excluded: ${path}. Update its Git ignore rule or choose an included file.`,
        "markdown.ignored");
    }
  }
}

async function assertPendingMarkdownPathNotIgnored(
  options: ValidatePendingMarkdownPathsOptions,
  path: ManagedPath,
): Promise<void> {
  try {
    await options.exec("git", ["check-ignore", "-q", "--", `./${path}`], { cwd: options.root });
  } catch (error) {
    if (isGitProcessError(error) && error.kind === "nonzero-exit" && error.exitCode === 1) return;
    throw new ArcError(`Cannot check Git ignore rules for ${path}. Check the repository and retry.`,
      "markdown.selection-failed", { cause: error });
  }
  throw new UserFacingError({
    code: "markdown.ignored",
    whatHappened: `Markdown path is ignored or excluded: ${path}`,
    why: "Git ignore rules match the pending copy",
    whatToDo: `Update the Git ignore rules to include \`${path}\` and retry.`,
  });
}

/** resolve the physical Git administration directories contained in the checkout */
export async function resolveMarkdownGitDirectories(
  options: Pick<ValidateExplicitMarkdownPathsOptions, "root" | "exec" | "realpath">,
): Promise<readonly string[]> {
  try {
    const directories = await Promise.all([
      resolveCheckoutGitDir(options.exec, options.root),
      resolveGitCommonDir(options.exec, options.root),
    ]);
    const physicalDirectories = await Promise.all([...new Set(directories)].map(directory => options.realpath(directory)));
    return physicalDirectories.filter(directory => isNativeDescendant(options.root, directory));
  } catch (error) {
    throw new ArcError("Cannot resolve Git administration directories. Check the repository and retry.",
      "markdown.selection-failed", { cause: error });
  }
}

function assertOutsideGitDirectories(directories: readonly string[], physical: string, path: ManagedPath): void {
  const administration = directories.some(directory => physical === directory || isNativeDescendant(directory, physical));
  if (administration) {
    throw selectionError(`Cannot format Git administration path: ${path}. Select a Markdown file in the worktree.`,
      "markdown.git-administration");
  }
}

/**
 * validate explicit Markdown worktree paths and physical containment before any content loader runs
 *
 * @param options - repository root, candidate paths, operation policy, and injected boundaries
 * @returns canonical repository-relative paths in caller order
 */
export async function validateExplicitMarkdownPaths(
  options: ValidateExplicitMarkdownPathsOptions,
): Promise<readonly ManagedPath[]> {
  if (options.paths.length === 0) {
    throw selectionError("At least one Markdown path is required", "markdown.empty-selection");
  }

  const paths = options.paths.map(validateMarkdownPath);
  const gitDirectories = options.allowIgnoredPaths === undefined
    ? [] : await (options.readGitDirectories?.() ?? resolveMarkdownGitDirectories(options));
  for (const path of paths) {
    if (!options.allowIgnoredPaths?.has(path)) await assertMarkdownPathSelected(options, path);

    let native = options.root;
    let finalStat: MarkdownPathStat | undefined;
    for (const segment of path.split("/")) {
      native = join(native, segment);
      let stat: MarkdownPathStat;
      try {
        stat = await options.lstat(native);
      } catch (error) {
        throw new ArcError(`Markdown path is missing or unreadable: ${path}`, "markdown.path-unreadable", {
          cause: error,
        });
      }
      if (options.operation === "mutate" && stat.isSymbolicLink()) {
        throw selectionError(`Mutating Markdown path contains a symbolic link: ${path}`, "markdown.symlink");
      }
      finalStat = stat;
    }
    if (finalStat === undefined
      || !isSelectedMarkdownFile(finalStat, options.operation)
      || finalStat.isDirectory()) {
      throw selectionError(`Markdown path is not a regular file: ${path}`, "markdown.not-file");
    }

    let physical: string;
    try {
      physical = await options.realpath(native);
    } catch (error) {
      throw new ArcError(`Markdown path cannot be resolved: ${path}`, "markdown.path-unreadable", { cause: error });
    }
    assertNativePathContained(options.root, physical, path);
    assertOutsideGitDirectories(gitDirectories, physical, path);
    if (finalStat.isSymbolicLink()) await assertRegularFileTarget(options, physical, path);
  }
  return paths;
}

async function nearestExistingMarkdownPath(
  options: ValidatePendingMarkdownPathsOptions,
  path: ManagedPath,
): Promise<string> {
  let native = options.root;
  let finalStat: MarkdownPathStat | undefined;
  const walked: string[] = [];
  for (const segment of path.split("/")) {
    const candidate = join(native, segment);
    try {
      finalStat = await options.lstat(candidate);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      if (finalStat !== undefined && !finalStat.isDirectory() && (code === "ENOENT" || code === "ENOTDIR")) {
        // Windows reports a path below a file as absent rather than ENOTDIR
        const blocker = walked.join("/");
        throw new UserFacingError({
          code: "markdown.not-directory",
          whatHappened: `A file stands where a folder of ${path} belongs: ${blocker}`,
          why: "Framework rendering needs a folder at every level above the pending copy",
          whatToDo: `Move \`${blocker}\` aside and retry.`,
        });
      }
      if (code === "ENOENT") return native;
      throw new ArcError(
        `Markdown path is missing or unreadable: ${path}. Restore access to the destination and retry.`,
        "markdown.path-unreadable", { cause: error },
      );
    }
    if (finalStat.isSymbolicLink()) {
      throw new UserFacingError({
        code: "markdown.symlink",
        whatHappened: `Mutating Markdown path contains a symbolic link: ${path}`,
        why: "Framework rendering needs a direct path to the pending copy",
        whatToDo: `Replace symbolic links at or above \`${path}\` with real directories or files and retry.`,
      });
    }
    native = candidate;
    walked.push(segment);
  }
  if (!finalStat?.isFile()) {
    throw selectionError(`Markdown path is not a regular file: ${path}. Move the blocking entry aside and retry.`,
      "markdown.not-file");
  }
  return native;
}

/** validate the nearest existing ancestor and Git ignore status of each pending write */
export async function validatePendingMarkdownPaths(
  options: ValidatePendingMarkdownPathsOptions,
): Promise<void> {
  for (const path of options.paths) {
    const native = await nearestExistingMarkdownPath(options, path);
    const physical = await options.realpath(native).catch((error: unknown) => {
      throw new ArcError(`Markdown path cannot be resolved: ${path}. Restore access to the destination and retry.`,
        "markdown.path-unreadable", { cause: error });
    });
    if ((native !== options.root || physical !== options.root) && !isNativeDescendant(options.root, physical)) {
      throw new UserFacingError({
        code: "markdown.outside-repository",
        whatHappened: `Markdown path escapes the repository: ${path}`,
        why: `The existing destination resolves to ${physical}`,
        whatToDo: `Restore the destination inside the repository at \`${path}\` and retry.`,
      });
    }
    await assertPendingMarkdownPathNotIgnored(options, path);
  }
}

function isSelectedMarkdownFile(
  stat: MarkdownPathStat,
  operation: ValidateExplicitMarkdownPathsOptions["operation"],
): boolean {
  return stat.isFile() || (operation === "lint-read" && stat.isSymbolicLink());
}

async function assertRegularFileTarget(
  options: ValidateExplicitMarkdownPathsOptions,
  physical: string,
  path: ManagedPath,
): Promise<void> {
  let target: MarkdownPathStat;
  try {
    target = await options.lstat(physical);
  } catch (error) {
    throw new ArcError(`Markdown target is missing or unreadable: ${path}`, "markdown.path-unreadable", { cause: error });
  }
  if (!target.isFile()) {
    throw selectionError(`Markdown path is not a regular file: ${path}`, "markdown.not-file");
  }
}

/**
 * enumerate the canonical Markdown scope without consulting worktree glob walkers.
 *
 * worktree view includes untracked non-ignored files (`--others --exclude-standard`) so
 * `lint:md` composition cannot false-green over new Markdown that only exists on disk.
 * index view stays index-only for staged certification. shared ignore policy still applies
 * via {@link isMarkdownPathExcluded}, with style checks using {@link isMarkdownStylePathExcluded}.
 *
 * @param options - repository root, Git boundary, and selected Git view
 * @returns NUL-safely decoded repository-relative paths in Git order
 */
export async function enumerateTrackedMarkdownPaths(
  options: EnumerateTrackedMarkdownPathsOptions,
): Promise<readonly ManagedPath[]> {
  let stdout: string;
  try {
    const args = options.source === "index"
      ? ["ls-files", "--cached", "-z"]
      : ["ls-files", "--cached", "--others", "--exclude-standard", "-z"];
    ({ stdout } = await options.exec("git", args, { cwd: options.root }));
  } catch (error) {
    throw new ArcError("Cannot enumerate the Markdown selection scope", "markdown.selection-failed", {
      cause: error,
    });
  }

  const isExcluded = options.styleCheck ? isMarkdownStylePathExcluded : isMarkdownPathExcluded;
  const selected: ManagedPath[] = [];
  for (const rawPath of stdout.split("\0")) {
    if (rawPath.length === 0 || !rawPath.endsWith(".md")) continue;
    const path = validateMarkdownPath(rawPath);
    if (!isExcluded(path)) selected.push(path);
  }
  if (selected.length === 0) {
    throw selectionError("The Markdown selection is empty", "markdown.empty-selection");
  }
  return selected;
}

/**
 * resolve and canonicalize the repository root through Git
 *
 * @param options - injected execution and filesystem boundaries
 * @returns canonical native path to the Git top level
 */
export async function resolveMarkdownRepositoryRoot(
  options: MarkdownRepositoryRootOptions,
): Promise<string> {
  let root: string;
  try {
    const result = await options.exec("git", ["rev-parse", "--show-toplevel"], { cwd: options.cwd });
    root = result.stdout.trim();
  } catch (error) {
    throw new ArcError("Cannot resolve the repository root for Markdown operations", "markdown.repository-root", {
      cause: error,
    });
  }
  if (root.length === 0) {
    throw new ArcError("Git returned an empty repository root", "markdown.repository-root");
  }
  try {
    return await options.realpath(root);
  } catch (error) {
    throw new ArcError("Cannot canonicalize the repository root", "markdown.repository-root", { cause: error });
  }
}

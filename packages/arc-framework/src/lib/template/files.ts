/**
 * file operations for the ARC CLI.
 *
 * directory creation, template-aware file copying, and managed block writing
 * for gitignore/gitattributes. filesystem functions are injectable for unit testing.
 */

import { join, posix } from "node:path";
import { PROJECTED_PERSONAL_PATTERN, PROJECTED_PERSONAL_ROOT, projectedRootPatterns } from "../layout/index.js";
import { renderTokens, renderConditionals } from "./render.js";
import { prepareIgnoreFiles, type IgnoreSetupIO } from "./ignore-files.js";

/** mkdir function signature matching fs.mkdir */
export type MkdirFn = (
  path: string,
  opts: { recursive: boolean },
) => Promise<string | undefined>;

/** read function signature matching fs.readFile (utf-8) */
export type ReadFileFn = (path: string) => Promise<string>;

/** write function signature matching fs.writeFile (utf-8) */
export type WriteFileFn = (path: string, content: string) => Promise<void>;

/**
 * ensures a directory exists, creating it and any parents if needed
 *
 * @param dirPath - directory path to create
 * @param mkdir - injectable mkdir function
 */
export async function ensureDir(
  dirPath: string,
  mkdir: MkdirFn,
): Promise<void> {
  await mkdir(dirPath, { recursive: true });
}

/**
 * copies a template file to a destination, applying token substitution
 * and conditional block processing
 *
 * @param src - source template file path
 * @param dest - destination file path
 * @param tokens - token map for `{{TOKEN}}` substitution
 * @param conditions - condition map for `arc:if` directives
 * @param readFile - injectable read function
 * @param writeFile - injectable write function
 */
export async function copyWithRendering(
  src: string,
  dest: string,
  tokens: Record<string, string>,
  conditions: Record<string, string>,
  readFile: ReadFileFn,
  writeFile: WriteFileFn,
): Promise<void> {
  let content = await readFile(src);
  content = renderTokens(content, tokens);
  content = renderConditionals(content, conditions, src);
  await writeFile(dest, content);
}

// --- managed block writing ---

const ARC_BLOCK_START = "# ARC Framework (managed by arc cli)";
const ARC_BLOCK_END = "# end ARC";

/** format the managed block with markers */
function formatBlock(entries: string[]): string {
  return [ARC_BLOCK_START, ...entries, ARC_BLOCK_END].join("\n");
}

/**
 * write a managed block of ARC entries in a dotfile (.gitignore, .gitattributes, etc.).
 *
 * if a managed block already exists (delimited by start/end markers), its
 * contents are replaced with the new entries (preserving any user entries
 * outside the block). if no block exists, one is appended at the end of
 * the file. if the file doesn't exist, it is created.
 *
 * entries are deduplicated and sorted for stable output.
 *
 * @param filePath - path to the dotfile
 * @param entries - ARC-managed entries to write
 * @param readFile - injectable read function
 * @param writeFile - injectable write function
 */
export async function writeArcManagedBlock(
  filePath: string,
  entries: string[],
  readFile: ReadFileFn,
  writeFile: WriteFileFn,
): Promise<void> {
  const sorted = [...new Set(entries)].sort();

  let content: string;
  try {
    content = await readFile(filePath);
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException).code === "ENOENT") {
      const block = formatBlock(sorted);
      await writeFile(filePath, block + "\n");
      return;
    }
    throw err;
  }

  // retain each line's ending so content outside the block stays byte-for-byte intact
  const lines = content.split(/(?<=\n)/u);
  const marker = (line: string): string => line.replace(/\r?\n$/u, "");
  const startIdx = lines.findIndex((line) => marker(line) === ARC_BLOCK_START);
  const endIdx = lines.findIndex((line) => marker(line) === ARC_BLOCK_END);

  let result: string;
  if (startIdx !== -1 && endIdx !== -1 && endIdx > startIdx) {
    // replace existing block contents
    const ending = lines[startIdx]?.endsWith("\r\n") ? "\r\n" : "\n";
    const block = formatBlock(sorted).replaceAll("\n", ending);
    const terminator = ending;
    result = lines.slice(0, startIdx).join("") + block + terminator + lines.slice(endIdx + 1).join("");
  } else {
    // append new block — ensure blank line separation
    const base = content;
    const separator = base.endsWith("\n\n") || base.endsWith("\n")
      ? (base.endsWith("\n\n") ? "" : "\n")
      : "\n\n";
    result = base + separator + formatBlock(sorted) + "\n";
    result = result.replace(/\n{3,}/g, "\n\n").replace(/\n+$/, "\n");
  }

  await writeFile(filePath, result);
}

/**
 * write ARC-managed entries to a .gitignore file.
 *
 * convenience wrapper around {@link writeArcManagedBlock}.
 *
 * @param filePath - path to .gitignore
 * @param entries - ARC-managed entries to write
 * @param readFile - injectable read function
 * @param writeFile - injectable write function
 */
export async function writeArcGitignoreBlock(
  filePath: string,
  entries: string[],
  readFile: ReadFileFn,
  writeFile: WriteFileFn,
): Promise<void> {
  await writeArcManagedBlock(filePath, entries, readFile, writeFile);
}

/**
 * write ARC's managed blocks in the root `.gitignore` and `.ignore`, keeping every other line of each
 *
 * @param cwd - repository root
 * @param skillEntries - generated skill directories `.gitignore` also ignores
 * @param readFile - injectable read function
 * @param writeFile - injectable write function
 */
export async function writeArcIgnoreBlocks(
  cwd: string,
  skillEntries: readonly string[],
  readFile: ReadFileFn,
  writeFile: WriteFileFn,
  io: IgnoreSetupIO = {},
): Promise<void> {
  await prepareIgnoreFiles(cwd, readFile, io);
  await writeArcGitignoreBlock(join(cwd, ".gitignore"), [...ARC_GITIGNORE_ENTRIES, ...skillEntries], readFile, writeFile);
  await writeArcManagedBlock(join(cwd, ".ignore"), arcSearchIgnoreEntries(), readFile, writeFile);
}

/** machine-local files and every identity's personal root, excluded from Git */
export const ARC_GITIGNORE_ENTRIES = [
  ".arc/system/.internal/pristine.json",
  ".arc/system/.internal/worktree-marker.json",
  PROJECTED_PERSONAL_PATTERN,
];

/** reopen ignored containers before their projected roots so repository-root searches can descend into them */
function arcSearchIgnoreEntries(): string[] {
  return [
    `!${posix.dirname(PROJECTED_PERSONAL_ROOT)}/`, `!${PROJECTED_PERSONAL_ROOT}/`,
    ...projectedRootPatterns().map((pattern) => `!${pattern}`),
  ];
}

/** read the work a checkout holds, including what the person's Git settings and index marks keep out of git status */
import { copyFile, lstat, mkdtemp, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { quoteShellArgument } from "../release/commit-message-retry.js";
import type { GitExec } from "./exec.js";
import { decodeGitQuotedText } from "./worktree-porcelain.js";

/** always list untracked files, which status.showUntrackedFiles can hide; normal is Git's own default */
export const STATUS_WITH_UNTRACKED = ["status", "--porcelain", "--untracked-files=normal"] as const;

/** an index mark that keeps a tracked file's edits out of git status */
export type HidingMark = "skip-worktree" | "assume-unchanged";

/** edited files one mark hides, with the command that shows the first one's edit */
export interface HiddenEdits { readonly mark: HidingMark; readonly paths: readonly string[]; readonly showCommand: string }

/** the command that removes one checkout by hand, and refuses while it holds untracked files even where the person's settings hide them */
export function removeCheckoutCommand(checkoutPath: string): string {
  return `git -c status.showUntrackedFiles=normal worktree remove ${quoteShellArgument(checkoutPath)}`;
}

/** read the changed and untracked paths that Git reports */
export async function readChangedPaths(exec: GitExec, checkoutPath: string): Promise<string[]> {
  const { stdout } = await exec("git", [...STATUS_WITH_UNTRACKED], { cwd: checkoutPath, preserveOutput: true });
  return statusPaths(stdout);
}

/**
 * find edited files that skip-worktree or assume-unchanged hides.
 *
 * a marked file the checkout leaves out, as a sparse checkout does, or holds unedited is no work to lose. Git compares
 * the contents of the rest itself, through a copy of the index without the marks, so line endings, links and filters
 * count as they do in git status. the checkout's own index is never written. throws where the checkout has lost its
 * .git file, since Git then answers for a checkout around it.
 */
export async function readHiddenEdits(exec: GitExec, checkoutPath: string): Promise<HiddenEdits[]> {
  // with the folder gone too, Git can't start there and fails by itself
  if (!await isPresent(join(checkoutPath, ".git")) && await isPresent(checkoutPath)) throw new Error(describeLostCheckout(checkoutPath));
  const { stdout } = await exec("git", ["ls-files", "-v", "-s", "-z"], { cwd: checkoutPath, preserveOutput: true });
  const marked = new Map<string, { readonly marks: readonly HidingMark[]; readonly entry: string }>();
  await Promise.all(stdout.split("\0").map(async (line) => {
    const entry = line.slice(2), path = entry.slice(entry.indexOf("\t") + 1), marks = hidingMarks(line.charAt(0));
    if (marks.length === 0) return;
    // the name can be another file's, or no file's
    if (isUnreadableName(path)) throw new Error(describeUnreadableName(checkoutPath, path, marks));
    if (await isPresent(join(checkoutPath, path))) marked.set(path, { marks, entry });
  }));
  if (marked.size === 0) return [];
  const edited = new Set(await readEditedWithoutMarks(exec, checkoutPath, new Map([...marked].map(([path, { entry }]) => [path, entry]))));
  return (["skip-worktree", "assume-unchanged"] as const).flatMap((mark) => {
    // sorted, since the lookups above finish in any order
    const paths = [...marked].flatMap(([path, { marks }]) => edited.has(path) && marks.includes(mark) ? [path] : []).sort(), [first] = paths;
    return first === undefined ? [] : [{ mark, paths, showCommand: showEditCommand(checkoutPath, first) }];
  });
}

/**
 * the command that shows an edit a mark hides. naming the staged contents makes Git compare them with the file whatever
 * its mark, time or size. it changes nothing: with the mark cleared, Git can still miss an edit that kept the file's
 * time and size, and the next removal would delete it. the :0: and ./ keep Git from reading a name such as 0:notes or
 * :notes as something other than that file.
 */
function showEditCommand(checkoutPath: string, path: string): string {
  return `git -C ${quoteShellArgument(checkoutPath)} diff ${quoteShellArgument(`:0:${path}`)} -- ${quoteShellArgument(`./${path}`)}`;
}

/** why a checkout without its .git file is kept, and how to put that file back; given the path, Git repairs it but reports an error first */
function describeLostCheckout(checkoutPath: string): string {
  return `${checkoutPath} has no .git file, so Git can answer for a checkout around it and ARC can't tell what this one holds; `
    + "put the file back by running git worktree repair in the primary checkout";
}

/** whether ARC can't tell which file or folder a name means, since bytes that aren't UTF-8 all decode to this character */
function isUnreadableName(path: string): boolean {
  return path.includes("\uFFFD");
}

/** whether a folder is there; a file in its place, or in place of a folder above it, means it is gone */
export async function folderExists(path: string): Promise<boolean> {
  try { return (await stat(path)).isDirectory(); }
  catch (error) {
    if (isGone(error)) return false;
    throw error;
  }
}

/**
 * list the registered checkouts whose folders lie inside another, innermost first, so removing each in turn deletes no
 * other. one ARC can't look at, or whose name it can't read, counts as there.
 */
export async function findCheckoutsInside(
  registrations: readonly { readonly path: string }[], checkoutPath: string, exists: (path: string) => Promise<boolean> = folderExists,
): Promise<string[]> {
  const inside: string[] = [];
  for (const { path } of registrations) {
    const below = relative(checkoutPath, path);
    if (below === "" || below === ".." || below.startsWith(`..${sep}`) || isAbsolute(below)) continue;
    if (isUnreadableName(path) || await exists(path).catch(() => true)) inside.push(path);
  }
  // a folder's path is always longer than the path of one that holds it
  return inside.sort((left, right) => right.length - left.length);
}

/** decode ls-files -v, which lowercases a tag for assume-unchanged and prints S for skip-worktree */
function hidingMarks(tag: string): HidingMark[] {
  return [...(tag.toUpperCase() === "S" ? ["skip-worktree" as const] : []),
    ...(tag !== tag.toUpperCase() ? ["assume-unchanged" as const] : [])];
}

/** why a marked file whose name ARC can't read keeps its checkout, and how to make Git report it */
function describeUnreadableName(checkoutPath: string, path: string, marks: readonly HidingMark[]): string {
  const sparse = marks.includes("skip-worktree") ? ", or git sparse-checkout disable in a sparse checkout" : "";
  return `ARC can't read the exact name of ${path} in ${checkoutPath}, likely because it isn't valid UTF-8, and the file is marked ${marks.join(" and ")}, so ARC can't tell whether it holds an edit; `
    + `save any edit in the file elsewhere, then clear its mark there with git update-index ${marks.map((mark) => `--no-${mark}`).join(" and ")}${sparse}`;
}

/** list the paths whose contents differ from their index entries, given as ls-files -s prints them */
async function readEditedWithoutMarks(exec: GitExec, checkoutPath: string, entries: ReadonlyMap<string, string>): Promise<string[]> {
  const folder = await mkdtemp(join(tmpdir(), "arc-unmarked-index-"));
  try {
    const indexFile = join(folder, "index"), paths = [...entries.keys()];
    const { stdout: located } = await exec("git", ["rev-parse", "--git-path", "index"], { cwd: checkoutPath });
    await copyFile(resolve(checkoutPath, located.trim()), indexFile);
    // an entry put back has no mark, and no file time or size for Git to trust in place of the contents
    await exec("git", ["update-index", "-z", "--index-info"], { cwd: checkoutPath, indexFile, input: `${[...entries.values()].join("\0")}\0` });
    // where core.ignoreStat is set, Git marks each entry it puts in as assume-unchanged
    await exec("git", ["update-index", "--no-assume-unchanged", "-z", "--stdin"], { cwd: checkoutPath, indexFile, input: `${paths.join("\0")}\0` });
    const { stdout } = await exec("git", ["status", "--porcelain", "-z", "--no-renames", "--untracked-files=no"],
      { cwd: checkoutPath, indexFile, preserveOutput: true });
    const changed = new Set(stdout.split("\0").filter((entry) => entry !== "").map((entry) => entry.slice(3)));
    return paths.filter((path) => changed.has(path));
  } finally { await rm(folder, { recursive: true, force: true }); }
}

async function isPresent(path: string): Promise<boolean> {
  try { await lstat(path); return true; }
  catch (error) {
    if (isGone(error)) return false;
    throw error;
  }
}

function isGone(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error.code === "ENOENT" || error.code === "ENOTDIR");
}

function statusPaths(stdout: string): string[] {
  return [...new Set(stdout.split("\n").filter((line) => line !== "").flatMap((line) => {
    const payload = line.slice(3);
    if (!/[RC]/u.test(line.slice(0, 2))) return [decodeGitQuotedText(payload)];
    let quoted = false;
    let escaped = false;
    for (let index = 0; index < payload.length; index++) {
      const char = payload[index];
      if (escaped) { escaped = false; continue; }
      if (quoted && char === "\\") { escaped = true; continue; }
      if (char === '"') quoted = !quoted;
      if (!quoted && payload.slice(index, index + 4) === " -> ") {
        return [decodeGitQuotedText(payload.slice(0, index)), decodeGitQuotedText(payload.slice(index + 4))];
      }
    }
    return [decodeGitQuotedText(payload)];
  }))];
}

/** read the work a checkout holds, including what the person's Git settings and index marks keep out of git status */
import { copyFile, lstat, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
import { quoteShellArgument } from "../release/commit-message-retry.js";
import type { GitExec } from "./exec.js";
import { decodeGitQuotedText, type GitWorktreePorcelainRecord } from "./worktree-porcelain.js";

/** always list untracked files, which status.showUntrackedFiles can hide; normal is Git's own default */
export const STATUS_WITH_UNTRACKED = ["status", "--porcelain", "--untracked-files=normal"] as const;

/** an index mark that keeps a tracked file's edits out of git status */
export type HidingMark = "skip-worktree" | "assume-unchanged";

/** edited files one mark hides, with the command that makes Git show them */
export interface HiddenEdits { readonly mark: HidingMark; readonly paths: readonly string[]; readonly showCommand: string }

/** read the changed and untracked paths that Git reports */
export async function readChangedPaths(exec: GitExec, checkoutPath: string): Promise<string[]> {
  const { stdout } = await exec("git", [...STATUS_WITH_UNTRACKED], { cwd: checkoutPath, preserveOutput: true });
  return statusPaths(stdout);
}

/**
 * find edited files that skip-worktree or assume-unchanged hides.
 *
 * a marked file the checkout leaves out, as a sparse checkout does, or holds unedited is no work to lose. Git compares
 * the rest itself, through a copy of the index without the marks, so line endings, links and filters count as they do
 * in git status. the checkout's own index is never written.
 */
export async function readHiddenEdits(exec: GitExec, checkoutPath: string): Promise<HiddenEdits[]> {
  const { stdout } = await exec("git", ["ls-files", "-v", "-z"], { cwd: checkoutPath, preserveOutput: true });
  const marked = new Map<string, readonly HidingMark[]>();
  await Promise.all(stdout.split("\0").map(async (entry) => {
    const path = entry.slice(2), marks = hidingMarks(entry.charAt(0));
    if (marks.length === 0) return;
    if (await isPresent(join(checkoutPath, path))) marked.set(path, marks);
    // bytes that aren't UTF-8 decode to this character, so the file can be there under its real name
    else if (path.includes("\uFFFD")) throw new Error(describeUnreadableName(checkoutPath, path, marks));
  }));
  if (marked.size === 0) return [];
  const edited = await readEditedWithoutMarks(exec, checkoutPath, [...marked.keys()]);
  return (["skip-worktree", "assume-unchanged"] as const).flatMap((mark) => {
    const paths = edited.filter((path) => marked.get(path)?.includes(mark));
    if (paths.length === 0) return [];
    const operands = paths.map(quoteShellArgument).join(" ");
    return [{ mark, paths, showCommand: `git -C ${quoteShellArgument(checkoutPath)} update-index --no-${mark} -- ${operands}` }];
  });
}

/** list the registered checkouts whose folders lie inside another, innermost first, so removing each in turn deletes no other */
export async function findCheckoutsInside(
  registrations: readonly GitWorktreePorcelainRecord[], checkoutPath: string, folderExists: (path: string) => Promise<boolean>,
): Promise<string[]> {
  const inside: string[] = [];
  for (const { path } of registrations) {
    const below = relative(checkoutPath, path);
    if (below === "" || below === ".." || below.startsWith(`..${sep}`) || isAbsolute(below)) continue;
    if (await folderExists(path)) inside.push(path);
    // bytes that aren't UTF-8 decode to this character, so the folder can be there under its real name
    else if (path.includes("\uFFFD")) {
      throw new Error(`Git lists a checkout inside ${checkoutPath} as ${path}, a name that isn't valid UTF-8, so ARC can't tell whether its folder is still there; `
        + "save any work there and remove it with git worktree remove, or run git worktree prune if its folder is gone");
    }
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
  return `the name of ${path} in ${checkoutPath} isn't valid UTF-8, and the file is marked ${marks.join(" and ")}, so ARC can't tell whether it holds an edit; `
    + `look at the file, then clear its mark there with git update-index ${marks.map((mark) => `--no-${mark}`).join(" and ")}${sparse}`;
}

async function readEditedWithoutMarks(exec: GitExec, checkoutPath: string, paths: readonly string[]): Promise<string[]> {
  const folder = await mkdtemp(join(tmpdir(), "arc-unmarked-index-"));
  try {
    const indexFile = join(folder, "index"), input = `${paths.join("\0")}\0`;
    const { stdout: located } = await exec("git", ["rev-parse", "--git-path", "index"], { cwd: checkoutPath });
    await copyFile(resolve(checkoutPath, located.trim()), indexFile);
    // Git acts on only one of the two options in a single call
    for (const option of ["--no-skip-worktree", "--no-assume-unchanged"]) {
      await exec("git", ["update-index", option, "-z", "--stdin"], { cwd: checkoutPath, indexFile, input });
    }
    const { stdout } = await exec("git", ["status", "--porcelain", "-z", "--no-renames", "--untracked-files=no"],
      { cwd: checkoutPath, indexFile, preserveOutput: true });
    const changed = new Set(stdout.split("\0").filter((entry) => entry !== "").map((entry) => entry.slice(3)));
    return paths.filter((path) => changed.has(path));
  } finally { await rm(folder, { recursive: true, force: true }); }
}

async function isPresent(path: string): Promise<boolean> {
  try { await lstat(path); return true; }
  catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && (error.code === "ENOENT" || error.code === "ENOTDIR")) return false;
    throw error;
  }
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

/** admit explicitly named Git-ignored Markdown only with exact projection selection evidence */
import { lstat } from "node:fs/promises";
import { join } from "node:path";
import { readProjectedSelectionViaCli } from "../checks/projected-selection-cli.js";
import type { PathListSelection } from "../checks/path-list.js";
import type { GitExec } from "../git/index.js";
import { isCompletedGitFailure, isGitProcessError } from "../git/process-error.js";
import { ArcError, type ManagedPath } from "../kernel/index.js";
import { isProjectedPath } from "../layout/index.js";

/** read the installed projection's editable file list */
export type ReadProjectedMarkdownPaths = (root: string) => Promise<PathListSelection>;

async function readInstalledSelection(root: string): Promise<PathListSelection> {
  try {
    if (!(await lstat(join(root, ".arc", "system"))).isDirectory()) return { status: "ok", paths: [] };
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return { status: "ok", paths: [] };
    throw error;
  }
  return readProjectedSelectionViaCli(root, { changed: false });
}

/** intersect explicitly named ignored operands with ARC's editable projection */
export async function explicitProjectedMarkdownPaths(root: string, paths: readonly ManagedPath[], exec: GitExec,
  readSelection: ReadProjectedMarkdownPaths = readInstalledSelection): Promise<ReadonlySet<ManagedPath>> {
  const candidates = paths.filter(isProjectedPath);
  if (candidates.length === 0) return new Set();
  let ignored: Set<string>;
  try {
    const { stdout } = await exec("git", ["check-ignore", "-z", "--stdin"], {
      cwd: root, input: candidates.map(path => `./${path}\0`).join(""),
    });
    ignored = new Set(stdout.split("\0").filter(Boolean).map(path => path.replace(/^\.\//u, "")));
  } catch (error) {
    if (isGitProcessError(error) && isCompletedGitFailure(error) && error.exitCode === 1) return new Set();
    throw new ArcError("Cannot check which Markdown operands Git ignores. Repair Git access and retry.",
      "markdown.selection-failed", { cause: error });
  }
  if (ignored.size === 0) return new Set();
  const selection = await readSelection(root).catch((error: unknown) =>
    ({ status: "unavailable" as const, reason: String(error) }));
  if (selection.status === "unavailable") {
    throw new ArcError(`Cannot read projected Markdown selection: ${selection.reason}. Repair the selection and retry.`,
      "markdown.selection-unavailable");
  }
  const projected = new Set(selection.paths);
  return new Set(candidates.filter(path => ignored.has(path) && projected.has(path)));
}

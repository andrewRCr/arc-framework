/** the entry a partial Errand holds in this clone, read from the primary checkout's marker without the store */
import { lstat, readFile, realpath } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { readGitDirectories } from "../git/directories.js";
import type { GitExec } from "../git/exec.js";
import { readWorktreeMarker, resolveWorktreeMarkerPath, type WorktreeMarker } from "../git/worktree-marker.js";
import { parseGitWorktreePorcelainZ } from "../git/worktree-porcelain.js";
import { resolveArcPath } from "../layout/index.js";

const arcFolder = resolveArcPath({ kind: "arc-root" });

/** an entry as its marker names it: by list and ID, or by its title in the personal inbox where no ID was recorded */
export type InFlightEntry =
  | { readonly kind: "id"; readonly list: "personal" | "project"; readonly id: string }
  | { readonly kind: "title"; readonly title: string };

/** the open partial Errand with the entry it holds, if any; none open; or why that could not be read */
export type PartialErrandRead =
  | { readonly kind: "open"; readonly errand: string; readonly entry: InFlightEntry | null }
  | { readonly kind: "none" }
  | { readonly kind: "unreadable"; readonly reason: string };

type PrimaryCheckout = { readonly kind: "found"; readonly path: string } | Exclude<PartialErrandRead, { kind: "open" }>;

/**
 * read this clone's open partial Errand and the entry it holds, from any of the clone's worktrees
 * @param input - the root of the worktree asked from, and the executor for the one `git worktree list` that runs when
 *   Git's directory files do not lead to the primary checkout. A caller that already proved the primary path can supply it directly.
 * @returns the open Errand, none, or the reason neither is known; it never rejects, so each caller decides what an
 *   unreadable answer stops
 */
export async function readPartialErrand(input: { readonly checkoutRoot: string; readonly exec: GitExec; readonly primary?: true }): Promise<PartialErrandRead> {
  const primary = input.primary === true ? { kind: "found" as const, path: input.checkoutRoot }
    : await findPrimaryCheckout(input.checkoutRoot, input.exec);
  if (primary.kind !== "found") return primary;
  const read = await readWorktreeMarker(primary.path).catch((error: unknown) => (
    { kind: "malformed" as const, path: resolveWorktreeMarkerPath(primary.path), message: messageOf(error) }));
  if (read.kind === "malformed") return { kind: "unreadable", reason: `Cannot read the marker at ${read.path}: ${read.message}` };
  if (read.kind === "absent" || read.marker.createdFor?.kind !== "partial-errand") return { kind: "none" };
  return { kind: "open", errand: read.marker.createdFor.slug, entry: heldEntry(read.marker) };
}

function heldEntry({ originEntry, originEntryVersion }: WorktreeMarker): InFlightEntry | null {
  if (originEntry === undefined) return null;
  // only a start that saw the entry's ID records a version, so without one even `project:12345678` is a title
  const match = originEntryVersion === undefined ? null : /^(personal|project):([0-9a-f]{8})$/u.exec(originEntry);
  return match === null ? { kind: "title", title: originEntry }
    : { kind: "id", list: match[1] as "personal" | "project", id: match[2] ?? "" };
}

async function findPrimaryCheckout(checkoutRoot: string, exec: GitExec): Promise<PrimaryCheckout> {
  const directories = await readGitDirectories(checkoutRoot, { lstat, realpath, readFile: path => readFile(path, "utf8") }).catch(() => null);
  if (directories !== null) {
    const { gitDir, commonDir } = directories;
    if (gitDir === commonDir) return { kind: "found", path: checkoutRoot };
    // a separate or bare Git directory can be named `.git` too, and the folder around it is then no ARC checkout
    if (basename(commonDir) === ".git" && await holdsArc(dirname(commonDir))) return { kind: "found", path: dirname(commonDir) };
  }
  try {
    const { stdout } = await exec("git", ["worktree", "list", "--porcelain", "-z"], { cwd: checkoutRoot });
    const main = parseGitWorktreePorcelainZ(stdout)[0];
    if (main === undefined) return notFound(checkoutRoot, "Git lists no worktree");
    // the parser admits a missing head only for a bare repository, which has no primary checkout to hold a marker
    if (main.head === null) return { kind: "none" };
    if (await holdsArc(main.path)) return { kind: "found", path: main.path };
    return notFound(checkoutRoot, `Git lists ${main.path}, which holds no ${arcFolder} folder`);
  } catch (error) {
    return notFound(checkoutRoot, messageOf(error));
  }
}

async function holdsArc(folder: string): Promise<boolean> {
  return lstat(join(folder, arcFolder)).then(() => true, () => false);
}

function notFound(checkoutRoot: string, cause: string): PrimaryCheckout {
  return { kind: "unreadable", reason: `Cannot find the primary checkout from ${checkoutRoot}: ${cause}` };
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

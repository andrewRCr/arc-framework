/** prune empty lifecycle folders after projection retirement and once for older checkouts */
import type { BigIntStats } from "node:fs";
import { lstat, readdir, rmdir, writeFile } from "node:fs/promises";
import { join, posix } from "node:path";
import { PROJECTED_LIFECYCLE_ROOTS, projectInFlightGroup } from "../../layout/index.js";
import { loadProjectionGroups, ProjectionPartitionMismatch } from "./index-memory.js";
import type { ProjectionIndex } from "./index-schema.js";
import type { ProjectionRootState } from "./process-state.js";

const inFlightErrands = projectInFlightGroup("errand");
const placementRoots: readonly string[] = [
  ...PROJECTED_LIFECYCLE_ROOTS,
  ".arc/backlog/planned", ".arc/backlog/provisional",
  posix.dirname(inFlightErrands), inFlightErrands, projectInFlightGroup("design-unit"),
];
const sweepStamp = "empty-lifecycle-folders-v1";

/** Check from the checkout down, returning null for a filesystem refusal and undefined for a missing or opaque folder. */
async function ordinaryDirectory(checkout: string, path: string): Promise<BigIntStats | null | undefined> {
  let at = checkout;
  let stats: BigIntStats | undefined;
  try {
    for (const part of path.split("/")) {
      at = join(at, part);
      stats = await lstat(at, { bigint: true });
      if (!stats.isDirectory()) return undefined;
    }
    return stats;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    return code === "ENOENT" || code === "ENOTDIR" ? undefined : null;
  }
}

function spellingsByCase(paths: Iterable<string>): ReadonlyMap<string, readonly string[]> {
  const byCase = new Map<string, string[]>();
  for (const path of paths) {
    const key = path.toLowerCase();
    const spellings = byCase.get(key);
    if (spellings === undefined) byCase.set(key, [path]);
    else spellings.push(path);
  }
  return byCase;
}

const placementSpellings = spellingsByCase(placementRoots);

/** Keep the named directory and any alternate spelling that reaches the same directory on disk. */
async function keepsFolder(checkout: string, path: string, directory: BigIntStats,
  spellings: ReadonlyMap<string, readonly string[]>): Promise<boolean> {
  const candidates = spellings.get(path.toLowerCase()) ?? [];
  if (candidates.includes(path)) return true;
  for (const candidate of candidates) {
    const other = await ordinaryDirectory(checkout, candidate);
    if (other === null || other !== undefined && (other.ino === 0n || directory.ino === 0n
      || other.dev === directory.dev && other.ino === directory.ino)) return true;
  }
  return false;
}

async function removeEmptyFolder(path: string): Promise<"removed" | "retained" | "retry"> {
  try {
    await rmdir(path);
    return "removed";
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT") return "removed";
    return code === "ENOTEMPTY" || code === "EEXIST" || code === "ENOTDIR" ? "retained" : "retry";
  }
}

function lifecycleFolder(file: string): string | null {
  const folder = posix.dirname(file);
  return posix.normalize(folder) === folder && !folder.includes("\\")
    && PROJECTED_LIFECYCLE_ROOTS.some(base => folder.startsWith(`${base}/`)) ? folder : null;
}

/** Retire the empty parents of settled removals up to the enclosing placement root. */
export async function pruneRemovedProjectionFolders(root: ProjectionRootState, index: ProjectionIndex,
  paths: readonly string[]): Promise<void> {
  const folders = new Set<string>();
  for (const path of paths) {
    const folder = lifecycleFolder(path);
    if (folder !== null && index.entries[path] === undefined) folders.add(folder);
  }
  for (const folder of folders) await pruneAncestors(root, folder);
}

async function pruneAncestors(root: ProjectionRootState, folder: string): Promise<void> {
  for (let at = folder; !placementRoots.includes(at); at = posix.dirname(at)) {
    if (!root.writable(`${at}/`)) break;
    await root.context.checkpoint?.();
    const directory = await ordinaryDirectory(root.checkout, at);
    if (directory == null || await keepsFolder(root.checkout, at, directory, placementSpellings)) break;
    if (await removeEmptyFolder(join(root.checkout, at)) !== "removed") break;
  }
}

/** Walk leaf first, leaving objects at planned or indexed file destinations for the file guard. */
async function sweepFolders(root: ProjectionRootState, path: string,
  fileSpellings: ReadonlyMap<string, readonly string[]>): Promise<boolean> {
  const directory = await ordinaryDirectory(root.checkout, path);
  if (directory == null) return directory === undefined;
  if (await keepsFolder(root.checkout, path, directory, fileSpellings)) return true;
  const absolute = join(root.checkout, path);
  const entries = await readdir(absolute, { withFileTypes: true }).catch(() => null);
  if (entries === null) return false;
  let complete = true;
  for (const entry of entries) {
    if (entry.isDirectory() && !await sweepFolders(root, `${path}/${entry.name}`, fileSpellings)) complete = false;
  }
  if (placementRoots.includes(path)) return complete;
  await root.context.checkpoint?.();
  const current = await ordinaryDirectory(root.checkout, path);
  if (current == null) return complete && current === undefined;
  if (await keepsFolder(root.checkout, path, current, placementSpellings)
    || await keepsFolder(root.checkout, path, current, fileSpellings)) return complete;
  return await removeEmptyFolder(absolute) !== "retry" && complete;
}

/** Check for a per-checkout completion stamp under the projection lease before scanning the lifecycle roots. */
export async function sweepEmptyProjectionFoldersOnce(root: ProjectionRootState, index: ProjectionIndex,
  planned: Iterable<string>): Promise<void> {
  const stamp = join(root.location.stateDir, sweepStamp);
  if (!PROJECTED_LIFECYCLE_ROOTS.every(path => root.writable(`${path}/`))) return;
  const needed = await lstat(stamp).then(() => false, (error: unknown) => (error as NodeJS.ErrnoException).code === "ENOENT");
  if (!needed) return;
  try {
    loadProjectionGroups(index, "all");
  } catch (error) {
    // A sweep cannot distinguish file destinations from stale folders without the cold partitions.
    if (error instanceof ProjectionPartitionMismatch) return;
    throw error;
  }
  const files = spellingsByCase(new Set([...Object.keys(index.entries), ...planned]));
  let complete = true;
  for (const path of PROJECTED_LIFECYCLE_ROOTS) {
    if (!await sweepFolders(root, path, files)) complete = false;
  }
  if (!complete) return;
  await root.context.checkpoint?.();
  // A refused stamp leaves the sweep eligible on the next refresh.
  await writeFile(stamp, "", { flag: "wx" }).catch(() => undefined);
}

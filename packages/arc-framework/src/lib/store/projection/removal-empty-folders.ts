/** prune empty lifecycle folders after projection retirement and once for older checkouts */
import { lstatSync, readdirSync, rmdirSync, writeFileSync, type BigIntStats } from "node:fs";
import { join, posix } from "node:path";
import { PROJECTED_LIFECYCLE_ROOTS, projectInFlightGroup } from "../../layout/index.js";
import type { ProjectionIndex } from "./index-schema.js";
import type { ProjectionRootState } from "./process-state.js";

const inFlightErrands = projectInFlightGroup("errand");
const placementRoots: readonly string[] = [
  ...PROJECTED_LIFECYCLE_ROOTS,
  ".arc/backlog/planned", ".arc/backlog/provisional",
  posix.dirname(inFlightErrands), inFlightErrands, projectInFlightGroup("design-unit"),
];
const sweepStamp = "empty-lifecycle-folders-v1";

/** check from the checkout down so no directory link is followed, including a link at `.arc` */
function ordinaryDirectory(checkout: string, path: string): BigIntStats | undefined {
  let at = checkout;
  let stats: BigIntStats | undefined;
  for (const part of path.split("/")) {
    at = join(at, part);
    stats = lstatSync(at, { bigint: true, throwIfNoEntry: false });
    if (!stats?.isDirectory()) return undefined;
  }
  return stats;
}

/** keep the fixed placement roots even when a directory listing uses a different spelling */
function isPlacementRoot(checkout: string, path: string, directory: BigIntStats): boolean {
  const canonical = path.toLowerCase();
  if (!placementRoots.includes(canonical)) return false;
  if (canonical === path) return true;
  const placement = ordinaryDirectory(checkout, canonical);
  return placement !== undefined && (placement.ino === 0n || directory.ino === 0n
    || (placement.dev === directory.dev && placement.ino === directory.ino));
}

function removeEmptyFolder(path: string): boolean {
  try {
    rmdirSync(path);
    return true;
  } catch {
    // a newly added file, unreadable directory, or other filesystem refusal leaves it in place
    return false;
  }
}

function lifecycleFolder(file: string): string | null {
  const folder = posix.dirname(file);
  return posix.normalize(folder) === folder && !folder.includes("\\")
    && PROJECTED_LIFECYCLE_ROOTS.some(base => folder.startsWith(`${base}/`)) ? folder : null;
}

/** retire the empty parents of settled removals up to the enclosing placement root */
export async function pruneRemovedProjectionFolders(root: ProjectionRootState, index: ProjectionIndex,
  paths: readonly string[]): Promise<void> {
  const folders = new Set<string>();
  for (const path of paths) {
    const folder = lifecycleFolder(path);
    if (folder !== null && index.entries[path] === undefined) folders.add(folder);
  }
  if (folders.size === 0) return;
  await root.context.checkpoint?.();
  for (const folder of folders) pruneAncestors(root, folder);
}

function pruneAncestors(root: ProjectionRootState, folder: string): void {
  try {
    for (let at = folder; !placementRoots.includes(at); at = posix.dirname(at)) {
      if (!root.writable(`${at}/`)) break;
      const directory = ordinaryDirectory(root.checkout, at);
      if (directory === undefined || isPlacementRoot(root.checkout, at, directory) || !removeEmptyFolder(join(root.checkout, at))) break;
    }
  } catch {
    // folder cleanup is independent of file retirement
  }
}

/** visit ordinary directories only, removing them from the leaves upward */
function sweepFolders(checkout: string, path: string): void {
  const directory = ordinaryDirectory(checkout, path);
  if (directory === undefined) return;
  const absolute = join(checkout, path);
  for (const entry of readdirSync(absolute, { withFileTypes: true })) {
    if (entry.isDirectory()) sweepFolders(checkout, `${path}/${entry.name}`);
  }
  if (!isPlacementRoot(checkout, path, directory)) removeEmptyFolder(absolute);
}

/** check for a per-checkout completion stamp under the projection lease before scanning the lifecycle roots */
export async function sweepEmptyProjectionFoldersOnce(root: ProjectionRootState): Promise<void> {
  const stamp = join(root.location.stateDir, sweepStamp);
  if (!PROJECTED_LIFECYCLE_ROOTS.every(path => root.writable(`${path}/`))) return;
  await root.context.checkpoint?.();
  try {
    if (lstatSync(stamp, { throwIfNoEntry: false }) !== undefined) return;
    for (const path of PROJECTED_LIFECYCLE_ROOTS) sweepFolders(root.checkout, path);
    writeFileSync(stamp, "", { flag: "wx" });
  } catch {
    // leave the sweep eligible on the next refresh if the filesystem refused it
  }
}

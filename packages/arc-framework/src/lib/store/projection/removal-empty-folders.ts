/** prune empty lifecycle folders after projection retirement and once for older checkouts */
import { lstatSync, readdirSync, rmdirSync, writeFileSync, type BigIntStats } from "node:fs";
import { join, posix } from "node:path";
import { PROJECTED_LIFECYCLE_ROOTS, projectInFlightGroup } from "../../layout/index.js";
import { loadProjectionGroups } from "./index-memory.js";
import type { ProjectionIndex } from "./index-schema.js";
import type { ProjectionRootState } from "./process-state.js";

const inFlightErrands = projectInFlightGroup("errand");
const placementRoots: readonly string[] = [
  ...PROJECTED_LIFECYCLE_ROOTS,
  ".arc/backlog/planned", ".arc/backlog/provisional",
  posix.dirname(inFlightErrands), inFlightErrands, projectInFlightGroup("design-unit"),
];
const sweepStamp = "empty-lifecycle-folders-v1";

/** identify an ordinary directory without following any link, including one at `.arc` */
function directoryIdentity(checkout: string, path: string): string | null | undefined {
  let at = checkout;
  let stats: BigIntStats | undefined;
  for (const part of path.split("/")) {
    at = join(at, part);
    stats = lstatSync(at, { bigint: true, throwIfNoEntry: false });
    if (!stats?.isDirectory()) return undefined;
  }
  return stats === undefined || stats.ino === 0n ? null : `${stats.dev}:${stats.ino}`;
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

/** retain placement roots and recovery destinations even when their spelling differs from the listing */
function protectedDirectoryIdentities(checkout: string, index: ProjectionIndex): ReadonlySet<string> | null {
  loadProjectionGroups(index, "walked");
  const paths = new Set(placementRoots);
  for (const [path, entry] of Object.entries(index.entries)) {
    if (entry.kind !== "record" || entry.copies.length === 0) continue;
    for (let folder = lifecycleFolder(path); folder !== null && !placementRoots.includes(folder); folder = posix.dirname(folder)) {
      paths.add(folder);
    }
  }
  const retained = new Set<string>();
  try {
    for (const path of paths) {
      const identity = directoryIdentity(checkout, path);
      if (identity === null) return null;
      if (identity !== undefined) retained.add(identity);
    }
  } catch {
    // an unreadable protected directory could be an alias of a cleanup candidate
    return null;
  }
  return retained;
}

/** retire the empty parents of settled removals, keeping destinations needed by other outstanding copies */
export async function pruneRemovedProjectionFolders(root: ProjectionRootState, index: ProjectionIndex,
  paths: readonly string[]): Promise<void> {
  const folders = new Set<string>();
  for (const path of paths) {
    const folder = lifecycleFolder(path);
    if (folder !== null && index.entries[path] === undefined) folders.add(folder);
  }
  if (folders.size === 0) return;
  await root.context.checkpoint?.();
  const retained = protectedDirectoryIdentities(root.checkout, index);
  if (retained === null) return;
  for (const folder of folders) pruneAncestors(root, folder, retained);
}

function pruneAncestors(root: ProjectionRootState, folder: string, retained: ReadonlySet<string>): void {
  try {
    for (let at = folder; !placementRoots.includes(at); at = posix.dirname(at)) {
      if (!root.writable(`${at}/`)) break;
      const identity = directoryIdentity(root.checkout, at);
      if (typeof identity !== "string" || retained.has(identity) || !removeEmptyFolder(join(root.checkout, at))) break;
    }
  } catch {
    // folder cleanup is independent of file retirement
  }
}

/** visit ordinary directories only, removing them from the leaves upward */
function sweepFolders(checkout: string, path: string, retained: ReadonlySet<string>): void {
  const identity = directoryIdentity(checkout, path);
  if (identity === undefined) return;
  const absolute = join(checkout, path);
  for (const entry of readdirSync(absolute, { withFileTypes: true })) {
    if (entry.isDirectory()) sweepFolders(checkout, `${path}/${entry.name}`, retained);
  }
  if (identity !== null && !retained.has(identity)) removeEmptyFolder(absolute);
}

/** check for a per-checkout completion stamp under the projection lease before scanning the lifecycle roots */
export async function sweepEmptyProjectionFoldersOnce(root: ProjectionRootState, index: ProjectionIndex): Promise<void> {
  const stamp = join(root.location.stateDir, sweepStamp);
  if (!PROJECTED_LIFECYCLE_ROOTS.every(path => root.writable(`${path}/`))) return;
  await root.context.checkpoint?.();
  try {
    if (lstatSync(stamp, { throwIfNoEntry: false }) !== undefined) return;
    const retained = protectedDirectoryIdentities(root.checkout, index);
    if (retained === null) return;
    for (const path of PROJECTED_LIFECYCLE_ROOTS) sweepFolders(root.checkout, path, retained);
    writeFileSync(stamp, "", { flag: "wx" });
  } catch {
    // leave the sweep eligible on the next refresh if the filesystem refused it
  }
}

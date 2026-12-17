/** prune empty lifecycle folders after projection retirement and once for older checkouts */
import { lstatSync, readdirSync, rmdirSync, writeFileSync } from "node:fs";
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

/** check from the checkout down so no directory link is followed, including a link at `.arc` */
function ordinaryDirectory(checkout: string, path: string): boolean {
  let at = checkout;
  for (const part of path.split("/")) {
    at = join(at, part);
    if (!lstatSync(at, { throwIfNoEntry: false })?.isDirectory()) return false;
  }
  return true;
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

/** retain the destinations that aside settlement may still link back into */
function recoveryFolders(index: ProjectionIndex): ReadonlySet<string> {
  loadProjectionGroups(index, "walked");
  const retained = new Set<string>();
  for (const [path, entry] of Object.entries(index.entries)) {
    if (entry.kind !== "record" || entry.copies.length === 0) continue;
    for (let folder = lifecycleFolder(path); folder !== null && !placementRoots.includes(folder); folder = posix.dirname(folder)) {
      retained.add(folder);
    }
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
  const retained = recoveryFolders(index);
  for (const folder of folders) {
    try {
      for (let at = folder; !placementRoots.includes(at) && !retained.has(at); at = posix.dirname(at)) {
        if (!root.writable(`${at}/`) || !ordinaryDirectory(root.checkout, at) || !removeEmptyFolder(join(root.checkout, at))) break;
      }
    } catch {
      // folder cleanup is independent of file retirement
    }
  }
}

/** visit ordinary directories only, removing them from the leaves upward */
function sweepFolders(checkout: string, path: string, retained: ReadonlySet<string>): void {
  const absolute = join(checkout, path);
  for (const entry of readdirSync(absolute, { withFileTypes: true })) {
    const child = `${path}/${entry.name}`;
    if (entry.isDirectory() && ordinaryDirectory(checkout, child)) sweepFolders(checkout, child, retained);
  }
  if (!placementRoots.includes(path) && !retained.has(path)) removeEmptyFolder(absolute);
}

/** check for a per-checkout completion stamp under the projection lease before scanning the lifecycle roots */
export async function sweepEmptyProjectionFoldersOnce(root: ProjectionRootState, index: ProjectionIndex): Promise<void> {
  const stamp = join(root.location.stateDir, sweepStamp);
  if (!PROJECTED_LIFECYCLE_ROOTS.every(path => root.writable(`${path}/`))) return;
  await root.context.checkpoint?.();
  try {
    if (lstatSync(stamp, { throwIfNoEntry: false }) !== undefined) return;
    const retained = recoveryFolders(index);
    for (const path of PROJECTED_LIFECYCLE_ROOTS) {
      if (ordinaryDirectory(root.checkout, path)) sweepFolders(root.checkout, path, retained);
    }
    writeFileSync(stamp, "", { flag: "wx" });
  } catch {
    // leave the sweep eligible on the next refresh if the filesystem refused it
  }
}

/** Create the folder a laid path needs, naming the regular file that occupies it, or the link in it, where there is one. */
import { mkdir } from "node:fs/promises";
import { dirname, join } from "node:path";
import { readStat } from "./change-detection.js";
import type { RefusedMark } from "./index-schema.js";
import { projectionLinkRemedy, readProjectionLinkBoundary } from "./discovery-links.js";
import type { Remedy } from "../refusal.js";

/**
 * Create a laid path's folder unless a link stands in it. The links are read again here, since the caller's own reading
 * is stale once it has waited.
 * @param checkout - The checkout root.
 * @param path - The repository-relative path to be laid.
 * @returns Null once the folder exists, or the report naming what keeps the path unlaid.
 */
export async function openLayFolder(checkout: string, path: string): Promise<RefusedMark | null> {
  const link = await linkInFolder(checkout, path);
  if (link !== null) return { reason: `A symbolic link at ${link} stands where a folder ${path} needs belongs, so it was not laid.`,
    remedy: projectionLinkRemedy(link) };
  const occupying = await ensureLayFolder(checkout, path);
  return occupying === null ? null : occupiedFolderMark(checkout, path, occupying);
}

/** Find the link in one of a path's folders, if any; one at the path itself is the caller's to judge. */
export async function linkInFolder(checkout: string, path: string): Promise<string | null> {
  const folder = dirname(path);
  return (await readProjectionLinkBoundary(checkout, [folder]))(folder);
}

/** The repair for a link or a regular file in one of a path's folders, or null where nothing stands there. */
export async function folderObstruction(checkout: string, path: string): Promise<Remedy | null> {
  const link = await linkInFolder(checkout, path);
  if (link !== null) return projectionLinkRemedy(link);
  const file = await occupyingFolderFile(checkout, path);
  return file === null ? null : occupiedFolderMark(checkout, path, file).remedy;
}

/**
 * Create a laid path's folder.
 * @param checkout - The checkout root.
 * @param path - The repository-relative path to be laid.
 * @returns Null once the folder exists, or the repository-relative path of the regular file occupying one of its folders.
 */
export async function ensureLayFolder(checkout: string, path: string): Promise<string | null> {
  try {
    await mkdir(join(checkout, dirname(path)), { recursive: true });
    return null;
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    const occupying = code === "ENOTDIR" || code === "EEXIST" ? await occupyingFolderFile(checkout, path) : null;
    if (occupying === null) throw error;
    return occupying;
  }
}

/** Find the regular file occupying a needed ancestor, if any. */
export async function occupyingFolderFile(checkout: string, path: string): Promise<string | null> {
  const folders = path.split("/").slice(0, -1);
  for (let length = 1; length <= folders.length; length += 1) {
    const folder = folders.slice(0, length).join("/");
    const stat = await readStat(join(checkout, folder));
    if (stat === null) return null;
    if (stat.type === "file") return folder;
  }
  return null;
}

/** The report for a path left unlaid while a regular file occupies one of its folders. */
export function occupiedFolderMark(checkout: string, path: string, occupying: string): RefusedMark {
  return { reason: `A regular file at ${occupying} occupies a folder ${path} needs, so it was not laid.`,
    remedy: { text: `Move or delete ${join(checkout, occupying)}, then run any arc command from ${checkout}; it lays ${path}.` } };
}

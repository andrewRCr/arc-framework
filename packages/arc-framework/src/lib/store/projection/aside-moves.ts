/**
 * The moves a swap makes, renaming a file into the aside folder and linking one onto its path, each inside the bounded
 * retry, since a reader holding the file without sharing delete access refuses them for a moment on Windows.
 */
import { link, rename } from "node:fs/promises";
import { join } from "node:path";
import { retryTransientFileSystemRefusal } from "../../kernel/fs-retry.js";
import type { Remedy } from "../refusal.js";
import { projectionLinkRemedy, readProjectionLinkBoundary } from "./discovery-links.js";
import { readStat } from "./change-detection.js";
import { notAFileRemedy } from "./read-gate.js";
import { ensureLayFolder, occupiedFolderMark, occupyingFolderFile } from "./lay-folder.js";

/** The two file-system operations a swap makes, native unless a test injects its own. */
export interface SwapFileSystem {
  readonly rename: (from: string, to: string) => Promise<void>;
  readonly link: (existing: string, path: string) => Promise<void>;
}

/** How a caller's moves run, each part the system's unless a test injects its own. */
export interface SwapMoves {
  /** Confirm the caller still owns its lease immediately before a mutation. */
  readonly checkpoint?: () => Promise<void>;
  readonly fs?: Partial<SwapFileSystem>;
  /** The bounded retry's sleep, for a test that runs it without waiting. */
  readonly retrySleep?: (milliseconds: number) => Promise<void>;
}

/** The moves, each inside the bounded retry. */
export interface RetriedMoves {
  /** Rename a file, throwing the last refusal once the bound is past. */
  readonly rename: (from: string, to: string) => Promise<void>;
  /** Move a projected file aside, yielding to a link found at its path or in its parents. */
  readonly moveProjectionPathAside: (checkout: string, path: string, aside: string) => Promise<boolean>;
  /** Link a file onto a repository-relative projection path, yielding to occupied paths and links. */
  readonly linkProjectionPath: (existing: string, checkout: string, path: string) => Promise<ProjectionLinkResult>;
}

export type ProjectionLinkResult = { readonly kind: "linked" } | { readonly kind: "occupied" }
  | { readonly kind: "blocked"; readonly remedy: Remedy };

async function linkProjectionPath(
  existing: string, checkout: string, path: string, linkFile: SwapFileSystem["link"], checkpoint: SwapMoves["checkpoint"],
): Promise<ProjectionLinkResult> {
  const beforeFolder = await readProjectionLinkBoundary(checkout, [path]);
  const folderLink = beforeFolder(path);
  if (folderLink !== null) return { kind: "blocked", remedy: projectionLinkRemedy(folderLink) };
  const occupying = await ensureLayFolder(checkout, path);
  if (occupying !== null) return { kind: "blocked", remedy: occupiedFolderMark(checkout, path, occupying).remedy };
  await checkpoint?.();
  const beforeLink = await readProjectionLinkBoundary(checkout, [path]);
  const blockingLink = beforeLink(path);
  if (blockingLink !== null) return { kind: "blocked", remedy: projectionLinkRemedy(blockingLink) };
  const absolute = join(checkout, path);
  try {
    await linkFile(existing, absolute);
    return { kind: "linked" };
  } catch (error) {
    return projectionLinkRefusal(error, checkout, path, absolute);
  }
}

/** Distinguish a competing save from an obstructed destination when the exclusive link is refused. */
async function projectionLinkRefusal(error: unknown, checkout: string, path: string, absolute: string): Promise<ProjectionLinkResult> {
  const code = (error as NodeJS.ErrnoException).code;
  if (code === "EEXIST") {
    const type = (await readStat(absolute))?.type;
    if (type === "symlink") return { kind: "blocked", remedy: projectionLinkRemedy(path) };
    return type === "other" ? { kind: "blocked", remedy: notAFileRemedy(absolute) } : { kind: "occupied" };
  }
  if (code === "ENOTDIR") {
    const file = await occupyingFolderFile(checkout, path);
    if (file !== null) return { kind: "blocked", remedy: occupiedFolderMark(checkout, path, file).remedy };
  }
  throw error;
}

/**
 * Bind a caller's moves to the bounded retry.
 * @param moves - The operations and sleep a test injects, if any.
 * @returns The retried moves.
 */
export function retriedMoves(moves: SwapMoves): RetriedMoves {
  const sleep = moves.retrySleep;
  const retry = <T>(operation: () => Promise<T>): Promise<T> =>
    retryTransientFileSystemRefusal(async () => { await moves.checkpoint?.(); return operation(); }, sleep === undefined ? {} : { sleep });
  const renameFile = moves.fs?.rename ?? rename;
  const linkFile = moves.fs?.link ?? link;
  return {
    rename: (from, to) => retry(() => renameFile(from, to)),
    moveProjectionPathAside: (checkout, path, aside) => retry(async () => {
      const boundary = await readProjectionLinkBoundary(checkout, [path]);
      if (boundary(path) !== null) return false;
      const source = join(checkout, path);
      try {
        await renameFile(source, aside);
        return true;
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if ((code === "ENOENT" || code === "ENOTDIR") && await readStat(source) === null) return false;
        throw error;
      }
    }),
    linkProjectionPath: (existing, checkout, path) =>
      retry(() => linkProjectionPath(existing, checkout, path, linkFile, moves.checkpoint)),
  };
}

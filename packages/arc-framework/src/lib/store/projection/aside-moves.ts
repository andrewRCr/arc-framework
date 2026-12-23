/**
 * The moves a swap makes, renaming a file into the aside folder and linking one onto its path, each inside the bounded
 * retry, since a reader holding the file without sharing delete access refuses them for a moment on Windows.
 */
import { link, rename } from "node:fs/promises";
import { dirname, join } from "node:path";
import { retryTransientFileSystemRefusal } from "../../kernel/fs-retry.js";
import type { Remedy } from "../refusal.js";
import { projectionLinkRemedy, readProjectionLinkBoundary } from "./discovery-links.js";
import { readStat } from "./change-detection.js";
import { notAFileRemedy } from "./read-gate.js";
import { ensureLayFolder, linkInFolder, occupiedFolderMark, occupyingFolderFile } from "./lay-folder.js";

/** How many times a link recreates a folder that disappears before it, leaving the path to a later command past that. */
const FOLDER_ATTEMPTS = 3;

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
  /**
   * Move a projected file aside, yielding to a link in its folders, and to one at its path unless the caller moves that
   * link as itself.
   */
  readonly moveProjectionPathAside: (checkout: string, path: string, aside: string,
    options?: { readonly linkAtPath: "move" }) => Promise<ProjectionMoveResult>;
  /** Link a file onto a repository-relative projection path, yielding to occupied paths and links. */
  readonly linkProjectionPath: (existing: string, checkout: string, path: string) => Promise<ProjectionLinkResult>;
}

/** A move aside as it ended; `absent` moved nothing, the file having gone first. */
export type ProjectionMoveResult = { readonly kind: "moved" } | { readonly kind: "absent" }
  | { readonly kind: "blocked"; readonly remedy: Remedy };

export type ProjectionLinkResult = { readonly kind: "linked" } | { readonly kind: "occupied" }
  | { readonly kind: "blocked"; readonly remedy: Remedy };

/** One try at a link: its result, or that the destination's folder went before it with the linked file still there. */
type LinkAttempt = ProjectionLinkResult | { readonly kind: "folder-gone" };

async function linkProjectionPath(
  existing: string, checkout: string, path: string, linkFile: SwapFileSystem["link"], checkpoint: SwapMoves["checkpoint"],
): Promise<ProjectionLinkResult> {
  for (let attempt = 1; attempt <= FOLDER_ATTEMPTS; attempt += 1) {
    const result = await attemptLink(existing, checkout, path, linkFile, checkpoint);
    if (result.kind !== "folder-gone") return result;
  }
  return { kind: "blocked", remedy: { text: `${dirname(join(checkout, path))} was removed each time ${path} was laid in it. `
    + `Let whatever removes it finish, then run any arc command from ${checkout}; it lays ${path}.` } };
}

async function attemptLink(
  existing: string, checkout: string, path: string, linkFile: SwapFileSystem["link"], checkpoint: SwapMoves["checkpoint"],
): Promise<LinkAttempt> {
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
    return projectionLinkRefusal(error, { existing, checkout, path, absolute });
  }
}

/** Distinguish a competing save, an obstructed destination, and a folder that went, when the exclusive link is refused. */
async function projectionLinkRefusal(error: unknown,
  { existing, checkout, path, absolute }: { existing: string; checkout: string; path: string; absolute: string }): Promise<LinkAttempt> {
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
  // The same code names a missing staged file or saved copy, which no folder brings back.
  if ((code === "ENOENT" || code === "ENOTDIR") && await readStat(existing) !== null) return { kind: "folder-gone" };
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
    moveProjectionPathAside: (checkout, path, aside, options) => retry(async () => {
      const link = options?.linkAtPath === "move" ? await linkInFolder(checkout, path)
        : (await readProjectionLinkBoundary(checkout, [path]))(path);
      if (link !== null) return { kind: "blocked", remedy: projectionLinkRemedy(link) };
      const source = join(checkout, path);
      try {
        await renameFile(source, aside);
        return { kind: "moved" };
      } catch (error) {
        const code = (error as NodeJS.ErrnoException).code;
        if ((code === "ENOENT" || code === "ENOTDIR") && await readStat(source) === null) return { kind: "absent" };
        throw error;
      }
    }),
    linkProjectionPath: (existing, checkout, path) =>
      retry(() => linkProjectionPath(existing, checkout, path, linkFile, moves.checkpoint)),
  };
}

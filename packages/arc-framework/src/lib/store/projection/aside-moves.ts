/**
 * The moves a swap makes, renaming a file into the aside folder and linking one onto its path, each inside the bounded
 * retry, since a reader holding the file without sharing delete access refuses them for a moment on Windows.
 */
import { link, rename } from "node:fs/promises";
import { join } from "node:path";
import { retryTransientFileSystemRefusal } from "../../kernel/fs-retry.js";
import type { Remedy } from "../refusal.js";
import { projectionLinkRemedy, readProjectionLinkBoundary } from "./discovery-links.js";
import { ensureLayFolder, occupiedFolderMark } from "./lay-folder.js";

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

type ProjectionLinkResult = { readonly kind: "linked" } | { readonly kind: "occupied" }
  | { readonly kind: "blocked"; readonly remedy: Remedy };

async function linkProjectionPath(
  existing: string, checkout: string, path: string, linkFile: SwapFileSystem["link"], checkpoint: SwapMoves["checkpoint"],
): Promise<ProjectionLinkResult> {
  const boundary = await readProjectionLinkBoundary(checkout, [path]);
  const blockingLink = boundary(path);
  if (blockingLink !== null) return { kind: "blocked", remedy: projectionLinkRemedy(blockingLink) };
  await checkpoint?.();
  const occupying = await ensureLayFolder(checkout, path);
  if (occupying !== null) return { kind: "blocked", remedy: occupiedFolderMark(checkout, path, occupying).remedy };
  await checkpoint?.();
  await linkFile(existing, join(checkout, path));
  return { kind: "linked" };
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
      await renameFile(join(checkout, path), aside);
      return true;
    }),
    linkProjectionPath: async (existing, checkout, path) => {
      try {
        return await retry(() => linkProjectionPath(existing, checkout, path, linkFile, moves.checkpoint));
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "EEXIST") return { kind: "occupied" };
        throw error;
      }
    },
  };
}

/** durable retry cleanup for Errand close checkout locks */

import { readFile, unlink } from "node:fs/promises";
import { isAbsolute, resolve } from "node:path";

import type { GitExec } from "../git/exec.js";
import { scanRegisteredWorktrees } from "../git/worktree-roster.js";

const RECEIPT_KIND = "arc-errand-close-head-lock";
const CLAIM_ID_PATTERN = /^[0-9a-f]{32}$/u;

interface ErrandCloseHeadLockReceiptV1 {
  readonly version: 1;
  readonly kind: typeof RECEIPT_KIND;
  readonly slug: string;
  readonly claimId: string;
  readonly checkoutPath: string;
  readonly generation: string;
}

/** file boundaries used to recover one checkout lock receipt */
export interface CloseHeadLockFileIO {
  read(path: string): Promise<string>;
  unlink(path: string): Promise<void>;
}

const NODE_FILE_IO: CloseHeadLockFileIO = {
  read: (path) => readFile(path, "utf8"),
  unlink,
};

/** result of inspecting an abandoned close receipt after terminal identity absence */
export type FinalizedCloseHeadLockRecovery =
  | { kind: "absent" | "recovered" }
  | { kind: "blocked"; message: string }
  | { kind: "error"; message: string };

/**
 * remove an exact ARC-owned close lock after terminal identity absence.
 *
 * a close no longer locks checkouts, but one interrupted under an earlier build can have left its
 * receipt in any registered checkout, where it blocks every Git operation that writes HEAD.
 *
 * @param options - repository, finalized Errand slug, optional exact claim, and file boundary
 * @returns whether no matching receipt existed, it was recovered, or cleanup failed
 */
export async function recoverFinalizedErrandCloseHeadLock(options: {
  exec: GitExec;
  slug: string;
  claimId?: string;
  fileIO?: CloseHeadLockFileIO;
}): Promise<FinalizedCloseHeadLockRecovery> {
  const fileIO = options.fileIO ?? NODE_FILE_IO;
  const roster = await scanRegisteredWorktrees(options.exec);
  if (!roster.ok) return { kind: "error", message: roster.message };

  let recovered = false;
  for (const worktree of roster.worktrees) {
    if (!worktree.folderPresent) continue;
    const result = await recoverCheckoutHeadLock({
      ...options,
      checkoutPath: worktree.path,
      fileIO,
    });
    if (result.kind === "blocked" || result.kind === "error") return result;
    recovered ||= result.kind === "recovered";
  }
  return { kind: recovered ? "recovered" : "absent" };
}

async function recoverCheckoutHeadLock(options: {
  exec: GitExec;
  checkoutPath: string;
  slug: string;
  claimId?: string;
  fileIO: CloseHeadLockFileIO;
}): Promise<FinalizedCloseHeadLockRecovery> {
  const lockPath = await resolveHeadLockPath(options.exec, options.checkoutPath);
  if (lockPath.kind === "error") return lockPath;
  let bytes: string;
  try {
    bytes = await options.fileIO.read(lockPath.path);
  } catch (error) {
    return errorCode(error) === "ENOENT"
      ? { kind: "absent" }
      : { kind: "error", message: errorMessage(error) };
  }
  const receipt = parseReceipt(bytes);
  if (receipt === null
    || receipt.slug !== options.slug
    || (options.claimId !== undefined && receipt.claimId !== options.claimId)
    || receipt.checkoutPath !== options.checkoutPath) {
    return { kind: "absent" };
  }
  // identity absence proves the close is terminal. exact bytes prevent cleanup from
  // removing a replacement lock generation published after this read.
  let currentBytes: string;
  try {
    currentBytes = await options.fileIO.read(lockPath.path);
  } catch (error) {
    return errorCode(error) === "ENOENT"
      ? { kind: "absent" }
      : { kind: "error", message: errorMessage(error) };
  }
  if (currentBytes !== bytes) {
    return { kind: "blocked", message: "Checkout-lock generation changed during terminal recovery." };
  }
  try {
    await options.fileIO.unlink(lockPath.path);
  } catch (error) {
    if (errorCode(error) !== "ENOENT") return { kind: "error", message: errorMessage(error) };
  }
  return { kind: "recovered" };
}

async function resolveHeadLockPath(
  exec: GitExec,
  checkoutPath: string,
): Promise<{ kind: "ready"; path: string } | { kind: "error"; message: string }> {
  const remedy = "Inspect git worktree list --porcelain; if the folder is gone, prune its stale registration "
    + "with git worktree prune, otherwise repair the checkout, then retry.";
  let gitHeadPath: string;
  try {
    gitHeadPath = (await exec("git", ["rev-parse", "--git-path", "HEAD"], { cwd: checkoutPath })).stdout.trim();
  } catch (error) {
    return { kind: "error", message: `Cannot resolve checkout HEAD at '${checkoutPath}': ${errorMessage(error)}. ${remedy}` };
  }
  if (gitHeadPath === "") return { kind: "error", message: `Git returned no checkout HEAD path at '${checkoutPath}'. ${remedy}` };
  const path = isAbsolute(gitHeadPath) ? gitHeadPath : resolve(checkoutPath, gitHeadPath);
  return { kind: "ready", path: `${path}.lock` };
}

function parseReceipt(bytes: string): ErrandCloseHeadLockReceiptV1 | null {
  let value: unknown;
  try {
    value = JSON.parse(bytes) as unknown;
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null) return null;
  const candidate = value as Record<string, unknown>;
  return candidate.version === 1
    && candidate.kind === RECEIPT_KIND
    && typeof candidate.slug === "string"
    && typeof candidate.claimId === "string"
    && CLAIM_ID_PATTERN.test(candidate.claimId)
    && typeof candidate.checkoutPath === "string"
    && typeof candidate.generation === "string"
    && candidate.generation.trim() !== ""
    ? candidate as unknown as ErrandCloseHeadLockReceiptV1
    : null;
}

function errorCode(error: unknown): string | undefined {
  return (error as NodeJS.ErrnoException).code;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

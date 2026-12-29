/**
 * content-level three-way merge wrapper.
 *
 * wraps the file-path-based `gitMergeFile()` with a content-string API,
 * temp file lifecycle management, and fast-path optimizations for the
 * common cases where one side is unchanged.
 *
 * @module
 */

import type { MergeResult } from "../git/exec.js";

/** a file-path-based merge function matching gitMergeFile's signature */
export type FileMergeFn = (
  current: string,
  base: string,
  other: string,
) => Promise<MergeResult>;

/** merge outcome status */
export type MergeStatus = "clean" | "conflict" | "unchanged";

/** result of a content-level merge operation */
export interface ContentMergeResult {
  content: string;
  status: MergeStatus;
}

/**
 * three-way merge operating on content strings.
 *
 * fast paths avoid calling git when one or both sides are unchanged:
 * - `current === updated` (both changed identically, or neither changed): return `current`
 * - `base === current` (no adopter changes): return `updated`
 * - `base === updated` (no framework changes): return `current`
 *
 * for the general case, delegates to the injected merge function. the texts are compared with plain line endings, and a
 * merged file gets back the endings `current` had.
 *
 * @param merge - file-path-based merge function (e.g., bound `gitMergeFile`)
 * @param current - current file content (adopter's version)
 * @param base - common ancestor content (pristine from last install/update)
 * @param updated - new framework content
 * @returns merged content and status
 */
export async function mergeFileContents(
  merge: FileMergeFn,
  current: string,
  base: string,
  updated: string,
): Promise<ContentMergeResult> {
  // where Git converted the file's line endings after its base was stored, every line would differ
  const toLf = (text: string): string => text.replaceAll("\r\n", "\n");
  const [local, start, incoming] = [toLf(current), toLf(base), toLf(updated)];

  // fast path: both sides identical (same change, or neither changed)
  if (local === incoming) {
    return { content: current, status: "unchanged" };
  }

  // fast path: no adopter changes — take the new framework version
  if (start === local) {
    return { content: updated, status: "clean" };
  }

  // fast path: no framework changes — keep adopter's version
  if (start === incoming) {
    return { content: current, status: "unchanged" };
  }

  // general case: both sides changed differently — delegate to git merge-file
  const { content, hasConflicts } = await merge(local, start, incoming);
  return {
    content: current.includes("\r\n") ? content.replaceAll("\n", "\r\n") : content,
    status: hasConflicts ? "conflict" : "clean",
  };
}

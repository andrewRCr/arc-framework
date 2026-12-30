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
import { toLf } from "./recorded-text.js";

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
 * for the general case, delegates to the injected merge function. a file whose line endings Git converted is compared
 * with plain ones, and gets its own back once merged.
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
  // where Git converted the file's line endings after its base was stored, every line would differ. it converts all of
  // them, so an edited file that mixes endings is merged as it stands.
  const converted = current.includes("\r\n") && !/(?<!\r)\n/u.test(current);
  const [text, start, incoming] = [toLf(current), toLf(base), toLf(updated)];

  // fast path: both sides identical (same change, or neither changed)
  if (text === incoming) {
    return { content: current, status: "unchanged" };
  }

  // fast path: no adopter changes — take the new framework version
  if (start === text) {
    return { content: updated, status: "clean" };
  }

  // fast path: no framework changes — keep adopter's version
  if (start === incoming) {
    return { content: current, status: "unchanged" };
  }

  // general case: both sides changed differently — delegate to git merge-file
  const { content, hasConflicts } = await merge(converted ? text : current, start, incoming);
  return {
    content: converted ? content.replaceAll("\n", "\r\n") : content,
    status: hasConflicts ? "conflict" : "clean",
  };
}

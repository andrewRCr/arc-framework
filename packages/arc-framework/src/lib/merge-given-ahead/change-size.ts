/** how many lines a change holds, with no text file left out of the count by a Git setting */

import { resolveChangeStats, type ChangeStatsResult } from "../change-stats.js";
import type { RawGitExec } from "../git/exec.js";
import { readGitBlobEntries, type GitBlobEntry } from "../io-context.js";

/** a change's counts, or why they are not known: `uncounted-text` is a text file Git gave no line count for */
export type ChangeSize = ChangeStatsResult | { readonly kind: "unknown"; readonly reason: "uncounted-text" };

/** the content of the files named, as one side of a change holds them. a file that side lacks is left out. */
export type ReadSide = (paths: readonly string[]) => Promise<ReadonlyMap<string, Pick<GitBlobEntry, "bytes">>>;

/** one file's record: its two counts, then its path, or the two paths of a rename or a copy */
const FILE_RECORD = /(\S+)\t\S+\t(?:([^\0]+)|\0([^\0]+)\0([^\0]+))\0/gu;

/** how much of a file Git itself looks at to tell binary from text */
export const INSPECTED_BYTES = 8_000;

/**
 * count the lines changed between two commits, unless a text file is missing from the count
 *
 * @param exec - byte-preserving Git boundary, run at the repository root
 * @param checkoutRoot - repository root
 * @param from - exact ID of the commit the change starts from
 * @param to - exact ID of the commit the change ends at
 * @returns the counts, or why they are not known
 */
export async function readChangeSize(exec: RawGitExec, checkoutRoot: string, from: string, to: string): Promise<ChangeSize> {
  let counted: Uint8Array = new Uint8Array();
  // the count's own records name the files it left out, so no second read can disagree with it
  const size = await resolveChangeStats(async (args, options) => {
    const result = await exec(args, options);
    counted = result.stdout;
    return result;
  }, from, to);
  const at = (commit: string): ReadSide => paths => readGitBlobEntries(checkoutRoot, commit, paths, {}, exec);
  return requireWholeCount(size, counted, at(from), at(to));
}

/**
 * keep a count only where every file Git left out of it is binary
 *
 * attributes, a diff driver and a size threshold can each have Git read a text file as binary, which counts as no
 * lines. only the content decides here, wherever the setting came from. a file is binary when either side it has is.
 * @param size - the count
 * @param counted - the `git diff --numstat -z` output it was made from
 * @param before - reads the side the change starts from
 * @param after - reads the side the change ends at
 * @returns the count, or why it is not known
 */
export async function requireWholeCount(size: ChangeStatsResult, counted: Uint8Array, before: ReadSide, after: ReadSide): Promise<ChangeSize> {
  if (size.kind === "unknown") return size;
  try {
    const uncounted = [...new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(counted).matchAll(FILE_RECORD)]
      .filter(([, added]) => added === "-")
      .map(([, , path = "", from = path, to = path]) => ({ from, to }));
    const [old, now] = await Promise.all([before(uncounted.map(file => file.from)), after(uncounted.map(file => file.to))]);
    return uncounted.every(file => isBinary(old.get(file.from)) || isBinary(now.get(file.to)))
      ? size : { kind: "unknown", reason: "uncounted-text" };
  } catch {
    return { kind: "unknown", reason: "git-failure" };
  }
}

/** whether a side of a file is there and is binary by Git's own test of its content */
function isBinary(side: Pick<GitBlobEntry, "bytes"> | undefined): boolean {
  return side !== undefined && side.bytes.subarray(0, INSPECTED_BYTES).includes(0);
}

/** how many lines a change holds, with no text file left out of the count by a Git setting */

import { resolveChangeStats, type ChangeStatsResult } from "../change-stats.js";
import type { RawGitExec } from "../git/exec.js";
import { readGitBlobEntries, type GitBlobEntry } from "../io-context.js";

/** a change's counts, or why they are not known: `uncounted-text` is a text file Git gave no line count for */
export type ChangeSize = ChangeStatsResult | { readonly kind: "unknown"; readonly reason: "uncounted-text" };

/** one file's record: its two counts, then its path, or the two paths of a rename or a copy */
const FILE_RECORD = /(\S+)\t\S+\t(?:([^\0]+)|\0([^\0]+)\0([^\0]+))\0/gu;

/** how much of a file Git itself looks at to tell binary from text */
const INSPECTED_BYTES = 8_000;

/**
 * count the lines changed between two commits, unless a text file is missing from the count
 *
 * attributes, a diff driver and a size threshold can each have Git read a text file as binary, which counts as no
 * lines. only the content decides here, wherever the setting came from. a file is binary when either side it has is.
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
  if (size.kind === "unknown") return size;
  try {
    const uncounted = [...new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(counted).matchAll(FILE_RECORD)]
      .filter(([, added]) => added === "-")
      .map(([, , path = "", before = path, after = path]) => ({ before, after }));
    const [before, after] = await Promise.all([
      readGitBlobEntries(checkoutRoot, from, uncounted.map(file => file.before), {}, exec),
      readGitBlobEntries(checkoutRoot, to, uncounted.map(file => file.after), {}, exec),
    ]);
    return uncounted.every(file => isBinary(before.get(file.before)) || isBinary(after.get(file.after)))
      ? size : { kind: "unknown", reason: "uncounted-text" };
  } catch {
    return { kind: "unknown", reason: "git-failure" };
  }
}

/** whether a side of a file is there and is binary by Git's own test of its content */
function isBinary(side: GitBlobEntry | undefined): boolean {
  return side !== undefined && side.bytes.subarray(0, INSPECTED_BYTES).includes(0);
}

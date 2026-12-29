/**
 * which stored text is the one the committed manifest records.
 *
 * `pristine.json` is not committed, so Git can move the manifest without it: an update is undone, an older branch is
 * checked out, or someone else's update is pulled. a text only counts as a file's merge base while the manifest records
 * its hash. each update also keeps the text it replaces, so undoing that update still leaves the right one here.
 *
 * @module
 */

import { hashContent } from "./hash.js";

/** give text plain line endings, since Git may have converted the ones it was stored with */
export function toLf(text: string): string {
  return text.replaceAll("\r\n", "\n");
}

/** compare text with a recorded hash, allowing for line endings Git converted */
export function matchesRecordedHash(text: string, recordedHash: string): boolean {
  if (hashContent(text) === recordedHash) return true;
  const lfText = toLf(text);
  return hashContent(lfText) === recordedHash || hashContent(lfText.replaceAll("\n", "\r\n")) === recordedHash;
}

/**
 * pick the first text the manifest records
 *
 * @param recordedHash - the file's hash in the manifest. without one, nothing contradicts the first text present.
 */
export function findRecordedText(
  texts: readonly (string | undefined)[], recordedHash: string | undefined,
): string | undefined {
  return texts.find((text) =>
    text !== undefined && (recordedHash === undefined || matchesRecordedHash(text, recordedHash)));
}

/** name the `pristine.json` entry that holds the text a file's last change replaced */
export function previousTextKey(outputPath: string): string {
  return `previous:${outputPath}`;
}

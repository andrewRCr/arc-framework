/** where a search through a record's history may stop */
import type { HistoryEnd, HistoryEntry } from "./contract.js";
import { gitBlobId } from "./projection/blob-id.js";

/** whether this is the state a history read was asked to stop at */
export function isHistoryEnd(entry: Pick<HistoryEntry, "version" | "content">, end: HistoryEnd): boolean {
  if ("version" in end) return entry.version === end.version;
  return entry.content !== null && gitBlobId(entry.content, end.blob.length === 40 ? "sha1" : "sha256") === end.blob;
}

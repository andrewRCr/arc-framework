/** Digest compatibility for title-bound captures carried by older partial Errand markers. */
import { inboxEntrySourceDigest } from "../user-sync/inbox-writer.js";
import { editLines, entryFieldSpans, lineIndexAt, maskComments, rejoinEntryList, splitEntryList, textLines } from "./concurrency/entries.js";
import { ENTRY_CONFIGS } from "./kinds/entry-configs.js";
import { matchInboxEntryTitle } from "./kinds/entry-fields.js";
/** Qualify the original capture, allowing only the stamped ID to differ.
 * @param expectedDigest - Marker digest selects the unchanged form or the form before ID stamping.
 */
export function legacyInboxEntryDigest(content: string, title: string, expectedDigest?: string): string {
  const current = inboxEntrySourceDigest(content, title);
  if (expectedDigest === undefined || current === expectedDigest) return current;
  const split = splitEntryList(content, ENTRY_CONFIGS["personal/inbox"]);
  // stamping adds the identity line, and a blank line after it when it opens the descriptor list above text
  const unstamped = (withBlank: boolean): string => rejoinEntryList({ parts: split.parts.map((part) => {
    if (part.kind !== "entry" || matchInboxEntryTitle(maskComments(part.bytes).split("\n")[0] ?? "") !== title.trim()) return part;
    const lines = textLines(part.bytes);
    const id = entryFieldSpans(part.bytes).find((span) => span.field === "Id");
    const line = id === undefined ? undefined : lineIndexAt(lines, id.start);
    // only the line stamping adds may differ, so anything else written on it keeps the capture
    if (line === undefined || !/^- _Id:_ `[0-9a-f]{8}`$/u.test(lines[line]?.text ?? "")) return part;
    const removed = new Map<number, null>([[line, null]]);
    if (withBlank && line === 1 && (lines[2]?.text ?? "x").trim() === "") removed.set(2, null);
    return { ...part, bytes: editLines(part.bytes, removed) };
  }) });
  const plain = inboxEntrySourceDigest(unstamped(false), title);
  if (plain === expectedDigest) return plain;
  const opened = inboxEntrySourceDigest(unstamped(true), title);
  return opened === expectedDigest ? opened : plain;
}

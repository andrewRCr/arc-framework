/** Digest compatibility for title-bound captures carried by older partial Errand markers. */
import { inboxEntrySourceDigest } from "../user-sync/inbox-writer.js";
import { backtickedFieldValue, entryFieldSpans, maskOpaque, rejoinEntryList, splitEntryList } from "./concurrency/entries.js";
import { ENTRY_CONFIGS } from "./kinds/entry-configs.js";
import { matchInboxEntryTitle } from "./kinds/entry-fields.js";
/** Qualify the original capture, allowing only the stamped ID to differ.
 * @param expectedDigest - Marker digest selects the unchanged form or the form before ID stamping.
 */
export function legacyInboxEntryDigest(content: string, title: string, expectedDigest?: string): string {
  const current = inboxEntrySourceDigest(content, title);
  if (expectedDigest === undefined || current === expectedDigest) return current;
  const split = splitEntryList(content, ENTRY_CONFIGS["personal/inbox"]);
  const parts = split.parts.map(part => {
    if (part.kind !== "entry") return part;
    const visible = maskOpaque(part.bytes);
    if (matchInboxEntryTitle(visible.split("\n")[0] ?? "") !== title.trim()) return part;
    const id = entryFieldSpans(part.bytes).find((span) => span.field === "Id" && /^[0-9a-f]{8}$/u.test(backtickedFieldValue(span) ?? ""));
    // only the line stamping adds may differ, so anything else written on it keeps the capture
    const stamped = id !== undefined && /^- _Id:_ `[0-9a-f]{8}`(?:\r?\n)?$/u.test(part.bytes.slice(id.start, id.end));
    return stamped ? { ...part, bytes: part.bytes.slice(0, id.start) + part.bytes.slice(id.end) } : part;
  });
  return inboxEntrySourceDigest(rejoinEntryList({ parts }), title);
}

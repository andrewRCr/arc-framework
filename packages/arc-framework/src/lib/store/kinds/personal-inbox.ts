/** Personal inbox grammar and the interim title-keyed reader. */
import { basename } from "node:path";
import { resolveArcPath } from "../../layout/index.js";
import { SlugSchema } from "../../kernel/schema/slug.js";
import { maskComments } from "../concurrency/entries.js";
import { matchInboxEntryTitle } from "./entry-fields.js";
import type { EntryParse } from "../../user-sync/schema.js";

/** Canonical personal inbox label for parser and carried-origin diagnostics. */
export const PERSONAL_INBOX_LABEL = basename(resolveArcPath({ kind: "inbox", scope: { kind: "identity", identity: SlugSchema.parse("display") } }), ".md");

/** read personal captures with the existing title-keyed outcomes, finding entries outside comments as the store splits
 * the list. each entry keeps its own text, so a field reader masks it once, as the store does.
 * @param content - personal inbox document
 * @returns per-entry success or a diagnostic in section order
 */
export function parsePersonalInboxEntries(content: string): EntryParse[] {
  const label = PERSONAL_INBOX_LABEL;
  const lines = content.split("\n");
  const visible = maskComments(content).split("\n");
  const outcomes: EntryParse[] = [];
  for (const section of ["Errand", "Work Unit"] as const) {
    const start = visible.findIndex((line) => line.trimEnd() === `## ${section}`);
    if (start < 0) continue;
    const tail = visible.slice(start + 1);
    const boundary = tail.findIndex((line) => line.trimEnd().startsWith("## ") || line.trimEnd() === "---");
    const end = start + 1 + (boundary < 0 ? tail.length : boundary);
    let first: number | undefined;
    const flush = (to: number): void => {
      if (first === undefined) return;
      const raw = lines.slice(first, to).join("\n").replace(/^\n+/u, "").replace(/\n+$/u, "");
      const heading = visible[first] ?? "";
      const key = matchInboxEntryTitle(heading);
      outcomes.push(key === null ? { ok: false, reason: `${label} ${section} entry missing bold title: ${heading.trim()}` }
        : { ok: true, entry: { section, key, raw } });
    };
    for (let index = start + 1; index < end; index++) {
      if (!/^###\s/u.test(visible[index] ?? "")) continue;
      flush(index);
      first = index;
    }
    flush(end);
  }
  return outcomes;
}

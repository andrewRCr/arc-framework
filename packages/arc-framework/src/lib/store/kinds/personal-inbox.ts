/** Personal inbox grammar and the interim title-keyed reader. */
import { basename } from "node:path";
import { resolveArcPath } from "../../layout/index.js";
import { SlugSchema } from "../../kernel/schema/slug.js";
import { entryStructure, maskComments, splitEntryList } from "../concurrency/entries.js";
import { ENTRY_CONFIGS } from "./entry-configs.js";
import { matchInboxEntryTitle } from "./entry-fields.js";
import type { EntryParse } from "../../user-sync/schema.js";

/** Canonical personal inbox label for parser and carried-origin diagnostics. */
export const PERSONAL_INBOX_LABEL = basename(resolveArcPath({ kind: "inbox", scope: { kind: "identity", identity: SlugSchema.parse("display") } }), ".md");

/** read personal captures with the existing title-keyed outcomes, taking each entry as the store splits the list and
 * reading it as the store does, so an entry the store refuses is reported rather than read
 * @param content - personal inbox document
 * @returns per-entry success or a diagnostic in document order
 */
export function parsePersonalInboxEntries(content: string): EntryParse[] {
  const label = PERSONAL_INBOX_LABEL;
  return splitEntryList(content, ENTRY_CONFIGS["personal/inbox"]).parts.flatMap((part): EntryParse[] => {
    if (part.kind !== "entry") return [];
    const section = part.section as "Errand" | "Work Unit";
    const heading = maskComments(part.bytes).split("\n")[0] ?? "";
    const key = matchInboxEntryTitle(heading);
    if (key === null) return [{ ok: false, reason: `${label} ${section} entry missing bold title: ${heading.trim()}` }];
    const problem = entryStructure(part.bytes).problem;
    if (problem !== undefined) return [{ ok: false, reason: `${label} ${section} entry "${key}" is malformed: ${problem}` }];
    return [{ ok: true, entry: { section, key, raw: part.bytes } }];
  });
}

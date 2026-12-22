/**
 * inbox reminder-flag extractor — surfaces `## Errand` USER-INBOX entries that
 * the session-init nudge should keep in view, with their `_Created:_` aging date.
 *
 * two managed flags opt an entry in, both written as a backtick-delimited value
 * (`` - _Remind:_ `true` `` / `` - _Hold:_ `true` ``), absent when unset:
 *
 * - `_Remind:_` — a capture-time "don't let me forget" switch (nudge-until-drained)
 * - `_Hold:_` — a drain-time retain marker (the escape-hatch): the entry is
 *   deliberately kept rather than routed, so it is excluded from the housekeep
 *   offer (see `inbox-state`) but still surfaced here so a retained capture
 *   cannot rot
 *
 * both pair with a tool-stamped `` - _Created:_ `<YYYY-MM-DD>` `` aging anchor
 * (re-stamped to the retain date when an entry is held). the reminder is
 * personal-`USER-INBOX`-only and `## Errand`-only; `## Work Unit` is never nudged.
 *
 * pure core over the inbox text: it extracts the flagged entries; ageing them
 * against the threshold is the staleness sweep's job.
 *
 * @module
 */

import { parsePersonalInboxEntries } from "../store/kinds/personal-inbox.js";
import type { EntryParse } from "../user-sync/schema.js";
import { managedFieldValue, managedFlagIsTrue } from "./managed-field.js";

/** a flagged Errand capture surfaced for the reminder nudge */
export interface ReminderEntry {
  /** the entry's H3 title — its identifying key */
  key: string;
  /** the `_Created:_` capture date (`YYYY-MM-DD`), or `""` when absent */
  created: string;
}

export interface ExtractReminderEntriesOptions {
  /** the `USER-INBOX` file's full text */
  content: string;
}

export interface ReminderEntriesResult {
  /** the reminder-flagged Errand entries */
  entries: ReminderEntry[];
}

/** convert one inferred parse outcome to a surfaced reminder when eligible */
function reminderEntryOf(parse: EntryParse): ReminderEntry | null {
  if (!parse.ok || parse.entry.section !== "Errand") return null;
  const raw = parse.entry.raw;
  if (!managedFlagIsTrue(raw, "Remind") && !managedFlagIsTrue(raw, "Hold")) return null;
  return { key: parse.entry.key, created: managedFieldValue(raw, "Created") ?? "" };
}

/**
 * extract the reminder-surfaced Errand entries from inbox content — those
 * carrying `_Remind:_ \`true\`` (capture-time) or `_Hold:_ \`true\`` (drain-time
 * retain)
 *
 * @param options - the inbox file content
 * @returns the flagged entries, each with its key and (possibly empty) created date
 */
export function extractReminderEntries(options: ExtractReminderEntriesOptions): ReminderEntriesResult {
  const entries: ReminderEntry[] = [];
  for (const parse of parsePersonalInboxEntries(options.content)) {
    const entry = reminderEntryOf(parse);
    if (entry !== null) entries.push(entry);
  }
  return { entries };
}

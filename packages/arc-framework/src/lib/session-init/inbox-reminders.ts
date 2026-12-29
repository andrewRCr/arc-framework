/**
 * inbox reminder-flag extractor — surfaces `## Errand` USER-INBOX entries that
 * the session-init nudge should keep in view, with their `_Created:_` aging date.
 *
 * a store-backed inbox nudges for `Remind`. an inbox kept in a checkout
 * file also nudges for `Hold`. both use the entry's `Created` date to age
 * the reminder. only Errand entries are eligible.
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
  /** whether the inbox is stored away from the checkout */
  stateOffBranch?: boolean;
}

export interface ReminderEntriesResult {
  /** the reminder-flagged Errand entries */
  entries: ReminderEntry[];
}

/** convert one inferred parse outcome to a surfaced reminder when eligible */
function reminderEntryOf(parse: EntryParse, stateOffBranch: boolean): ReminderEntry | null {
  if (!parse.ok || parse.entry.section !== "Errand") return null;
  const raw = parse.entry.raw;
  const heldInCheckout = !stateOffBranch && managedFlagIsTrue(raw, "Hold");
  if (!managedFlagIsTrue(raw, "Remind") && !heldInCheckout) return null;
  return { key: parse.entry.key, created: managedFieldValue(raw, "Created") ?? "" };
}

/** extract flagged Errand reminders and their aging dates from the personal inbox */
export function extractReminderEntries(options: ExtractReminderEntriesOptions): ReminderEntriesResult {
  const entries: ReminderEntry[] = [];
  for (const parse of parsePersonalInboxEntries(options.content)) {
    const entry = reminderEntryOf(parse, options.stateOffBranch === true);
    if (entry !== null) entries.push(entry);
  }
  return { entries };
}

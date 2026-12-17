/**
 * work-unit target reads over `USER-INBOX` captures.
 *
 * a capture names the work unit it is addressed to in its descriptor list's `WU_Target` field, read as the store reads
 * it: `` - _WU_Target:_ `<slug>` `` or `` - `WU_Target: <slug>` ``, with an optional `(planned)` or `(provisional)`
 * hint after the slug. an undecided `TBD` names no work unit. an entry the store refuses is reported, since it may be
 * the capture that names the unit. outside any entry, a target line in any of the older spellings is reported too.
 *
 * @module
 */

import { managedFlagIsTrue } from "../session-init/managed-field.js";
import { maskCodeAndComments, splitEntryList } from "../store/concurrency/entries.js";
import { ENTRY_CONFIGS } from "../store/kinds/entry-configs.js";
import { parsePersonalInboxEntries } from "../store/kinds/personal-inbox.js";
import { targetNamedByLine, targetsNamedByEntry } from "../store/kinds/entry-fields.js";
import type { CrossWuEntry } from "./schema.js";

/** one capture whose target line names the requested work unit */
export interface InboxTargetEntry {
  readonly title: string;
  readonly section: Exclude<CrossWuEntry["section"], "Memories">;
  /** whether the capture carries `` _Hold:_ `true` `` */
  readonly held: boolean;
}

/** selected captures in file order, plus every entry block or target line that could not be read */
export interface InboxTargetListing {
  readonly entries: readonly InboxTargetEntry[];
  readonly diagnostics: readonly string[];
}

/**
 * lines outside every entry that name `target`: target items in any marker spacing, and target lines that are not list
 * items, each read as the item it would be. a comment or fenced example names nothing.
 */
function outsideTargetLines(content: string, target: string): { listed: string[]; unlisted: string[] } {
  const listed: string[] = [];
  const unlisted: string[] = [];
  for (const part of splitEntryList(content, ENTRY_CONFIGS["personal/inbox"]).parts) {
    if (part.kind !== "outside") continue;
    const lines = maskCodeAndComments(part.bytes).split("\n").map((text) => text.replace(/\r$/u, "").trimEnd());
    for (const [index, text] of lines.entries()) {
      // a label whose value sits alone on the next line names what the two lines name together
      const line = /(?:^|\s)[`_]?WU_Target:_?$/u.test(text) ? `${text} ${(lines[index + 1] ?? "").trim()}` : text;
      const item = line.replace(/^[-*+][ \t]+/u, "- ");
      if (item.startsWith("- ") && namedByLine(item) === target) listed.push(item);
      else if (/^[`_]?WU_Target:/u.test(line) && namedByLine(`- ${line}`) === target) unlisted.push(line);
    }
  }
  return { listed, unlisted };
}

// a bare label's value may be backticked, as the descriptor list writes it
function namedByLine(item: string): string | undefined {
  return targetNamedByLine(item) ?? targetNamedByLine(item.replace(/:[ \t]*`([^`]+)`$/u, ": $1"));
}

/**
 * select the `USER-INBOX` captures whose target line names one work unit.
 *
 * callers that must prove no capture names the target treat a non-empty
 * `diagnostics` as unproven: an entry the store refuses, or a target line
 * outside every entry, may be the capture that names it.
 *
 * @param content - complete `USER-INBOX` content
 * @param target - the work unit's slug
 * @returns matching captures in file order, plus refused-entry and stray-line diagnostics
 */
export function listInboxEntriesNamingTarget(content: string, target: string): InboxTargetListing {
  const entries: InboxTargetEntry[] = [];
  const diagnostics: string[] = [];
  for (const parse of parsePersonalInboxEntries(content)) {
    if (!parse.ok) {
      diagnostics.push(parse.reason);
      continue;
    }
    const { section, key, raw } = parse.entry;
    if (section === "Memories" || !targetsNamedByEntry(raw).includes(target)) continue;
    entries.push({ title: key, section, held: managedFlagIsTrue(raw, "Hold") });
  }
  const outside = outsideTargetLines(content, target);
  for (const line of outside.listed) diagnostics.push(`A line naming ${target} sits outside any readable inbox entry: ${line}`);
  for (const line of outside.unlisted) diagnostics.push(`A target line naming ${target} is not a list item, so no capture reads it: ${line}`);
  return { entries, diagnostics };
}

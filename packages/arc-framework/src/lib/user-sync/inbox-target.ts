/**
 * work-unit target reads over `USER-INBOX` captures.
 *
 * a capture names the work unit it is addressed to on a top-level `WU_Target`
 * bullet, written in any of four forms: `` - `WU_Target: <slug>` ``,
 * `` - _WU_Target:_ `<slug>` ``, `- _WU_Target:_ <slug>`, or a bare
 * `- WU_Target: <slug>`. a `(planned)` or `(provisional)` commitment hint may
 * follow the slug, and the second form's value may stand on the next line. a
 * mention inside prose or a nested bullet is not a target line, and an undecided
 * `TBD` names no work unit. an unindented target line that is not a list item
 * names nothing, so it is reported rather than read.
 *
 * @module
 */

import { managedFlagIsTrue } from "../session-init/managed-field.js";
import { maskComments } from "../store/concurrency/entries.js";
import { parsePersonalInboxEntries, stripHtmlComments } from "../store/kinds/personal-inbox.js";
import { readNamedTargets, targetNamedByLine } from "../store/kinds/entry-fields.js";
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

/** the top-level target lines in a block of inbox text that name `target`, each with a value that wraps joined to it */
function linesNamingTarget(text: string, target: string): string[] {
  return readNamedTargets(text).filter(({ name, line }) => name === target && line.startsWith("-")).map(({ line }) => line);
}

/**
 * target lines naming `target` that no readable entry accounts for: lines in an
 * unreadable entry, or outside the sections the entry parser reads
 */
function strayTargetLines(content: string, target: string, readLines: readonly string[]): string[] {
  const unread = new Map<string, number>();
  for (const line of readLines) unread.set(line, (unread.get(line) ?? 0) + 1);
  const stray: string[] = [];
  for (const line of linesNamingTarget(stripHtmlComments(content), target)) {
    const remaining = unread.get(line) ?? 0;
    if (remaining > 0) unread.set(line, remaining - 1);
    else stray.push(line);
  }
  return stray;
}

/**
 * unindented lines that would name `target` as a list item but are not one, so no capture reads them. a comment
 * left unclosed hides everything after it, as the store's entry parser reads it.
 */
function unlistedTargetLines(content: string, target: string): string[] {
  const visible = maskComments(content);
  const lines = visible.split("\n").map((line) => line.trimEnd())
    .filter((line) => /^[`_]?WU_Target:/u.test(line) && targetNamedByLine(`- ${line}`) === target);
  // only a value on the next line keeps a field out of the lines found one by one
  const wrapped = readNamedTargets(visible).filter(({ name, line }) => name === target && !line.startsWith("-") && !lines.includes(line));
  return [...lines, ...wrapped.map(({ line }) => line)];
}

/**
 * select the `USER-INBOX` captures whose target line names one work unit.
 *
 * callers that must prove no capture names the target treat a non-empty
 * `diagnostics` as unproven: an unreadable entry, or a target line the entry
 * parser never reached, may be the capture that names it.
 *
 * @param content - complete `USER-INBOX` content
 * @param target - the work unit's slug
 * @returns matching captures in file order, plus unreadable-entry and stray-line diagnostics
 */
export function listInboxEntriesNamingTarget(content: string, target: string): InboxTargetListing {
  const entries: InboxTargetEntry[] = [];
  const diagnostics: string[] = [];
  const readLines: string[] = [];
  for (const parse of parsePersonalInboxEntries(content)) {
    if (!parse.ok) {
      diagnostics.push(parse.reason);
      continue;
    }
    const { section, key, raw } = parse.entry;
    if (section === "Memories") continue;
    const named = linesNamingTarget(raw, target);
    if (named.length === 0) continue;
    readLines.push(...named);
    entries.push({ title: key, section, held: managedFlagIsTrue(raw, "Hold") });
  }
  for (const line of strayTargetLines(content, target, readLines)) {
    diagnostics.push(`A line naming ${target} sits outside any readable inbox entry: ${line}`);
  }
  for (const line of unlistedTargetLines(content, target)) {
    diagnostics.push(`A target line naming ${target} is not a list item, so no capture reads it: ${line}`);
  }
  return { entries, diagnostics };
}

/**
 * work-unit target reads over `USER-INBOX` captures.
 *
 * a capture names the work unit it is addressed to in a top-level `WU_Target`
 * field, read as the store reads it, in any of four forms: `` - `WU_Target: <slug>` ``,
 * `` - _WU_Target:_ `<slug>` ``, `- _WU_Target:_ <slug>`, or a bare
 * `- WU_Target: <slug>`. a `(planned)` or `(provisional)` commitment hint may
 * follow the slug. a mention inside prose, a nested bullet, a comment or a fenced
 * example is not a target, and an undecided `TBD` names no work unit. an unindented
 * target line that is not a list item names nothing, so it is reported rather than read.
 *
 * @module
 */

import { managedFlagIsTrue } from "../session-init/managed-field.js";
import { entryFieldSpans, maskComments, maskOpaque } from "../store/concurrency/entries.js";
import { parsePersonalInboxEntries } from "../store/kinds/personal-inbox.js";
import { targetNamedByField, targetsNamedByEntry } from "../store/kinds/entry-fields.js";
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

/** the target fields in an entry or a stretch of the list that name `target`, each spelled as one line, as the store reads them */
function fieldsNamingTarget(text: string, target: string, from?: ReadonlySet<number>): string[] {
  return entryFieldSpans(text).flatMap((span) => targetNamedByField(span) === target && (from?.has(span.start) ?? true)
    ? [[span.item, ...span.continuation].map((line) => line.trim()).join(" ")] : []);
}

/** the text between the list's structural lines, each read alone as an entry is, so a fence reaches no neighbour */
function listChunks(content: string): string[] {
  const lines = content.split("\n");
  const visible = maskComments(content).split("\n");
  const starts = visible.flatMap((line, index) => index === 0 || /^###\s|^## /u.test(line) || line.trimEnd() === "---" ? [index] : []);
  return starts.map((start, index) => lines.slice(start, starts[index + 1]).join("\n"));
}

/**
 * target fields naming `target` that no readable entry accounts for: fields in an
 * unreadable entry, or outside the sections the entry parser reads
 */
function strayTargetLines(content: string, target: string, readLines: readonly string[]): string[] {
  const unread = new Map<string, number>();
  for (const line of readLines) unread.set(line, (unread.get(line) ?? 0) + 1);
  const stray: string[] = [];
  for (const line of listChunks(content).flatMap((chunk) => fieldsNamingTarget(chunk, target))) {
    const remaining = unread.get(line) ?? 0;
    if (remaining > 0) unread.set(line, remaining - 1);
    else stray.push(line);
  }
  return stray;
}

/**
 * unindented lines that would name `target` as a list item but are not one, so no capture reads them, each read as the
 * item it would be. a comment left unclosed hides everything after it, and a fenced example names nothing, as the
 * store's entry parser reads them.
 */
function unlistedTargetLines(content: string, target: string): string[] {
  return listChunks(content).flatMap((chunk) => {
    const visible = maskOpaque(chunk).split("\n");
    const starts = new Set<number>();
    let offset = 0;
    const listed = chunk.split("\n").map((line, index) => {
      const unlisted = /^[`_]?WU_Target:/u.test(visible[index] ?? "");
      if (unlisted) starts.add(offset);
      offset += line.length + (unlisted ? 3 : 1);
      return unlisted ? `- ${line}` : line;
    });
    return fieldsNamingTarget(listed.join("\n"), target, starts).map((line) => line.slice(2));
  });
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
    readLines.push(...fieldsNamingTarget(raw, target));
    if (!targetsNamedByEntry(raw).includes(target)) continue;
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

/** the labels, opening sentence and decision that a command writes on an entry, read, judged and applied one way for all */
import { z } from "zod";
import { maskComments } from "../store/concurrency/entries.js";
import { ENTRY_CONFIGS } from "../store/kinds/entry-configs.js";
import { ENTRY_FIELDS, changeEntryFields, invalidEntryFieldValue, joinEntryText, readEntryField, splitEntryText, validEntryFieldValue, writeEntryFields, writeRoutedFrom } from "../store/kinds/entry-fields.js";
import { openCommentAt } from "./entry-text.js";
import type { ResolvedEntryList } from "./lists.js";
import { isSentenceLine } from "./opening.js";
import { entryDate } from "./pending.js";
import { failure } from "./refusals.js";
import type { InboxOutcome } from "./types.js";

/** what a command was asked to write on an entry beside its own work. `opening` is one sentence put before the entry's
 * text, and `decided` records today as the day a person last answered about the entry, which nothing else records. */
export const EntryOptionsSchema = z.strictObject({ kind: z.string(), area: z.string(), waitsOn: z.string(), shapes: z.string(), opening: z.string(), decided: z.boolean() }).partial();
/** the options given, each left out when it was not */
export type EntryOptions = z.infer<typeof EntryOptionsSchema>;

const LABELS = [
  { key: "kind", field: "Kind", flag: "--kind" },
  { key: "area", field: "Area", flag: "--area" },
  { key: "waitsOn", field: "Waits on", flag: "--waits-on" },
  { key: "shapes", field: "Shapes", flag: "--shapes" },
] as const;
const TEXTS = [...LABELS.map(({ key, flag }) => ({ key, flag })), { key: "opening", flag: "--opening" }] as const;

/** take the entry options from a command's own options
 * @param given - parsed options, which may hold others
 * @returns only the entry options that were given
 */
export function pickEntryOptions({ kind, area, waitsOn, shapes, opening, decided }: EntryOptions): EntryOptions {
  return Object.fromEntries(Object.entries({ kind, area, waitsOn, shapes, opening, decided }).filter(([, value]) => value !== undefined));
}

/** read the options' values, before any list is
 * @param given - the options as the caller gave them
 * @returns the options with the space around each value dropped; `invalid-text` for a value that opens a comment and
 * never closes it, or `invalid-input` for one its field does not take
 */
export function readEntryOptions(given: EntryOptions): InboxOutcome<EntryOptions> {
  const options = { ...given };
  for (const { key, flag } of TEXTS) {
    const value = given[key]?.trim();
    if (value === undefined) continue;
    if (openCommentAt(value) !== null) return failure("invalid-text", `The text of ${flag} opens a comment and never closes it, which would hide what follows it.`,
      "Close the comment with `-->`, or leave it out, then retry.");
    options[key] = value;
  }
  for (const { key, field, flag } of LABELS) {
    const value = options[key];
    if (value !== undefined && !validEntryFieldValue(field, value)) return failure("invalid-input", invalidEntryFieldValue(field, value), `Correct ${flag}, then retry.`);
  }
  const { opening } = options;
  if (opening !== undefined && (/[\r\n]/u.test(opening) || !isSentenceLine(opening))) {
    return failure("invalid-input", "The opening is not one line of plain text.", "Give --opening one sentence, without a heading, list, quote, field or code block, then retry.");
  }
  return { status: "ok", result: options };
}

/** decide whether a list keeps every label asked for. an opening is text, and every inbox and description keeps the date
 * of a decision, so those two go anywhere.
 * @param options - the options, as read
 * @param list - the list the entry is to be in
 * @returns admission, or a refusal that names the labels the list keeps
 */
export function keepsEntryOptions(options: EntryOptions, list: ResolvedEntryList): InboxOutcome<true> {
  const kept: readonly string[] = ENTRY_CONFIGS[list.kind].managedFields;
  const dropped = LABELS.filter(({ key, field }) => options[key] !== undefined && !kept.includes(field));
  if (dropped.length === 0) return { status: "ok", result: true };
  return failure("invalid-input", `${list.selector} does not keep ${dropped.map(({ field }) => field).join(" or ")}.`,
    `Leave out ${dropped.map(({ flag }) => flag).join(" and ")}. ${list.selector} keeps ${LABELS.filter(({ field }) => kept.includes(field)).map(({ field, flag }) => `${field} (${flag})`).join(", ")}.`);
}

/** refuse the options that only a list with sections takes, on a request for a direction document
 * @param list - the document's name
 * @param given - the options as the caller gave them, with the section that a route names
 * @returns the refusal, or null when none was given
 */
export function refuseEntryOptions(list: string, given: EntryOptions & { section?: string }): ReturnType<typeof failure> | null {
  const flags = [...TEXTS, { key: "decided", flag: "--decided" }, { key: "section", flag: "--section" }] as const;
  const named = flags.filter(({ key }) => given[key] !== undefined).map(({ flag }) => flag).join(" and ");
  return named === "" ? null : failure("invalid-input", `${list} does not take ${named}.`, `Leave out ${named}, then retry. An item of the document has the fields Work, Why here, By and Done when.`);
}

/** write the options on an entry, over any value it has
 * @param raw - the entry, with its identity
 * @param options - the options, as read
 * @param today - the local calendar date
 * @returns the entry with every other line as it was written
 */
export function applyEntryOptions(raw: string, options: EntryOptions, today: string): string {
  const fields: Record<string, string | undefined> = Object.fromEntries(LABELS.flatMap(({ key, field }) => options[key] === undefined ? [] : [[field, options[key]]]));
  if (options.decided === true) fields.Reviewed = today;
  return changeEntryFields(options.opening === undefined ? raw : withOpening(raw, options.opening), fields);
}

function withOpening(raw: string, opening: string): string {
  const { head, text } = splitEntryText(raw), newline = raw.includes("\r\n") ? "\r\n" : "\n";
  return joinEntryText(head, text === "" ? opening : `${opening}${newline}${newline}${text}`);
}

/** whether an entry already says everything the options ask for
 * @param raw - the entry as its list holds it
 * @param options - the options, as read
 * @param since - the first day whose recorded decision answers `decided`
 */
export function hasEntryOptions(raw: string, options: EntryOptions, since: string): boolean {
  const visible = maskComments(raw);
  if (LABELS.some(({ key, field }) => options[key] !== undefined && readEntryField(visible, field)?.trim() !== maskComments(options[key]).trim())) return false;
  if (options.opening !== undefined && firstSentence(visible) !== maskComments(options.opening).trim()) return false;
  // the field takes any one line, and one that is no date records no day
  return options.decided !== true || (entryDate({ Reviewed: readEntryField(visible, "Reviewed") ?? "" }) ?? "") >= since;
}

/** the first line of an entry's text, under its heading and fields */
function firstSentence(visible: string): string | undefined {
  const text = writeEntryFields(writeRoutedFrom(visible), Object.fromEntries(ENTRY_FIELDS.map(field => [field, undefined])));
  return text.split("\n").slice(1).map(line => line.trim()).find(line => line !== "");
}

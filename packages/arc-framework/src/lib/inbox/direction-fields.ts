/** the fields that a command sets on an item of a direction document or clears from it, read and judged one way */
import { z } from "zod";
import { itemFields, maskComments } from "../store/concurrency/entries.js";
import { ENTRY_CONFIGS } from "../store/kinds/entry-configs.js";
import { changeEntryFields, invalidEntryFieldValue, readEntryField, validEntryFieldValue, type EntryField } from "../store/kinds/entry-fields.js";
import { parseEntryList, type ParsedListEntry } from "../store/kinds/entry-list.js";
import { DIRECTION_NAMES, PROJECT_DIRECTION } from "./direction-name.js";
import type { ItemToPlace } from "./direction-place.js";
import { withEntryText } from "./entry-body.js";
import { openCommentAt } from "./entry-text.js";
import type { EntryName, EntryVerdict, LeftVerdict } from "./left-entry.js";
import type { ResolvedDirection } from "./lists.js";
import { failure } from "./refusals.js";
import type { InboxOutcome, InboxRow } from "./types.js";

/** the options that set a field of an item, each with the field's own value */
export const DirectionFieldsSchema = z.strictObject({ work: z.string(), why: z.string(), by: z.string(), doneWhen: z.string() }).partial();
/** the options given, each left out when it was not */
export type DirectionFields = z.infer<typeof DirectionFieldsSchema>;
/** what a request changes in an item's own text */
export interface ItemChanges { readonly fields: Readonly<Record<string, string | undefined>>; readonly text?: string }

const FIELDS = [
  { key: "work", field: "Work", flag: "--work" },
  { key: "why", field: "Why here", flag: "--why" },
  { key: "by", field: "By", flag: "--by" },
  { key: "doneWhen", field: "Done when", flag: "--done-when" },
] as const satisfies readonly { key: keyof DirectionFields; field: EntryField; flag: string }[];

/** take the options that set a field from a command's own
 * @param given - parsed options, which may hold others
 */
export function pickDirectionFields({ work, why, by, doneWhen }: DirectionFields): DirectionFields {
  return Object.fromEntries(Object.entries({ work, why, by, doneWhen }).filter(([, value]) => value !== undefined));
}

/** refuse the options that only an item of a direction document takes, on a request for another list
 * @param list - the list as the request names it
 * @param given - the options as the caller gave them
 * @returns the refusal, or null when none was given
 */
export function refuseDirectionFields(list: string, given: DirectionFields): LeftVerdict | null {
  const named = FIELDS.filter(({ key }) => given[key] !== undefined).map(({ flag }) => flag).join(" and ");
  return named === "" ? null : failure("invalid-input", `${list} does not take ${named}.`, `Leave out ${named}, then retry. Only an item of ${PROJECT_DIRECTION} or ${DIRECTION_NAMES.personal} has the fields Work, Why here, By and Done when.`);
}

/** read what a request sets and clears, before the document is
 * @param item - the item as the request names it
 * @param given - the options that set a field, and the labels of the fields to clear
 * @returns each field's new value, undefined for one to drop; `invalid-text` for a value that opens a comment and never
 *   closes it, or `invalid-input` for one that its field does not take and for a label that no item has
 */
export function readFieldChanges({ list, id }: EntryName, given: DirectionFields & { readonly clear?: readonly string[] }): InboxOutcome<ItemChanges["fields"]> {
  const labels: readonly string[] = FIELDS.map(({ field }) => field), clear = given.clear ?? [], unknown = clear.filter(label => !labels.includes(label));
  if (unknown.length > 0) return failure("invalid-input", `An edit cannot clear ${unknown.join(" or ")} on an item of ${list}.`, `Clear only ${labels.join(", ")}, then retry.`);
  const fields: Record<string, string | undefined> = Object.fromEntries(clear.map(label => [label, undefined]));
  for (const { key, field, flag } of FIELDS) {
    const value = given[key]?.trim();
    if (value === undefined) continue;
    if (clear.includes(field)) return failure("invalid-input", `The edit both sets and clears ${field}.`, "Give the field a value or clear it, then retry.");
    if (openCommentAt(value) !== null) return failure("invalid-text", `The text of ${flag} opens a comment and never closes it, which would hide what follows it.`,
      "Close the comment with `-->`, or leave it out, then retry.");
    if (!validEntryFieldValue(field, value)) return failure("invalid-input", `${list}:${id} cannot take this ${field}. ${invalidEntryFieldValue(field, value)}`,
      `Correct ${flag}${field === "By" ? ", which takes the date alone and is written with its backticks" : ""}, then retry.`);
    fields[field] = value;
  }
  return { status: "ok", result: fields };
}

/** read an item by itself, apart from the document around it
 * @param raw - its bytes
 * @param list - the document, for its grammar
 * @returns the item, or undefined when the bytes hold anything else than one whole item
 */
export function readItemAlone(raw: string, { kind }: Pick<ResolvedDirection, "kind">): ParsedListEntry | undefined {
  const parsed = parseEntryList(`${raw}\n`, kind), items = parsed.success ? parsed.data.entries : [];
  return items.length === 1 && items[0]?.bytes === raw ? items[0] : undefined;
}

/** change an item's own text, and read it back: every field asked for as it was asked, and every other as it was
 * @param row - the item as listed
 * @param changes - what the request asks for
 * @param list - its document
 * @returns the item's new bytes with its sort, or why they are not written
 */
export function changeItem(row: InboxRow, { fields, text }: ItemChanges, list: ResolvedDirection): EntryVerdict<Pick<ItemToPlace, "role"> & { raw: string }> {
  const role = readItemAlone(row.raw, list)?.item?.role ?? "entry", named = `${list.selector}:${row.id}`, config = ENTRY_CONFIGS[list.kind];
  // the other sort's fields are kept where somebody wrote them, and do nothing
  const used: readonly string[] = role === "outcome" ? config.outcomeFields : config.entryFields;
  const unused = Object.keys(fields).filter(field => fields[field] !== undefined && !used.includes(field));
  if (unused.length > 0) return failure("invalid-input", `${named} is an ${role}, which has no use for ${unused.join(" and ")}.`,
    `Leave out ${FIELDS.filter(({ field }) => unused.includes(field)).map(({ flag }) => flag).join(" and ")}, or name an ${role === "entry" ? "outcome" : "entry"}, then retry.`);
  const admitted = itemFields(config), fielded = changeEntryFields(row.raw, fields, admitted);
  const texted = text === undefined ? { status: "ok" as const, result: fielded } : withEntryText({ id: row.id, raw: fielded }, text, list.kind);
  if (texted.status === "refused") return texted;
  const raw = texted.result, was = maskComments(row.raw), is = maskComments(raw);
  const asked = new Map(Object.entries(fields).map(([field, value]) => [field, value === undefined ? undefined : maskComments(value).trim()]));
  const unfit = admitted.filter(field => readEntryField(is, field) !== (asked.has(field) ? asked.get(field) : readEntryField(was, field)));
  if (raw === row.raw || (unfit.length === 0 && readItemAlone(raw, list) !== undefined)) return { status: "ok", result: { role, raw } };
  return failure("invalid-text", `${named} would not read back as one ${role} with all that was asked for${unfit.length === 0 ? "" : `: ${unfit.join(" and ")} would read otherwise`}.`,
    "Change the text or the value that reads as something else, then retry.");
}

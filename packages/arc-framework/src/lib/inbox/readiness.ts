/** whether an entry can start, by its kind and what it waits for: one answer wherever an entry is shown, offered or reviewed */
import { z } from "zod";
import { SlugSchema } from "../kernel/index.js";
import { hasEmptyWait } from "../store/kinds/entry-fields.js";
import { describeMalformedEntry, MALFORMED_ENTRY_REMEDY, type MalformedListEntry } from "../store/kinds/entry-list.js";
import { describeHome, type EntryReadings } from "./entry-readings.js";
import { errandHome } from "./errand-home.js";
import { rowsInList } from "./listing.js";
import type { ResolvedEntryList } from "./lists.js";
import type { InboxRefusal, InboxRow } from "./types.js";

/** what a value on a wait was found to name: open work by its present name, or the inbox an entry is in */
export const WaitTargetSchema = z.strictObject({ type: z.enum(["work-unit", "cohort", "errand", "partial-errand", "inbox"]), name: z.string() });
/** one such thing */
export type WaitTarget = z.infer<typeof WaitTargetSchema>;

/** one value in backticks on a wait. `found` holds what it names, so it is empty for a date, for a value that matches
 * nothing, and for one that cannot be checked. `reason` says why it has its state, and reads on from the value itself. an
 * empty value stands for a wait line with nothing on it, whose reason stands alone. */
export const WaitValueSchema = z.strictObject({ value: z.string(), kind: z.enum(["date", "entry", "name", "unchecked"]),
  state: z.enum(["open", "over", "unknown"]), found: z.array(WaitTargetSchema), reason: z.string() });
/** one such value */
export type WaitValue = z.infer<typeof WaitValueSchema>;

/** a wait: its line as it was written, words included, and each value in backticks on it */
export const EntryWaitSchema = z.strictObject({ line: z.string(), values: z.array(WaitValueSchema) });
/** one entry's wait */
export type EntryWait = z.infer<typeof EntryWaitSchema>;

/** whether an entry can start: it can, something it waits for is open, someone has to decide first, or its wait has to be checked */
export const EntryStatusSchema = z.enum(["ready", "waiting", "needs-decision", "needs-look"]);
/** one such status */
export type EntryStatus = z.infer<typeof EntryStatusSchema>;

/** an entry's one status, with its wait if it has one. a ready entry that has a wait is one whose wait looks over. */
export interface EntryReadiness { readonly status: EntryStatus; readonly wait: EntryWait | null }

/** decide whether an entry can start. that it is in flight, in conflict or back from a move is no part of this.
 * @param entry - the entry as its list shows it. an empty wait line may stand for a wait that nobody wrote down, so with
 *   one, whatever else the entry waits for, someone has to look.
 * @param readings - the caller's readings, shared by every entry it asks about
 */
export async function readReadiness({ fields, raw }: Pick<InboxRow, "fields" | "raw">, readings: EntryReadings): Promise<EntryReadiness> {
  const empty = hasEmptyWait(raw), line = fields["Waits on"] ?? (empty ? "" : undefined), read = line === undefined ? null : await readWait(line, readings);
  const wait = read === null || !empty ? read : { ...read, values: [...read.values, EMPTY_WAIT_VALUE] };
  if (fields.Kind === "Decide") return { status: "needs-decision", wait };
  if (wait === null) return { status: "ready", wait };
  if (empty) return { status: "needs-look", wait };
  if (wait.values.some(({ state }) => state === "open")) return { status: "waiting", wait };
  const over = wait.values.length > 0 && wait.values.every(({ state }) => state === "over");
  return { status: over ? "ready" : "needs-look", wait };
}

const EMPTY_WAIT_VALUE: WaitValue = { value: "", kind: "unchecked", state: "unknown", found: [], reason: "the `Waits on` line is empty" };

/** a code span: as many backticks at its end as at its start */
const CODE_SPAN = /(?<!`)(`+)(?!`)(.*?[^`])\1(?!`)/gu;

/** check every value in backticks on a wait
 * @param line - the field's value, on one line
 * @param readings - the caller's readings; open work is read only for a name or an ID
 */
export async function readWait(line: string, readings: EntryReadings): Promise<EntryWait> {
  const values = [...line.matchAll(CODE_SPAN)].map(match => (match[2] ?? "").trim()).filter(value => value !== "");
  return { line, values: await Promise.all(values.map(value => checkValue(value, readings))) };
}

/** say why each value has its state, in one clause without a final period
 * @param values - values of one wait
 */
export function describeWaitValues(values: readonly WaitValue[]): string {
  return values.map(({ value, reason }) => value === "" ? reason : `\`${value}\` ${reason}`).join("; ");
}

async function checkValue(value: string, readings: EntryReadings): Promise<WaitValue> {
  // a date and an ID are both spelled as names could be, so a name comes last
  if (/^\d{4}-\d{2}-\d{2}$/u.test(value)) return checkDate(value, readings.today);
  if (/^[0-9a-f]{8}$/u.test(value)) return checkEntry(value, readings);
  return SlugSchema.safeParse(value).success ? checkName(value, readings)
    : { value, kind: "unchecked", state: "unknown", found: [], reason: "is not a date, an entry's ID or a name, so it cannot be checked" };
}

function checkDate(value: string, today: string): WaitValue {
  const day = new Date(`${value}T00:00:00Z`);
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== value) {
    return { value, kind: "unchecked", state: "unknown", found: [], reason: "is not a day on the calendar, so it cannot be checked" };
  }
  return today > value ? { value, kind: "date", state: "over", found: [], reason: "is past" } : { value, kind: "date", state: "open", found: [], reason: "is not over yet" };
}

const TYPE_NAMES: Readonly<Record<WaitTarget["type"], string>> = { "work-unit": "design unit", cohort: "cohort", errand: "Errand", "partial-errand": "partial Errand", inbox: "inbox" };

async function checkName(value: string, { openWork }: EntryReadings): Promise<WaitValue> {
  const read = await openWork(), named = { value, kind: "name" as const };
  if (read.status === "refused") return { ...named, state: "unknown", found: [], reason: unreadReason([sayRefusal(read.refusal)]) };
  const { items, unread } = read.result;
  const found = items.filter(item => item.name === value || ("formerNames" in item && item.formerNames.some(name => name === value)))
    .map(({ type, name }): WaitTarget => ({ type, name }));
  const [only] = found;
  if (found.length > 1) return { ...named, state: "unknown", found, reason: `fits ${found.length} open items: ${found.map(describeTarget).join(", ")}` };
  if (only !== undefined) return { ...named, state: "open", found, reason: only.name === value ? `is an open ${TYPE_NAMES[only.type]}` : `is a former name of open ${describeTarget(only)}` };
  if (unread.length > 0) return { ...named, state: "unknown", found, reason: unreadReason(unread.map(item => item.family === "partial-errand" ? item.reason : sayRefusal(item.refusal))) };
  return { ...named, state: "over", found, reason: "matches nothing open" };
}

function describeTarget({ type, name }: WaitTarget): string { return `${TYPE_NAMES[type]} ${name}`; }

function unreadReason(conditions: readonly string[]): string {
  return `matches nothing open that could be read, and some open work could not be read: ${conditions.join(" ").replace(/\.$/u, "")}`;
}

function sayRefusal({ condition, remedy }: Pick<InboxRefusal, "condition" | "remedy">): string { return `${condition} ${remedy.text}`; }

async function checkEntry(value: string, readings: EntryReadings): Promise<WaitValue> {
  const entry = { value, kind: "entry" as const }, unread: string[] = [];
  for (const inbox of ["project", "personal"] as const) {
    const ids = await readings.entryIds(inbox);
    if (ids.status === "refused") unread.push(sayRefusal(ids.refusal));
    else if (ids.result.has(value)) return { ...entry, state: "open", found: [{ type: "inbox", name: inbox }], reason: inbox === "project" ? "is in the project inbox" : "is in your personal inbox" };
  }
  const errand = await findHoldingErrand(value, readings, unread);
  if (errand !== null) return { ...entry, state: "open", found: [{ type: "errand", name: errand }], reason: `is in open Errand ${errand}` };
  return { ...entry, state: "unknown", found: [], reason: `is not found in either inbox or an open Errand${unread.length === 0 ? "" : `, and not all of them could be read: ${unread.join(" ").replace(/\.$/u, "")}`}` };
}

/** find the open Errand whose description holds an entry, among those that its receipts name
 * @param unread - receives the reason for each part that could not be read
 */
async function findHoldingErrand(id: string, readings: EntryReadings, unread: string[]): Promise<string | null> {
  const read = await readings.receipts();
  if (read.status === "refused") { unread.push(sayRefusal(read.refusal)); return null; }
  const places = new Set(read.result.filter(({ entryId }) => entryId === id).map(({ destination }) => destination.list));
  for (const place of [...places].filter(list => list !== "personal" && list !== "project")) {
    // an entry on a design unit's list is unknown whatever that list holds, so it is not read
    const described = await describeHome({ list: place }, readings);
    if (described.status === "ok" && described.result.item?.type === "work-unit") continue;
    const list = await readings.home(place);
    if (list.status === "refused") { unread.push(sayRefusal(list.refusal)); continue; }
    const errand = list.result === null ? null : errandHome(list.result).held;
    if (list.result === null || errand === null) continue;
    // the entry may have left the Errand since, which only its description shows
    if (holdsEntry(list.result, id, unread)) return errand.slug;
  }
  return null;
}

/** whether a list holds an entry, a malformed one with that ID included
 * @param unread - receives the reason for the list, or for each entry in it whose ID cannot be read and so may be this one
 */
function holdsEntry(list: ResolvedEntryList, id: string, unread: string[]): boolean {
  const malformed: MalformedListEntry[] = [], rows = rowsInList(list, malformed);
  if (rows.status === "refused") { unread.push(sayRefusal(rows.refusal)); return false; }
  if ([...rows.result, ...malformed].some(entry => entry.id === id)) return true;
  unread.push(...malformed.filter(entry => entry.id === undefined).map(entry => `${describeMalformedEntry(entry)}: ${entry.reason} ${MALFORMED_ENTRY_REMEDY}`));
  return false;
}

/** date-based figures shared by inbound listings and session back-pressure */
import { localCalendarDate } from "../local-calendar-date.js";
import { readEntryField } from "../store/kinds/entry-fields.js";

/** read the day an entry's age counts from
 * @param fields - the entry's decoded fields
 * @returns the day of the last answer about it, otherwise of its capture, or undefined when neither is a calendar date
 */
export function entryDate(fields: Readonly<Record<string, string>>): string | undefined {
  return [fields.Reviewed, fields.Created].find(value => value !== undefined && isCalendarDate(value));
}

// a day past its month's end parses, as a day of the next month
function isCalendarDate(value: string): boolean {
  const time = /^\d{4}-\d{2}-\d{2}$/u.test(value) ? Date.parse(value) : Number.NaN;
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(value);
}

/** summarize the entries waiting in one inbound list
 * @param entries - parsed list rows
 * @param now - the caller's clock
 * @returns count and the oldest day an entry's age counts from, without guessing missing dates
 */
export function inboundPendingFigures(entries: readonly { fields: Readonly<Record<string, string>> }[], now: Date): { count: number; oldestDate: string | null; oldestAgeDays: number | null } {
  const dates = entries.map((entry) => entryDate(entry.fields)).filter((value) => value !== undefined);
  const oldestDate = dates.sort()[0] ?? null;
  return { count: entries.length, oldestDate, oldestAgeDays: oldestDate === null ? null : Math.max(0, Math.floor((Date.parse(localCalendarDate(now)) - Date.parse(oldestDate)) / 86_400_000)) };
}

/** a set-aside entry as a pending row, carrying each of its two dates where that line still reads
 * @param entry - the refused entry's bytes
 * @returns a row for the pending figures; a date that does not read is left out
 */
export function setAsidePending(entry: { bytes: string }): { fields: Readonly<Record<string, string>> } {
  const created = readEntryField(entry.bytes, "Created"), reviewed = readEntryField(entry.bytes, "Reviewed");
  return { fields: { ...(created === undefined ? {} : { Created: created }), ...(reviewed === undefined ? {} : { Reviewed: reviewed }) } };
}

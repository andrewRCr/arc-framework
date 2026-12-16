/** Date-based figures shared by inbound listings and session back-pressure. */
import { localCalendarDate } from "../local-calendar-date.js";
import { readEntryField } from "../store/kinds/entry-fields.js";

/** Summarize the entries waiting in one inbound list.
 * @param entries - Parsed list rows.
 * @param now - The caller's clock.
 * @returns Count and oldest usable creation date, without guessing missing dates.
 */
export function inboundPendingFigures(entries: readonly { fields: Readonly<Record<string, string>> }[], now: Date): { count: number; oldestDate: string | null; oldestAgeDays: number | null } {
  const dates = entries.map((entry) => entry.fields.Created).filter((value): value is string => value !== undefined && /^\d{4}-\d{2}-\d{2}$/u.test(value) && Number.isFinite(Date.parse(value)));
  const oldestDate = dates.sort()[0] ?? null;
  return { count: entries.length, oldestDate, oldestAgeDays: oldestDate === null ? null : Math.max(0, Math.floor((Date.parse(localCalendarDate(now)) - Date.parse(oldestDate)) / 86_400_000)) };
}

/** a set-aside entry as a pending row, carrying its creation date where that line still reads
 * @param entry - the refused entry's bytes
 * @returns a row for the pending figures; a date that does not read is left out
 */
export function setAsidePending(entry: { bytes: string }): { fields: Readonly<Record<string, string>> } {
  const created = readEntryField(entry.bytes, "Created");
  return { fields: created === undefined ? {} : { Created: created } };
}

/** the calendar date that date stamps and their ages read: the machine's own day, not the UTC one */

/** the date of an instant on the local calendar, as `YYYY-MM-DD` */
export function localCalendarDate(instant: Date): string {
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${String(instant.getFullYear())}-${pad(instant.getMonth() + 1)}-${pad(instant.getDate())}`;
}

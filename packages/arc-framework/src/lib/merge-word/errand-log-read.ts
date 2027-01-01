/** an Errand's log as this build reads it: what it can't read, what it doesn't know, and every entry it can read beside them */
import { parseAutonomyLog, type ParsedAutonomyLog } from "../store/kinds/autonomy-log/index.js";
import { readEntryList, writeEntryList, type MalformedListEntry } from "../store/kinds/entry-list.js";

/** a log's entries, with each one this build can't read or doesn't know named apart, or why none of it can be read */
export type ErrandLogReading =
  | { readonly status: "unreadable"; readonly reason: string }
  | ParsedAutonomyLog & { readonly status: "read"; readonly malformed: readonly MalformedListEntry[] };

/**
 * read an Errand's log without losing what is wrong with it. it never says whether the log may be relied on, since each
 * caller needs something else of it.
 * @param log - the record's text, or null where the Errand has no log
 */
export function readErrandLog(log: string | null): ErrandLogReading {
  const list = readEntryList(log ?? "", "work-item/autonomy-log");
  if (!list.success) return { status: "unreadable", reason: list.error };
  const { malformed, parts } = list.data;
  // no writer leaves one here, and it could hold an ending that no reading of the entries would miss
  if (parts.some(part => part.kind === "outside" && part.bytes.includes("<!--"))) return { status: "unreadable",
    reason: "The log holds a comment outside its entries, which can hide an entry from every reader." };
  // the parser would call a malformed entry unknown, and a reader could no longer tell damage from a newer build
  const wellFormed = parts.filter(part => part.kind !== "entry" || !malformed.some(({ bytes }) => bytes === part.bytes));
  return { status: "read", malformed, ...parseAutonomyLog(writeEntryList({ ...list.data, parts: wellFormed })) };
}

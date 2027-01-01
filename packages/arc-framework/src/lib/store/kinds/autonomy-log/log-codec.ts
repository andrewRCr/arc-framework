/** the text of an autonomy log: its entries as this build reads them, and one more added without touching the rest */
import { splitEntryList, type ListEntry } from "../../concurrency/entries.js";
import { entrySection } from "../../concurrency/entry-sections.js";
import type { Remedy } from "../../refusal.js";
import { ENTRY_CONFIGS } from "../entry-configs.js";
import { drawEntryId } from "../entry-fields.js";
import { AUTONOMY_ENTRY_SCHEMAS, type AutonomyEntry, type AutonomyEntryType } from "./entry-schema.js";

const CONFIG = ENTRY_CONFIGS["work-item/autonomy-log"], [SECTION] = CONFIG.sections;

/** the most characters one entry takes as it is stored, its heading and ID included: a log is no second transcript */
export const MAX_AUTONOMY_ENTRY_CHARS = 2_000;

/** an entry's object with the entry's own ID */
export type LoggedEntry<Entry extends AutonomyEntry = AutonomyEntry> = Entry & { readonly id: string };
/** an entry this build can't read whole. it has no ID only in text that no store has taken, since a store gives it one */
export interface UnknownAutonomyEntry { readonly id: string | null }
/** a log's entries in their stored order, those this build can't read kept apart */
export interface ParsedAutonomyLog { readonly entries: readonly LoggedEntry[]; readonly unknown: readonly UnknownAutonomyEntry[] }

/**
 * read each entry of a log through the schema its type names
 * @param log - the record's text, or null where the work item has no log
 */
export function parseAutonomyLog(log: string | null): ParsedAutonomyLog {
  const stored = splitEntryList(log ?? "", CONFIG).parts.filter((part): part is ListEntry => part.kind === "entry");
  const entries: LoggedEntry[] = [], unknown: UnknownAutonomyEntry[] = [];
  for (const { id, bytes } of stored) {
    const entry = id === undefined || stored.filter(other => other.id === id).length > 1 ? null : decodeEntry(bytes);
    if (id === undefined || entry === null) unknown.push({ id: id ?? null });
    else entries.push({ ...entry, id });
  }
  return { entries, unknown };
}

/** decode the one object under an entry's title and ID, or give null where anything else is there */
function decodeEntry(bytes: string): AutonomyEntry | null {
  const [, ...body] = bytes.split("\n").filter(line => line.trim() !== ""), [, object] = body;
  // a comment could hide the object from whoever reads the log as Markdown, and no writer leaves the character bare
  if (object === undefined || body.length !== 2 || body.some(line => line.includes("<"))) return null;
  let value: unknown;
  try { value = JSON.parse(object); } catch { return null; }
  const type: unknown = typeof value === "object" && value !== null && "type" in value ? value.type : undefined;
  return isEntryType(type) ? AUTONOMY_ENTRY_SCHEMAS[type].safeParse(value).data ?? null : null;
}

function isEntryType(type: unknown): type is AutonomyEntryType { return typeof type === "string" && Object.hasOwn(AUTONOMY_ENTRY_SCHEMAS, type); }

/** a log with its new entry, or why the entry can't go in */
export type AutonomyLogAddition = { status: "added"; id: string; log: string } | { status: "refused"; condition: string; remedy: Remedy };

/**
 * add one entry to the end of a log, leaving every byte already there as it was
 * @param log - the record's text, or null to make the log
 * @param entry - the entry's object
 * @param draw - when it happened, which only the title says, the random source for its ID, and the title where the entry's
 *   own would say too little. a caller passes only text ARC composed.
 * @returns the whole log and the ID drawn, which a grant changed in the same batch takes as its generation
 */
export function addAutonomyEntry(log: string | null, entry: AutonomyEntry, draw: { at: Date; random: () => number; title?: string }): AutonomyLogAddition {
  const held = log ?? "";
  const taken = splitEntryList(held, CONFIG).parts.flatMap(part => part.kind === "entry" && part.id !== undefined ? [part.id] : []);
  const id = drawEntryId(new Set(taken), draw.random), raw = encodeEntry(entry, id, draw.at, draw.title);
  if (raw.length > MAX_AUTONOMY_ENTRY_CHARS) return { status: "refused",
    condition: `The log entry takes ${raw.length} characters as it would be stored, and the most is ${MAX_AUTONOMY_ENTRY_CHARS}.`,
    remedy: { text: "Shorten its text, then retry." } };
  const end = entrySection(held, SECTION)?.end, before = held.slice(0, end), after = end === undefined ? "" : held.slice(end);
  const added = `${before}${blankLineAfter(before)}${end === undefined ? `## ${SECTION}\n\n` : ""}${raw}\n${after === "" ? "" : "\n"}${after}`;
  // text that hides what follows it, such as a comment left open, would otherwise lose a stop without a word
  if (!parseAutonomyLog(added).entries.some(logged => logged.id === id)) throw new Error("The autonomy log hides the entry added to it");
  return { status: "added", id, log: added };
}

function blankLineAfter(text: string): string {
  return text === "" || /\n[ \t]*\r?\n$/u.test(text) ? "" : text.endsWith("\n") ? "\n" : "\n\n";
}

/** write an entry as it is stored. nothing in the title is anyone's words, and a bare `<` could open a comment */
function encodeEntry(entry: AutonomyEntry, id: string, at: Date, title = entryTitle(entry)): string {
  const time = at.toISOString().slice(0, 16).replace("T", " ");
  const object = JSON.stringify(AUTONOMY_ENTRY_SCHEMAS[entry.type].parse(entry)).replaceAll("<", "\\u003c");
  const heading = title.replace(/\s+/gu, " ").trim().replaceAll("<", "\\u003c");
  return `### **${heading}, ${time} UTC**\n\n- _Id:_ \`${id}\`\n\n${object}`;
}

function entryTitle(entry: AutonomyEntry): string {
  const type = `${entry.type.charAt(0).toUpperCase()}${entry.type.slice(1)}`;
  if (entry.type === "merge-word") return `${type}: ${entry.entry}`;
  if (entry.type === "close") return `${type}: merged`;
  return `${type}: ${entry.kind}`;
}

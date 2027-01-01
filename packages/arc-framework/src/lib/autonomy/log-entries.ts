/** every entry of a log as a person is shown it: in its place, with when it was written, and what this build can't read as it is stored */
import { splitEntryList } from "../store/concurrency/entries.js";
import { ENTRY_CONFIGS } from "../store/kinds/entry-configs.js";
import { parseAutonomyLog, type AutonomyEntry, type LoggedEntry } from "../store/kinds/autonomy-log/index.js";

/** one entry, or a piece of the log that is no entry this build can read */
export interface ShownLogEntry {
  readonly id: string | null;
  /** when it was written, as its title says it, or null where the title says no such thing. no rule reads it */
  readonly at: string | null;
  /** the entry, or null where this build can't read it */
  readonly entry: LoggedEntry | null;
  /** for an act, the grant it was released under, or null where the log holds no change that gave its generation */
  readonly grant?: string | null;
  /** its text as it is stored */
  readonly text: string;
}

const CONFIG = ENTRY_CONFIGS["work-item/autonomy-log"];
// the log's own heading over its entries says nothing that an entry would
const HEADING = new RegExp(String.raw`^## ${CONFIG.sections[0]}[ \t]*$`, "gmu");
const WRITTEN = /^### \*\*.*, (\d{4}-\d{2}-\d{2} \d{2}:\d{2} UTC)\*\*\s*$/mu;

/** what an entry is, under its type: the word its title in the log has for it */
export function kindOf(entry: AutonomyEntry): string {
  if (entry.type === "answer") return entry.choice;
  return entry.type === "close" ? "landed" in entry ? "merged" : entry.end : entry.kind;
}

/** list a log's entries in their stored order, with nothing left out */
export function listLogEntries(log: string | null): readonly ShownLogEntry[] {
  const { entries } = parseAutonomyLog(log), known = new Map(entries.map(entry => [entry.id, entry]));
  const grants = new Map(entries.flatMap(entry => entry.type === "change" ? [[entry.id, entry.grant] as const] : [])), shown: ShownLogEntry[] = [];
  let outside = "";
  const closeOutside = (): void => {
    const text = outside.replace(HEADING, "").trim();
    if (text !== "") shown.push({ id: null, at: null, entry: null, text });
    outside = "";
  };
  for (const part of splitEntryList(log ?? "", CONFIG).parts) {
    if (part.kind === "outside") { outside += part.bytes; continue; }
    closeOutside();
    const entry = known.get(part.id ?? "") ?? null, act = entry?.type === "act" && "generation" in entry ? { grant: grants.get(entry.generation) ?? null } : {};
    shown.push({ id: part.id ?? null, at: WRITTEN.exec(part.bytes)?.[1] ?? null, entry, ...act, text: part.bytes });
  }
  closeOutside();
  return shown;
}

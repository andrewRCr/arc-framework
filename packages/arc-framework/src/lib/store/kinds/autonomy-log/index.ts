/** the log of a run: what each entry holds, how the log's text is read, and how an entry is added to it */
export { AUTONOMY_ENTRY_SCHEMAS, type AutonomyEntry, type AutonomyEntryType } from "./entry-schema.js";
export { MergeRequestSchema } from "./merge-entries.js";
export { addAutonomyEntry, MAX_AUTONOMY_ENTRY_CHARS, parseAutonomyLog, type AutonomyLogAddition, type LoggedEntry, type ParsedAutonomyLog,
  type UnknownAutonomyEntry } from "./log-codec.js";

/** the log of a run: what each entry holds, how the log's text is read, and how an entry is added to it */
export { AUTONOMY_ENTRY_SCHEMAS, MergeRequestSchema, type AutonomyAnswer, type AutonomyCorrection, type AutonomyEntry, type AutonomyEntryType,
  type AutonomyStop, type ProvisionalDecision, type WorkOverlap } from "./entry-schema.js";
export { addAutonomyEntry, MAX_AUTONOMY_ENTRY_CHARS, parseAutonomyLog, type AutonomyLogAddition, type LoggedEntry, type ParsedAutonomyLog,
  type UnknownAutonomyEntry } from "./log-codec.js";

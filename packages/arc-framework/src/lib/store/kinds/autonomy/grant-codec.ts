/** the stored text of a grant, for an Errand or for a queue entry, and the two answers a read of it can give */
import type { z } from "zod";
import { canonicalize } from "../../../kernel/canonical/canonical-json.js";
import type { Remedy } from "../../refusal.js";
import { unreadRecordRemedy } from "../../unread-record-remedy.js";
import { AutonomyGrantSchema, EntryGrantSchema, type AutonomyGrant, type EntryGrant } from "./grant-schema.js";

type Decoded<Grant> = { success: true; data: Grant } | { success: false; error: string };
type Unreadable = { status: "unreadable"; condition: string; remedy: Remedy };
type Reading<Grant> = { status: "whole"; grant: Grant } | Unreadable;

/** a grant as this build reads it. an unreadable one releases nothing, and a newer build can have written it */
export type AutonomyGrantReading = Reading<AutonomyGrant>;
/** a queue entry's grant as this build reads it. an unreadable one starts nothing */
export type EntryGrantReading = Reading<EntryGrant>;

function decode<Grant>(schema: z.ZodType<Grant>, content: string): Decoded<Grant> {
  let value: unknown;
  try { value = JSON.parse(content) as unknown; }
  catch (error) { return { success: false, error: `JSON: ${error instanceof Error ? error.message : String(error)}` }; }
  const parsed = schema.safeParse(value);
  return parsed.success ? { success: true, data: parsed.data } : { success: false,
    error: parsed.error.issues.map(({ path, message }) => `${path.join(".") || "(root)"}: ${message}`).join("; ") };
}

function unreadable(error: string): Unreadable {
  return { status: "unreadable", condition: `The autonomy grant can't be read whole: ${error}`, remedy: { text: unreadRecordRemedy("the autonomy grant") } };
}

/** decode a grant for the store, naming each member that stops it from being read whole */
export function decodeAutonomyGrant(content: string): Decoded<AutonomyGrant> { return decode(AutonomyGrantSchema, content); }
/** decode a queue entry's grant for the store, naming each member that stops it from being read whole */
export function decodeEntryGrant(content: string): Decoded<EntryGrant> { return decode(EntryGrantSchema, content); }

/**
 * read a stored grant whole, or say why this build can't
 * @param content - the record's text, which a point read returns even where the store's own parser refuses it
 */
export function readAutonomyGrant(content: string): AutonomyGrantReading {
  const decoded = decodeAutonomyGrant(content);
  return decoded.success ? { status: "whole", grant: decoded.data } : unreadable(decoded.error);
}

/**
 * read a queue entry's stored grant whole, or say why this build can't
 * @param entry - the entry the record is stored under, which has to be the one the grant was given for
 */
export function readEntryGrant(content: string, entry: string): EntryGrantReading {
  const decoded = decodeEntryGrant(content);
  if (!decoded.success) return unreadable(decoded.error);
  const [approved] = decoded.data.source;
  return approved.entry === entry ? { status: "whole", grant: decoded.data } : unreadable(`it is stored for entry ${entry} and was given for entry ${approved.entry}`);
}

/** the canonical text a grant is stored as */
export function writeAutonomyGrant(grant: AutonomyGrant): string { return canonicalize(AutonomyGrantSchema.parse(grant)); }
/** the canonical text a queue entry's grant is stored as */
export function writeEntryGrant(grant: EntryGrant): string { return canonicalize(EntryGrantSchema.parse(grant)); }

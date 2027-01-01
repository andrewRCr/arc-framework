/** the stored text of an Errand's grant, and the two answers a read of it can give */
import { canonicalize } from "../../../kernel/canonical/canonical-json.js";
import type { Remedy } from "../../refusal.js";
import { unreadRecordRemedy } from "../../unread-record-remedy.js";
import { AutonomyGrantSchema, type AutonomyGrant } from "./grant-schema.js";

/** a grant as this build reads it. an unreadable one releases nothing, and a newer build can have written it */
export type AutonomyGrantReading =
  | { status: "whole"; grant: AutonomyGrant }
  | { status: "unreadable"; condition: string; remedy: Remedy };

/** decode a grant for the store, naming each member that stops it from being read whole */
export function decodeAutonomyGrant(content: string): { success: true; data: AutonomyGrant } | { success: false; error: string } {
  let value: unknown;
  try { value = JSON.parse(content) as unknown; }
  catch (error) { return { success: false, error: `JSON: ${error instanceof Error ? error.message : String(error)}` }; }
  const parsed = AutonomyGrantSchema.safeParse(value);
  return parsed.success ? { success: true, data: parsed.data } : { success: false,
    error: parsed.error.issues.map(({ path, message }) => `${path.join(".") || "(root)"}: ${message}`).join("; ") };
}

/**
 * read a stored grant whole, or say why this build can't
 * @param content - the record's text, which a point read returns even where the store's own parser refuses it
 */
export function readAutonomyGrant(content: string): AutonomyGrantReading {
  const decoded = decodeAutonomyGrant(content);
  return decoded.success ? { status: "whole", grant: decoded.data }
    : { status: "unreadable", condition: `The autonomy grant can't be read whole: ${decoded.error}`, remedy: { text: unreadRecordRemedy("the autonomy grant") } };
}

/** the canonical text a grant is stored as */
export function writeAutonomyGrant(grant: AutonomyGrant): string { return canonicalize(AutonomyGrantSchema.parse(grant)); }

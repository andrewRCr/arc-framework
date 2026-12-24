/** Concrete conflict identities and their resolution route for operational diagnostics. */
import { formatConflictToken } from "../status/conflict-token.js";
import type { RecordReference } from "./identity.js";
import type { ReadPlacement } from "./placement.js";
import type { StoreRefusal } from "./refusal.js";

/** The resolution route for every named conflict record. */
const RESOLVE_RECORD_CONFLICTS = "Resolve the named conflict records, then retry.";

/** Name every returned conflict reference. */
export function listRecordConflicts(conflicts: readonly RecordReference[]): string {
  return `Conflict records: ${conflicts.map(reference => JSON.stringify(reference)).join(", ")}.`;
}

/** Retain every returned conflict reference; a non-conflict refusal gains no conflict advice. */
export function describeRecordConflicts(conflicts: readonly RecordReference[]): string {
  return conflicts.length === 0 ? "" : ` ${listRecordConflicts(conflicts)} ${RESOLVE_RECORD_CONFLICTS}`;
}

/** A conflicted record as a recoverable refusal naming every conflict and how to resolve them. */
export function recordConflictRefusal(record: { reference: RecordReference; conflicts: readonly RecordReference[] }, subject: string,
  rule: string): Extract<StoreRefusal, { code: "record-malformed" }> {
  return { code: "record-malformed", class: "recoverable", reference: record.reference, rule,
    condition: `${subject} has unresolved conflicts. ${listRecordConflicts(record.conflicts)}`, remedy: { text: RESOLVE_RECORD_CONFLICTS } };
}

/**
 * name the commands that settle a design unit's conflicted record. an archived record keeps its current version, so the
 * other one is read and discarded; any other unit's conflict needs a person to choose the result, where edits are allowed.
 * @returns the steps, or an empty string when a conflict lacks the identity its command needs
 */
export function describeConflictExit(record: { conflicts: readonly RecordReference[]; placement?: ReadPlacement }): string {
  const named = record.conflicts.flatMap((reference) => reference.owner.type === "work-item" && reference.owner.uid !== undefined
    && typeof reference.key === "string" ? [{ reference, command: `arc store conflict ${reference.owner.uid} ${reference.kind} ${reference.key}` }] : []);
  if (named.length === 0 || named.length !== record.conflicts.length) return "";
  if (record.placement?.kind === "completed") return `The unit is archived, and the archive keeps its current version. View the other one: ${named.map(({ command }) => command).join("; ")}.`
    + " Keep any text you still need, run the same command with --discard, then arc sync. To correct the archive itself, use arc edit and arc save afterwards.";
  const tokens = named.map(({ reference }) => formatConflictToken(reference));
  const place = record.placement?.kind === "backlog" ? "any checkout" : "the unit's own checkout";
  return `View both versions: ${tokens.map((token) => `arc status --conflicts ${token}`).join("; ")}. In ${place}, edit its meta file to the result you want,`
    + ` then run ${tokens.map((token) => `arc save --resolve ${token}`).join("; ")} and arc sync.`;
}

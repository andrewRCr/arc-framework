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
 * name the commands that settle a design unit's conflicted record. each route that keeps text from the other version
 * leaves the conflict open until that text is saved. the one exception is a live unit with no checkout, since the open
 * conflict also stops arc materialize from making one.
 * @returns the steps, or an empty string when a conflict lacks the identity its command needs
 */
export function describeConflictExit(record: { conflicts: readonly RecordReference[]; placement?: ReadPlacement }): string {
  const named = record.conflicts.flatMap((reference) => reference.owner.type === "work-item" && reference.owner.uid !== undefined
    && typeof reference.key === "string" ? [{ reference, command: `arc store conflict ${reference.owner.uid} ${reference.kind} ${reference.key}` }] : []);
  const [first] = named;
  if (first === undefined || named.length !== record.conflicts.length) return "";
  const tokens = named.map(({ reference }) => formatConflictToken(reference));
  const view = `View both versions: ${tokens.map((token) => `arc status --conflicts ${token}`).join("; ")}.`;
  const save = `run ${tokens.map((token) => `arc save --resolve ${token}`).join("; ")} and arc sync.`;
  const discard = `run ${named.map(({ command }) => `${command} --discard`).join("; ")}`;
  if (record.placement?.kind === "completed") return `The unit is archived. ${view} To keep the archive as it is, ${discard} and arc sync.`
    + ` To change it, run arc edit on its meta file, make the change, then ${save}`;
  if (record.placement?.kind === "backlog") return `${view} In the primary checkout, edit its meta file to the result you want, then ${save}`;
  return `${view} In the unit's own checkout, edit its meta file to the result you want, then ${save} If no checkout holds the unit,`
    + ` keep any text you need, ${discard}, arc sync and arc materialize ${first.reference.owner.name}, then edit the file there.`;
}

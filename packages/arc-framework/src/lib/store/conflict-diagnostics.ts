/** Concrete conflict identities and their resolution route for operational diagnostics. */
import { formatConflictToken } from "../status/conflict-token.js";
import { canonicalize } from "../kernel/canonical/canonical-json.js";
import type { ConflictRecord, SideLabel } from "./conflict.js";
import type { RecordReference } from "./identity.js";
import type { ReadPlacement } from "./placement.js";
import type { StoreRefusal } from "./refusal.js";
import type { PullNotice } from "./sync.js";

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

/** a clash a merge filed, with its record and conflict record under the names they have after the merge */
export interface FiledConflict { readonly clash: ConflictRecord; readonly record: RecordReference; readonly reference: RecordReference; readonly archived: boolean }

/**
 * report the clashes a merge filed, one notice for each record. each says whose version stays current, whose is set
 * aside, and which commands settle that kind of record.
 * @param writer - this clone's own label, so that a notice can say which version is its own
 * @param hasFile - whether a checkout can hold the record's file
 */
export function filedConflictNotices(filed: readonly FiledConflict[], writer: string | undefined,
  hasFile: (record: RecordReference) => boolean): PullNotice[] {
  const records = new Map<string, FiledConflict[]>();
  for (const each of filed) {
    // two clones that end one item clash here, and the notice about the withdrawn end reports that and may settle it
    if (each.record.kind === "lineage/transition") continue;
    const key = canonicalize(each.record);
    records.set(key, [...records.get(key) ?? [], each]);
  }
  return [...records.values()].flatMap((group) => {
    const [first] = group;
    if (first === undefined) return [];
    const { record, clash: { current, incoming } } = first;
    const conflicts = group.map(({ reference }) => reference), tokens = conflicts.map(formatConflictToken);
    const saved = ({ actor, time }: SideLabel): string => `${actor === writer ? "this clone" : actor} at ${time}`;
    return [{ kind: "conflict-filed" as const, record, conflicts,
      condition: `Two versions of ${nameClash(group)} clashed. The one saved by ${saved(current.label)} stays current. `
        + `The one saved by ${saved(incoming.label)} is set aside as conflict ${tokens.join(", ")}.`,
      remedy: { text: describeSettlement(group, hasFile(record)), argv: ["arc", "status", "--conflicts", ...tokens.slice(0, 1)] } }];
  });
}

/** name the entries or the record a clash is about */
function nameClash(group: readonly FiledConflict[]): string {
  const record = group[0]?.record, key = record?.key;
  const entries = group.flatMap(({ clash }) => clash.location.kind === "entry" ? [clash.location.id] : []);
  const subject = [record?.kind, ...key === undefined ? [] : [typeof key === "string" ? key : `${key.activity} pass ${key.number}`],
    ...record?.owner.type === "project" ? [] : [`for ${record?.owner.name}`]].join(" ");
  return entries.length === 0 ? subject : `${entries.length === 1 ? "entry" : "entries"} ${entries.join(", ")} in ${subject}`;
}

/** name the two commands that settle a clash over a queue entry's approval, either of which also settles one with no approval left */
function describeApprovalSettlement({ key }: RecordReference): string {
  const entry = typeof key === "string" ? key : "<id>";
  return "The approval counts for nothing until this is settled. "
    + `To approve the entry as it stands now, run arc autonomy set merge-ready --entries ${entry} and answer what it asks. `
    + `To take the approval back and leave the entry in your queue, run arc autonomy set task --entries ${entry}. Then run arc sync.`;
}

/** name the commands that settle one record's clashes, which depend on whether a file shows them and how */
function describeSettlement(group: readonly FiledConflict[], hasFile: boolean): string {
  const conflicts = group.map(({ reference }) => reference), tokens = conflicts.map(formatConflictToken);
  const view = `View both versions: ${tokens.map((token) => `arc status --conflicts ${token}`).join("; ")}.`;
  const resolve = tokens.map((token) => `arc save --resolve ${token}`).join("; ");
  const clash = group[0]?.clash;
  if (clash?.record.kind === "work-item/meta") {
    const placement = "value" in clash.current ? clash.current.value?.placement : undefined;
    const exit = describeConflictExit({ conflicts, ...placement === undefined ? {} : { placement } });
    if (exit !== "") return exit;
  }
  if (clash?.record.kind === "personal/errand-queue") return `${view} Run arc errand queue --json and take the \`id\` of every open conflict from \`conflicts\`. `
    + "Set the order you want with arc errand queue set, naming those IDs in the request's `settles` array. "
    + "Use those IDs in place of the full conflict tokens shown by this notice, then run arc sync.";
  if (clash?.record.kind === "personal/autonomy-grant") return `${view} ${describeApprovalSettlement(clash.record)}`;
  const removed = clash !== undefined && "value" in clash.current && clash.current.value === null;
  if (!hasFile || removed) {
    // no file shows this record, and only a work item's own conflicts have a command that settles them without one
    const discard = conflicts.flatMap(({ owner, kind, key }) => owner.type === "work-item" && owner.uid !== undefined && typeof key === "string"
      && (kind === "work-item/conflict-record" || kind === "review/conflict-record") ? [`arc store conflict ${owner.uid} ${kind} ${key} --discard`] : []);
    return discard.length === conflicts.length ? `${view} To keep the current version, run ${discard.join("; ")} and arc sync.` : view;
  }
  const edit = group[0]?.archived === true ? "It is archived, so run arc edit on its file first, then edit the file" : "Edit its file";
  return clash?.location.kind === "record" ? `${view} ${edit} to the result you want, then run ${resolve} and arc sync.`
    : `${view} ${edit} to the text you want and delete the conflict markers, then run arc save and arc sync.`
      + ` If the file shows a notice instead of markers, run ${resolve} in place of arc save.`;
}

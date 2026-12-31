/** how ARC changes a direction document by itself, once the act that calls for it is stored: in a write of its own, decided from
 * the document as it stands then, and never when that leaves a doubt */
import { attemptDecision, DECISION_ATTEMPTS, listRecords, runDecision, type InboxDecision } from "../inbox/decision.js";
import { planItemEdits, type ReadyItemEdit } from "../inbox/direction-edit.js";
import { changeItem } from "../inbox/direction-fields.js";
import { directionCommand, documentNamed, titleOfDocument, type DirectionName } from "../inbox/direction-name.js";
import { planItemRemovals } from "../inbox/direction-remove.js";
import type { EntryRefusal } from "../inbox/left-entry.js";
import { rowsInList } from "../inbox/listing.js";
import { resolveDirection, type ResolvedDirection } from "../inbox/lists.js";
import { failure } from "../inbox/refusals.js";
import { removalRecord } from "../inbox/removal.js";
import type { InboxContext, InboxRefusal, InboxRow } from "../inbox/types.js";
import { formatConflictToken } from "../status/conflict-token.js";
import { fillingListWarnings, type FillingListWarning } from "../store/filling-lists.js";
import type { RecordReference } from "../store/identity.js";
import { parseEntryList, type ParsedListEntry } from "../store/kinds/entry-list.js";
import type { Remedy } from "../store/refusal.js";
import type { RemovalRecord } from "../store/removal-record.js";
import type { Mutation } from "../store/write.js";

/** what a decision asks of a document: entries to take out, each recorded as done for the reason given, or the names that the
 * `Work` of each entry is to read, by the entry's ID */
export type RequestedChange = { readonly kind: "remove"; readonly entries: readonly { readonly id: string; readonly reason: string }[] }
  | { readonly kind: "work"; readonly names: ReadonlyMap<string, readonly string[]> };

/** one change of ARC's own */
export interface OwnChange<Result> {
  readonly document: DirectionName;
  /** decide from every item in the document's order, none for a document that nobody has written. it runs again on each
   * attempt, so it reads nothing and changes nothing. `result` is its own account for the caller, and a null `change` asks for
   * nothing. */
  readonly decide: (items: readonly ParsedListEntry[]) => { readonly result: Result; readonly change: RequestedChange | null };
  /** the command that a person runs for what could not be done here */
  readonly repair: string;
  /** what the history calls the act that made the change */
  readonly verb: string;
}

/** an entry that stayed as it was although the decision asked for its change, and why */
export interface UnchangedItem { readonly id: string; readonly reason: string; readonly remedy: Remedy }

/** what became of a change. `notUpdated` says in one line what was not done, why, and how to do it, and is null when nothing was
 * missed. `changed` names the entries that a write of this change took out or rewrote. */
export type OwnChangeOutcome<Result> =
  | { readonly status: "settled"; readonly result: Result; readonly changed: readonly string[]; readonly left: readonly UnchangedItem[];
    readonly notUpdated: string | null; readonly warnings: readonly FillingListWarning[] }
  | { readonly status: "not-updated"; readonly code: string; readonly reason: string; readonly remedy: Remedy; readonly notUpdated: string };

/** change a direction document as ARC, after the act that calls for it. the document is read here, and the decision goes again
 * with its new text when another session writes meanwhile, three times in all. it never throws, so the act stands whatever
 * became of the document.
 * @param own - the document, the decision, and the command that repairs what is missed
 * @param context - store, and the identity that acted, which each removal records
 */
export async function changeDirection<Result>(own: OwnChange<Result>, context: InboxContext): Promise<OwnChangeOutcome<Result>> {
  try {
    const settled = await runDecision(ownDecision(own, context), { store: context.store, provenance: ({ removals }) =>
      ({ verb: own.verb, lifecycleAction: removals.length === 0 ? "edit" : "remove", ...removals.length === 0 ? {} : { removals } }) });
    if (settled.status === "refused") return notUpdated(own, settled.refusal);
    const { written } = settled.result;
    if (written === null) throw new Error("A decision that names no entry was settled without a plan");
    const { result, changed, left } = written.result;
    return { status: "settled", result, changed, left, notUpdated: left.length === 0 ? null : sayLeft(own, left), warnings: fillingListWarnings(written.batch) };
  } catch (error) { return failed(own, error); }
}

/** work out what `changeDirection` would do to the document as it stands now, and write nothing. it never throws either. */
export async function previewDirection<Result>(own: OwnChange<Result>, context: InboxContext): Promise<OwnChangeOutcome<Result>> {
  try {
    const attempted = await attemptDecision(ownDecision(own, context));
    if (attempted.status === "refused") return notUpdated(own, attempted.refusal);
    if (attempted.result.planned === null) throw new Error("A decision that names no entry was settled without a plan");
    const { result, changed, left } = attempted.result.planned.result;
    return { status: "settled", result, changed, left, notUpdated: left.length === 0 ? null : sayLeft(own, left), warnings: [] };
  } catch (error) { return failed(own, error); }
}

function failed<Result>(own: OwnChange<Result>, error: unknown): OwnChangeOutcome<Result> {
  return notUpdated(own, { code: "store-failed", condition: error instanceof Error ? error.message : String(error),
    remedy: { text: `Run \`${own.repair}\`. If it fails the same way, run git fsck in the repository that holds ARC's state.` } });
}

/** a document as one attempt read it */
interface ReadDocument { readonly list: ResolvedDirection; readonly rows: readonly InboxRow[]; readonly items: readonly ParsedListEntry[] }
/** what one attempt would do */
interface PlannedChange { readonly writes: readonly Mutation[]; readonly changed: readonly string[]; readonly left: readonly UnchangedItem[]; readonly removals: RemovalRecord[] }

function ownDecision<Result>(own: OwnChange<Result>, context: InboxContext): InboxDecision<never, ReadDocument, never, PlannedChange & { readonly result: Result }> {
  return {
    entries: [], whenLeft: "write-the-rest",
    async read() {
      const read = await resolveDirection(own.document, context);
      if (read.status === "refused") return read;
      const list = read.result, rows = rowsInList(list);
      if (list.saved !== null && list.saved.conflicts.length > 0) return failure("record-conflicted", "A conflict that nobody has settled is stored in it.", howToSettle(own.document, list.saved.conflicts));
      if (rows.status === "refused") return rows;
      const parsed = parseEntryList(list.saved?.content ?? "", list.kind);
      return { status: "ok", result: { records: { list, rows: rows.result, items: parsed.success ? parsed.data.entries : [] }, observed: listRecords(list) } };
    },
    judge: entry => entry,
    plan(_, document) {
      const { result, change } = own.decide(document.items), planned = change === null ? NOTHING : planChange(change, document, context.identity);
      return { status: "ok", result: { writes: planned.writes, result: { ...planned, result } } };
    },
  };
}

const NOTHING: PlannedChange = { writes: [], changed: [], left: [], removals: [] };

function planChange(change: RequestedChange, { list, rows }: ReadDocument, identity: string): PlannedChange {
  const listed = new Map(rows.map(row => [row.id, row]));
  return change.kind === "remove" ? planRemovals(change.entries.flatMap(({ id, reason }) => withRow(listed.get(id), { reason })), list, identity)
    : planWork([...change.names].flatMap(([id, names]) => withRow(listed.get(id), { names })), list);
}
function withRow<Asked extends object>(row: InboxRow | undefined, asked: Asked): (Asked & { readonly row: InboxRow })[] { return row === undefined ? [] : [{ ...asked, row }]; }

function planRemovals(asked: readonly { readonly row: InboxRow; readonly reason: string }[], list: ResolvedDirection, identity: string): PlannedChange {
  const going = asked.map(({ row, reason }) => ({ list: list.selector, id: row.id, row, reason }));
  const { writes, removed, left } = planItemRemovals(going, list), gone = going.filter(entry => removed.has(entry));
  return { writes, changed: gone.map(({ id }) => id), left: left.map(({ entry, refusal }) => unchanged(entry.id, refusal)),
    removals: gone.map(({ row, reason }) => removalRecord(list, row, { kind: "done", reason }, identity)) };
}

function planWork(asked: readonly { readonly row: InboxRow; readonly names: readonly string[] }[], list: ResolvedDirection): PlannedChange {
  const ready: ReadyItemEdit<string>[] = [], unfit: UnchangedItem[] = [];
  for (const { row, names } of asked) {
    const changed = changeItem(row, { fields: { Work: names.map(name => `\`${name}\``).join(", ") } }, list);
    if (changed.status === "refused") unfit.push(unchanged(row.id, changed.refusal));
    else ready.push({ entry: row.id, id: row.id, list, place: null, ...changed.result });
  }
  const { writes, edited, left } = planItemEdits(ready);
  return { writes, removals: [], left: [...unfit, ...left.map(({ entry, refusal }) => unchanged(entry, refusal))],
    changed: [...edited].flatMap(([id, { outcome }]) => outcome === "edited" ? [id] : []) };
}

function unchanged(id: string, { condition, remedy }: EntryRefusal): UnchangedItem { return { id, reason: condition, remedy }; }

/** name the commands that show both versions of each conflict. what to do in the file then depends on what clashes, which
 * `arc direction` says beside the item. */
function howToSettle(document: DirectionName, conflicts: readonly RecordReference[]): string {
  return `View both versions: ${conflicts.map(reference => `arc status --conflicts ${formatConflictToken(reference)}`).join("; ")}. \`${directionCommand(documentNamed(document))}\` says how to settle ${conflicts.length === 1 ? "it" : "each"} in the document's file.`;
}

function notUpdated<Result>(own: OwnChange<Result>, { code, condition, remedy }: InboxRefusal): OwnChangeOutcome<Result> {
  const isChanging = code === "version-conflict", isRepaired = remedy.text.includes(`\`${own.repair}\``);
  const reason = isChanging ? `It changed again on each of ${String(DECISION_ATTEMPTS)} attempts to write it, and nothing was written.` : condition;
  const text = isChanging ? `Run \`${own.repair}\` once the other sessions' writes have finished.` : isRepaired ? remedy.text : `${remedy.text} Then run \`${own.repair}\`.`;
  return { status: "not-updated", code, reason, remedy: { ...isChanging ? {} : remedy, text }, notUpdated: describeNotUpdated({ document: own.document, reason, remedy: { text } }) };
}

/** say in one line that a document was not updated, why, and what to do about it */
export function describeNotUpdated({ document, reason, remedy }: { readonly document: DirectionName; readonly reason: string; readonly remedy: Remedy }): string {
  return oneLine(`${titleOfDocument(documentNamed(document))} was not updated. ${ended(reason)} ${remedy.text}`);
}

function sayLeft<Result>({ document, repair }: OwnChange<Result>, left: readonly UnchangedItem[]): string {
  return oneLine(`${titleOfDocument(documentNamed(document))} was not updated in full. ${left.map(({ reason, remedy }) => `${ended(reason)} ${remedy.text}`).join(" ")} Then run \`${repair}\`.`);
}

/** a refusal from the store can lack its period */
function ended(sentence: string): string { return /[.!?]\s*$/u.test(sentence) ? sentence : `${sentence}.`; }
/** a store's failure can print several lines */
function oneLine(text: string): string { return text.replace(/\s+/gu, " ").trim(); }

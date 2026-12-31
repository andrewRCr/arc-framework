/** arc entry edit: change entries where they are, each only while it is as its decider saw it */
import { z } from "zod";
import { localCalendarDate } from "../local-calendar-date.js";
import { fillingListWarnings } from "../store/filling-lists.js";
import { changeEntryFields, type EntryField } from "../store/kinds/entry-fields.js";
import { entryEditStep } from "../store/pre-flip-steps.js";
import { unlistedAreaWarnings } from "./area-warnings.js";
import { judgeItemEdit, planItemEdits, type ReadyItemEdit } from "./direction-edit.js";
import { DirectionFieldsSchema, refuseDirectionFields } from "./direction-fields.js";
import { namesDirection } from "./direction-name.js";
import { PlaceOptionsSchema, refusePlace } from "./direction-place.js";
import { runDecision, type DecisionPlan, type InboxDecision } from "./decision.js";
import { applyEntryOptions, EntryOptionsSchema, keepsEntryOptions, pickEntryOptions, readEntryOptions, type EntryOptions } from "./entry-options.js";
import { fieldsChangedUnasked, withEntryText } from "./entry-body.js";
import { readEntryRequest } from "./entry-request.js";
import { LeftEntryResultSchema, leftEntryResult, NamedEntrySchema, refusedRequest, RefusedRequestSchema } from "./entry-set-result.js";
import { unreadInFlight } from "./in-flight-check.js";
import { judgeInPlace, readInPlace, writeInPlace, type EntryInPlace, type EntryRewrite, type InPlaceRecords } from "./in-place.js";
import type { EntryVerdict } from "./left-entry.js";
import { isDirection, resolveAnyList, type NamedList } from "./lists.js";
import { failure } from "./refusals.js";
import { leaveHiding } from "./removal.js";
import { InboxRowSchema, InboxWarningSchema, type InboxContext, type InboxOutcome, type InboxRefusal, type InboxRow, type InboxWarning } from "./types.js";
import { warnOfWaits, type WrittenWait } from "./wait-warnings.js";

/** the fields a person sets, which an edit may therefore clear, and `Hold`, which only older entries still have. the
 * ID, the two dates and who captured an entry are written by commands alone, as is the entry that one cites. */
export const CLEARABLE_FIELDS = ["Kind", "Area", "Waits on", "Shapes", "Hold", "Remind", "WU_Target"] as const satisfies readonly EntryField[];

/** one entry's edit, as a request gives it. `text` takes the place of everything below the entry's fields. the fields and the
 * place of an item belong to a direction document, and the labels, the opening and the decision to every other list. */
const EntryEditFieldsSchema = EntryOptionsSchema.extend({ id: InboxRowSchema.shape.id, in: z.string().min(1), expectedVersion: InboxRowSchema.shape.version,
  clear: z.array(z.string()).optional(), text: z.string().optional(), ...DirectionFieldsSchema.shape, ...PlaceOptionsSchema.shape });
/** the edits of several entries, each named once */
export const EntryEditRequestSchema = z.strictObject({ schemaVersion: z.literal(1), entries: z.array(EntryEditFieldsSchema).min(1) });
/** one entry's edit: where the entry is, the version its decider saw, and what is to change */
export type EntryEdit = z.infer<typeof EntryEditFieldsSchema>;

const EditedEntrySchema = NamedEntrySchema.extend({ outcome: z.enum(["edited", "unchanged"]), version: InboxRowSchema.shape.version });
/** each entry's outcome in the order the request names them, or the refusal of the whole request */
export const EntryEditResultSchema = z.discriminatedUnion("state", [
  z.strictObject({ schemaVersion: z.literal(1), mode: z.literal("entry-edit"), state: z.literal("settled"),
    entries: z.array(z.discriminatedUnion("outcome", [EditedEntrySchema, LeftEntryResultSchema])), warnings: z.array(InboxWarningSchema).optional() }),
  RefusedRequestSchema.extend({ mode: z.literal("entry-edit") }),
]);
/** the registered edit result */
export type EntryEditResult = z.infer<typeof EntryEditResultSchema>;

interface NamedEdit extends EntryInPlace { edit: EntryEdit }
interface PlannedEdit { rewrite: EntryRewrite<NamedEdit>; before: InboxRow }
interface EditedEntries { edited: ReadonlyMap<NamedEdit, z.infer<typeof EditedEntrySchema>>; warnings: InboxWarning[] }

/** read a set of edits from its JSON
 * @param content - the request's text
 * @returns the edits, or the refusal of a request that is not in the registered shape
 */
export function readEntryEdits(content: string): InboxOutcome<EntryEdit[]> {
  const request = readEntryRequest(content, EntryEditRequestSchema,
    "schemaVersion: 1 and an entries array, each entry with id, in and expectedVersion as `arc inbox <list> --json` lists them, and its changes (kind, area, waitsOn, shapes, opening, decided, clear, text)"
    + ". An item of project-direction is listed by `arc direction --json` and one of personal-direction by `arc direction --personal --json`, and its changes are work, why, by, doneWhen, clear, text, and one of before, after or under");
  return request.status === "refused" ? request : { status: "ok", result: request.result.entries };
}

/** edit the entries named, in one write. each that cannot be edited is left as it is and named, and the rest land.
 * @param edits - each entry once
 * @param context - store, identity, clock and worktree
 */
export async function editEntries(edits: readonly EntryEdit[], context: InboxContext): Promise<EntryEditResult> {
  if (!context.store.capabilities.stateOffBranch) return refused(failure("unsupported", "arc entry edit requires stateOffBranch capability.", entryEditStep()).refusal);
  const named = edits.map(edit => ({ list: edit.in, id: edit.id, expectedVersion: edit.expectedVersion, edit }));
  const settled = await runDecision(editDecision(named, context), { store: context.store, provenance: () => ({ verb: "entry-edit", lifecycleAction: "edit" }) });
  if (settled.status === "refused") return refused(settled.refusal);
  const { left, written } = settled.result;
  const entries = named.map(entry => {
    const edited = written?.result.edited.get(entry), stayed = left.find(({ entry: named }) => named === entry);
    if (edited !== undefined) return edited;
    if (stayed === undefined) throw new Error(`${entry.list}:${entry.id} was neither edited nor left`);
    return leftEntryResult(entry, stayed.refusal);
  });
  const areas = named.filter(entry => written?.result.edited.has(entry)).map(({ edit }) => edit.area);
  const warnings = [...written === null || written.batch === null ? [] : written.result.warnings, ...await unlistedAreaWarnings(areas, context), ...fillingListWarnings(written?.batch)];
  return { schemaVersion: 1, mode: "entry-edit", state: "settled", entries, ...(warnings.length === 0 ? {} : { warnings }) };
}

function refused(refusal: InboxRefusal): EntryEditResult { return { ...refusedRequest(refusal), mode: "entry-edit" }; }

function editDecision(entries: readonly NamedEdit[], context: InboxContext): InboxDecision<NamedEdit, InPlaceRecords<NamedList>, PlannedEdit | ReadyItemEdit<NamedEdit>, EditedEntries> {
  return {
    entries, whenLeft: "write-the-rest",
    read: () => readInPlace(entries, context, resolveAnyList),
    judge: (entry, records) => namesDirection(entry.list) ? judgeItemEdit(entry, records, context) : judgeEdit(entry, records, context),
    async plan(passed, { partial }) {
      const items = planItemEdits(passed.filter(isItemEdit)), others = passed.filter(change => "rewrite" in change);
      const { writes, left, result } = planEdits(others, others.length === 0 ? null : unreadInFlight(partial));
      const edited = new Map([...result.edited, ...[...items.edited].map(([entry, { outcome, version }]) => [entry, { id: entry.id, list: entry.list, outcome, version }] as const)]);
      return { status: "ok", result: { writes: [...writes, ...items.writes], left: [...left ?? [], ...items.left],
        result: { edited, warnings: [...result.warnings, ...await warnOfWaits(waitsSet(result), context)] } } };
    },
  };
}

function isItemEdit(change: PlannedEdit | ReadyItemEdit<NamedEdit>): change is ReadyItemEdit<NamedEdit> { return !("rewrite" in change); }

async function judgeEdit(entry: NamedEdit, records: InPlaceRecords<NamedList>, context: InboxContext): Promise<EntryVerdict<PlannedEdit>> {
  const asked = readChanges(entry.edit);
  if (asked.status === "refused") return asked;
  const found = await judgeInPlace(entry, records, context);
  if (found.status === "refused") return found;
  const { row, list } = found.result, { options, set, cleared } = asked.result;
  if (isDirection(list)) throw new Error(`${entry.list} is judged by what an item of it takes`);
  const kept = keepsEntryOptions(options, list);
  if (kept.status === "refused") return kept;
  const hiding = entry.edit.text === undefined ? null : leaveHiding(list, row, "replacing");
  if (hiding !== null) return hiding;
  const fielded = changeEntryFields(row.raw, cleared), today = localCalendarDate(context.now());
  const texted = entry.edit.text === undefined ? { status: "ok" as const, result: fielded } : withEntryText({ id: row.id, raw: fielded }, entry.edit.text, list.kind);
  if (texted.status === "refused") return texted;
  const raw = applyEntryOptions(texted.result, options, today), unasked = fieldsChangedUnasked(fielded, raw, set);
  if (unasked.length > 0) return failure("invalid-text", `This edit of entry ${row.id} would also change ${unasked.join(" and ")}, which it does not ask for.`,
    "A field whose value runs over two lines does this. Take it out of the edit. When the entry itself has it, first put it on one line in the projected list and run arc save. Then retry.");
  return { status: "ok", result: { before: row, rewrite: { entry, id: row.id, list, raw,
    written: [{ id: row.id, section: row.section, raw, options: { asked: options, since: today } }] } } };
}

/** read what an edit asks for, before any list is */
function readChanges(edit: EntryEdit): InboxOutcome<{ options: EntryOptions; set: EntryField[]; cleared: Record<string, undefined> }> {
  const options = refuseDirectionFields(edit.in, edit) ?? refusePlace(edit.in, edit) ?? readEntryOptions(pickEntryOptions(edit)), clear = edit.clear ?? [];
  if (options.status === "refused") return options;
  const unknown = clear.filter(field => !(CLEARABLE_FIELDS as readonly string[]).includes(field));
  if (unknown.length > 0) return failure("invalid-input", `An edit cannot clear ${unknown.join(" or ")}.`, `Clear only a field a person sets (${CLEARABLE_FIELDS.filter(field => field !== "Hold").join(", ")}), or the retired Hold of an older entry.`);
  const { kind, area, waitsOn, shapes, opening, decided } = options.result;
  const given = { Kind: kind, Area: area, "Waits on": waitsOn, Shapes: shapes, Reviewed: decided || undefined };
  const set = (["Kind", "Area", "Waits on", "Shapes", "Reviewed"] as const).filter(field => given[field] !== undefined), both = set.filter(field => clear.includes(field));
  if (both.length > 0) return failure("invalid-input", `The edit both sets and clears ${both.join(" and ")}.`, "Give each field a value or clear it, then retry.");
  if (clear.length === 0 && edit.text === undefined && [kind, area, waitsOn, shapes, opening].every(value => value === undefined) && decided !== true) {
    return failure("invalid-input", "The edit names no change.", "Give a label, an opening, a decision, a new text or a field to clear, or leave the entry out of the request.");
  }
  return { status: "ok", result: { options: options.result, set, cleared: Object.fromEntries(clear.map(field => [field, undefined])) } };
}

function waitsSet({ edited }: EditedEntries): WrittenWait[] {
  return [...edited].filter(([, { outcome }]) => outcome === "edited").map(([{ list, id, edit }]) => ({ list, id, line: edit.waitsOn }));
}

function planEdits(passed: readonly PlannedEdit[], warning: InboxWarning | null): DecisionPlan<NamedEdit, EditedEntries> {
  const changes = passed.filter(({ rewrite, before }) => rewrite.raw !== before.raw);
  const { writes, landed, left } = writeInPlace(changes.map(({ rewrite }) => rewrite));
  const edited = new Map<NamedEdit, z.infer<typeof EditedEntrySchema>>();
  for (const change of passed) {
    const { entry } = change.rewrite, row = changes.includes(change) ? landed.get(entry)?.[0] : change.before;
    if (row !== undefined) edited.set(entry, { id: entry.id, list: entry.list, outcome: row === change.before ? "unchanged" : "edited", version: row.version });
  }
  return { writes, left, result: { edited, warnings: warning === null ? [] : [warning] } };
}

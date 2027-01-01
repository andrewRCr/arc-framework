/** `arc direction check`'s result: what the records show about a name, and the edit that repairs it in each entry of the order */
import { z } from "zod";
import type { DirectionDocument } from "../inbox/direction-name.js";
import { withProvenance } from "../inbox/refusals.js";
import { SlugSchema } from "../kernel/index.js";
import { maskComments } from "../store/concurrency/entries.js";
import type { Store } from "../store/contract.js";
import { EntryIdSchema } from "../store/identity.js";
import { commentsIn, fieldLines } from "../store/kinds/entry-fields.js";
import type { ParsedListEntry } from "../store/kinds/entry-list.js";
import { RemedySchema, type Remedy } from "../store/refusal.js";
import { flagConflict, flagDocumentConflict } from "./flags.js";
import { answerName, describeNameAnswer } from "./name-answer.js";
import { readNameRecords } from "./name-records.js";
import { NameAnswerSchema, type NameAnswer, type NameRepair } from "./name-schema.js";
import { replaceName } from "./names.js";
import { readOrder, type PlacedItem } from "./order.js";
import { readDirection, type DirectionChoice, type DirectionRead, type ReadableDirection } from "./read-direction.js";
import { renderOrder } from "./render.js";
import { DirectionSchema } from "./schema.js";

/** an entry whose `Work` holds the name */
const NamedEntrySchema = z.strictObject({ id: EntryIdSchema.nullable(), version: z.string().min(1), place: z.number().int().positive(), title: z.string(),
  /** the entry's `Work` as the document holds it, several lines when it stands on several, and the one line that a repair puts
   * in place of all of them, or null when there is no edit to make */
  work: z.strictObject({ before: z.string().min(1), after: z.string().min(1).nullable() }),
  /** how to settle a conflict that is open on the entry, which comes before any edit of it */
  conflict: RemedySchema.nullable() });

const [AbsentSchema, UnreadableSchema] = DirectionSchema.options;
const head = { schemaVersion: z.literal(1), mode: z.literal("direction-check") };
/** what a name is or was, beside the part of the order that was asked for: the entries that name it, or why the order cannot
 * say. or why the records could not be read. */
export const NameCheckResultSchema = z.discriminatedUnion("state", [
  z.strictObject({ ...head, state: z.literal("answered"), answer: NameAnswerSchema, order: z.discriminatedUnion("kind", [AbsentSchema, UnreadableSchema,
    z.strictObject({ kind: z.literal("readable"), version: z.string().min(1), entries: z.array(NamedEntrySchema) })]) }),
  z.strictObject({ ...head, state: z.literal("refused"), code: z.string(), reason: z.string(), remedy: RemedySchema, provenance: z.unknown().optional() }),
]);
/** one validated result */
export type NameCheckResult = z.infer<typeof NameCheckResultSchema>;

/** look a name up in the records and in one order, the project's or a person's own
 * @param store - the store, as one read session, so that both parts see one state
 * @param name - the name as a `Work` line gives it, which need not stand in the order
 * @param choice - whose order to look in, which changes nothing of what the records say
 */
export async function readNameCheck(store: Pick<Store, "list" | "read" | "history">, name: string, choice: DirectionChoice): Promise<NameCheckResult> {
  const slug = SlugSchema.safeParse(name);
  if (!slug.success) return refuseNameCheck({ code: "invalid-input", condition: `\`${name}\` is not a name that a design unit can have.`,
    remedy: { text: "Give the name as the `Work` line has it, in lowercase letters, digits and single hyphens." } });
  const [records, direction] = await Promise.all([readNameRecords(store, slug.data), readDirection(store, choice)]);
  if (records.status === "refused") return refuseNameCheck(withProvenance(records.refusal));
  const answer = answerName(records.result);
  return { schemaVersion: 1, mode: "direction-check", state: "answered", answer, order: findEntries(direction, answer) };
}

type Answered = Extract<NameCheckResult, { state: "answered" }>;
type NamedEntry = z.infer<typeof NamedEntrySchema>;

function findEntries(direction: DirectionRead, answer: NameAnswer): Answered["order"] {
  if (direction.kind === "unreadable") return { kind: "unreadable", condition: direction.reason, remedy: direction.remedy };
  const groups = direction.kind === "absent" ? [] : readOrder(direction.list);
  if (direction.kind === "absent" || groups.length === 0) return { kind: "absent" };
  const named = groups.flatMap(({ entries }) => entries).filter(({ item }) => item.work?.includes(answer.name));
  return { kind: "readable", version: direction.version, entries: named.map(placed => describeEntry(placed, direction, answer.repair)) };
}

function describeEntry({ item, place }: PlacedItem, direction: ReadableDirection, repair: NameRepair | null): NamedEntry {
  const conflict = findConflict(item, direction);
  return { id: item.id ?? null, version: item.version, place, title: item.title, conflict,
    // settling a conflict can change the line, so the edit waits for that
    work: { before: workText(item), after: repair === null || conflict !== null ? null : repairedLine(item, repair) } };
}

/** no entry of a document can be changed while a conflict over the whole of it is open */
function findConflict(item: ParsedListEntry, { conflicts, documentConflicts }: ReadableDirection): Remedy | null {
  const own = item.id === undefined ? undefined : conflicts.get(item.id);
  if (own !== undefined) return flagConflict(item, own).remedy;
  return documentConflicts === undefined ? null : flagDocumentConflict(documentConflicts).remedy;
}

/** the entry's `Work` as its bytes hold it, which can wrap or stand on several lines */
function workText({ bytes }: ParsedListEntry): string {
  const comments = [...bytes.matchAll(/<!--[\s\S]*?(?:-->|$)/gu)];
  return fieldLines(maskComments(bytes), ["Work"]).filter(({ written }) => written !== "").map(({ start, end }) => {
    for (const comment of comments) {
      if (comment.index >= end) break;
      if (comment.index >= start) end = Math.max(end, comment.index + comment[0].length);
    }
    return bytes.slice(start, end).trimEnd();
  }).join("\n");
}

function repairedLine({ work = [] }: ParsedListEntry, { takeOut, putIn }: NameRepair): string {
  return `- _Work:_ ${replaceName(work, takeOut, putIn).map(name => `\`${name}\``).join(", ")}`;
}

/** put a refusal in the command's own result */
export function refuseNameCheck({ code, condition, remedy, provenance }: { readonly code: string; readonly condition: string; readonly remedy: Remedy; readonly provenance?: unknown }): NameCheckResult {
  return { schemaVersion: 1, mode: "direction-check", state: "refused", code, reason: condition, remedy, ...provenance === undefined ? {} : { provenance } };
}

/** lay out what a name is or was, then each entry of the order that names it, or one line for why there is none to show
 * @param document - whose order the check looked in
 */
export function renderNameCheck({ answer, order }: Answered, document: DirectionDocument): string {
  const entries = order.kind !== "readable" ? [[renderOrder(order, { document })]]
    : order.entries.length === 0 ? [[`No entry of ${document === "personal" ? "your own" : "the project's"} order names \`${answer.name}\`.`]] : order.entries.map(entryLines);
  return [describeNameAnswer(answer), ...entries].map(lines => lines.join("\n")).join("\n\n");
}

function entryLines({ id, version, place, title, work: { before, after }, conflict }: NamedEntry): string[] {
  const comments = commentsIn(before);
  const replacement = after === null ? [] : (comments === undefined ? after : `${after} ${comments}`).split("\n");
  const under = [...after === null ? before.split("\n") : ["Change this:", ...before.split("\n"), "To this:", ...replacement],
    ...conflict === null ? [] : [`Settle its conflict before you edit it. ${conflict.text}`]];
  return [`${place}. ${title} · ${id ?? "no ID"} ${version}`, ...under.map(line => `   ${line}`)];
}

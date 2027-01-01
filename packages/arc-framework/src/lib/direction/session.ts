/** what a session's start shows of the person's own order and of the project's: the entry that its design unit serves, or, with
 * nothing in hand, the units that they put first and nothing recorded holds back */
import { z } from "zod";
import type { DirectionDocument } from "../inbox/direction-name.js";
import { validatePriority } from "../kernel/schema/vocabulary.js";
import { classifyProjectReadinessRecords, type ProjectReadinessRecord } from "../status/project-view.js";
import type { Store } from "../store/contract.js";
import type { RecordReference } from "../store/identity.js";
import type { ParsedListEntry } from "../store/kinds/entry-list.js";
import type { LifecycleEntry } from "../store/lifecycle-index.js";
import { selectStandingLifecycleEntries } from "../store/lifecycle-standing.js";
import { RemedySchema } from "../store/refusal.js";
import { deriveState } from "../work-unit/lifecycle-resolver.js";
import { describeFlag, flagConflict, flagDocumentConflict } from "./flags.js";
import { matchNames, readNames } from "./names.js";
import { readOrder, type PlacedItem } from "./order.js";
import { readDirection, type DirectionChoice, type DirectionRead } from "./read-direction.js";

/** the document that a line or a unit comes from */
const document = z.enum(["personal", "project"] satisfies DirectionDocument[]);
/** an entry's place among all the entries of its document, its title, and why it stands there */
const entry = { place: z.number().int().positive(), title: z.string(), reason: z.string().nullable() };
/** one line about one document: the first entry that names the session's unit, that no entry of the project's does, or why the
 * document cannot say. `others` counts the further entries that name the unit. */
export const DirectionLineSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("entry"), document, ...entry, entries: z.number().int().positive(), others: z.number().int().nonnegative() }),
  z.strictObject({ kind: z.literal("unnamed"), document, unit: z.string() }),
  z.strictObject({ kind: z.literal("failed"), document, condition: z.string(), remedy: RemedySchema }),
]);
/** one such line */
export type DirectionLine = z.infer<typeof DirectionLineSchema>;

/** a design unit to start on, by its current name, beside the first entry that names it */
const FirstUnitSchema = z.strictObject({ unit: z.string(), document, ...entry });
/** one such unit */
export type FirstUnit = z.infer<typeof FirstUnitSchema>;

/** the slot of both orders in a session's envelope, which a start with nothing to say of them leaves out. `lines` is about the
 * session's design unit or a document that cannot be read, and `first` is for a session with nothing in hand. in each, what
 * comes from the person's own order stands first. */
export const SessionDirectionSchema = z.strictObject({ lines: z.array(DirectionLineSchema), first: z.array(FirstUnitSchema) });
/** one such slot */
export type SessionDirection = z.infer<typeof SessionDirectionSchema>;

/** read what a session's start shows of the two orders. it reads each document and nothing else, and what one of them cannot
 * say leaves the other's part as it is.
 * @param store - the project's store
 * @param unit - the current name of the design unit that the session works on, or null for one with nothing in hand
 * @param setting - the person whose own order is read, null for none, and every design unit, when the start has already read
 *   a complete listing. without that no unit is put first.
 * @returns null when there is nothing to show
 */
export async function readSessionDirection(store: Pick<Store, "read">, unit: string | null,
  { identity, units = [] }: { readonly identity: string | null; readonly units?: readonly LifecycleEntry[] }): Promise<SessionDirection | null> {
  const choices: DirectionChoice[] = [...identity === null ? [] : [{ document: "personal" as const, identity }], { document: "project" }];
  const reads = await Promise.all(choices.map(async choice => ({ document: choice.document, read: await readDirection(store, choice) })));
  const lines = reads.flatMap(({ document, read }) => sessionLines(document, read, unit));
  const first = unit === null ? await findFirstReady(reads.flatMap(({ document, read }) => read.kind === "readable" ? [{ document, read }] : []), units) : [];
  return lines.length === 0 && first.length === 0 ? null : { lines, first };
}

function sessionLines(document: DirectionDocument, read: DirectionRead, unit: string | null): DirectionLine[] {
  if (read.kind === "absent") return [];
  if (read.kind === "unreadable") return [describeFailure(document, read)];
  const place = unit === null ? null : describeUnitPlace(document, read, unit);
  const conflicts = [...read.documentConflicts ?? [], ...read.list.entries.length === 0 ? [...read.conflicts.values()].flat() : []];
  if (conflicts.length === 0) return place === null ? [] : [place];
  const flag = flagDocumentConflict(conflicts);
  return [...place === null ? [] : [place], { kind: "failed", document, condition: describeFlag(flag), remedy: flag.remedy }];
}

/** say where a design unit stands in one order. an entry in conflict is passed over, and still counts as naming the unit.
 * @param document - whose order it is
 * @param read - the document as it was read
 * @param unit - the unit's current name
 * @returns null for a document that nobody has written or that holds no item, and for a person's own that does not name the
 *   unit, since that need not hold every one
 */
export function describeUnitPlace(document: DirectionDocument, read: DirectionRead, unit: string): DirectionLine | null {
  if (read.kind === "absent") return null;
  if (read.kind === "unreadable") return describeFailure(document, read);
  const order = readOrder(read.list), entries = order.flatMap(group => group.entries);
  if (order.length === 0) return null;
  const naming = entries.filter(({ item }) => item.work?.includes(unit)), first = naming.find(({ item }) => conflictsOf(item, read).length === 0);
  if (first !== undefined) return { kind: "entry", document, ...describeEntry(first), entries: entries.length, others: naming.length - 1 };
  const disputed = naming[0]?.item;
  if (disputed === undefined) return document === "personal" ? null : { kind: "unnamed", document, unit };
  // an offer to add the unit would repeat an entry that only waits to be settled
  return { kind: "failed", document, condition: `${document === "personal" ? "Your own" : "The project's"} order names \`${unit}\` only in an entry with an unsettled conflict.`,
    remedy: flagConflict(disputed, conflictsOf(disputed, read)).remedy };
}

function describeFailure(document: DirectionDocument, { reason, remedy }: Extract<DirectionRead, { kind: "unreadable" }>): DirectionLine {
  return { kind: "failed", document, condition: reason, remedy };
}

type ReadableDirection = Extract<DirectionRead, { kind: "readable" }>;

function conflictsOf({ id }: ParsedListEntry, { conflicts }: ReadableDirection): readonly RecordReference[] {
  return id === undefined ? [] : conflicts.get(id) ?? [];
}

function describeEntry({ place, item: { title, fields } }: PlacedItem): { place: number; title: string; reason: string | null } {
  return { place, title, reason: fields["Why here"] ?? null };
}

/** how many units the short list holds */
const FIRST_UNITS = 3;

/** find the units that the orders put first among those that are planned, not started and held by no recorded dependency. an
 * entry in conflict is passed over. a dependency that the listing lacks counts as unmet, so a unit can be missing here that
 * the project's view, which follows a name through a rename, shows as ready.
 * @param documents - the documents that were read, in the order in which they count
 * @param units - every design unit of the project, shipped ones included
 * @returns up to three in all, in the order of the documents and of each one's entries, each once with the first entry that
 *   names it
 */
export async function findFirstReady(documents: readonly { readonly document: DirectionDocument; readonly read: ReadableDirection }[], units: readonly LifecycleEntry[]): Promise<FirstUnit[]> {
  const settled = documents.flatMap(({ document, read }) => readOrder(read.list).flatMap(group => group.entries)
    .filter(({ item }) => conflictsOf(item, read).length === 0).map(placed => ({ document, ...placed })));
  const names = new Set(settled.flatMap(({ item }) => item.work ?? []));
  if (names.size === 0) return [];
  const standing = selectStandingLifecycleEntries(units, []), match = matchNames(standing);
  const candidates = [...names].filter(name => {
    const unit = match(name);
    return typeof unit !== "string" && unit.fields.pause === null && deriveState(unit) === "planned";
  });
  if (candidates.length === 0) return [];
  const { facts } = classifyProjectReadinessRecords({ records: standing.entries.map(readinessRecordOf) });
  // a task list says nothing about a unit that has not started
  const readings = await readNames(candidates, { standing, facts, readTaskCursor: () => Promise.resolve(null) });
  const found = new Map<string, FirstUnit>();
  for (const placed of settled) for (const unit of placed.item.work ?? []) {
    const reading = readings.get(unit);
    if (reading !== undefined && "state" in reading && reading.state.kind === "ready" && !found.has(unit)) found.set(unit, { unit, document: placed.document, ...describeEntry(placed) });
  }
  return [...found.values()].slice(0, FIRST_UNITS);
}

function readinessRecordOf({ reference, location, phase, fields }: LifecycleEntry): ProjectReadinessRecord {
  const source = { kind: "store", location } as const;
  return { slug: reference.owner.name, location, state: phase, priority: validatePriority(fields.priority), dependsOn: [...fields.dependsOn], source, sources: [source] };
}

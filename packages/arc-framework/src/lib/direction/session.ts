/** what a session's start shows of the project's order: the entry that its design unit serves, or, with nothing in hand, the
 * units that the order puts first and nothing recorded holds back */
import { z } from "zod";
import { validatePriority } from "../kernel/schema/vocabulary.js";
import { classifyProjectReadinessRecords, type ProjectReadinessRecord } from "../status/project-view.js";
import type { Store } from "../store/contract.js";
import type { RecordReference } from "../store/identity.js";
import type { ParsedListEntry } from "../store/kinds/entry-list.js";
import type { LifecycleEntry } from "../store/lifecycle-index.js";
import { selectStandingLifecycleEntries } from "../store/lifecycle-standing.js";
import { RemedySchema } from "../store/refusal.js";
import { flagConflict } from "./flags.js";
import { readNames } from "./names.js";
import { readOrder, type PlacedItem } from "./order.js";
import { readDirection, type DirectionRead } from "./read-direction.js";

/** the document that a line comes from */
const document = z.literal("project");
/** an entry's place among all the entries of its document, its title, and why it stands there */
const entry = { place: z.number().int().positive(), title: z.string(), reason: z.string().nullable() };
/** one line about one document: the first entry that names the session's unit, that no entry does, or why the document cannot
 * say. `others` counts the further entries that name the unit. */
export const DirectionLineSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("entry"), document, ...entry, entries: z.number().int().positive(), others: z.number().int().nonnegative() }),
  z.strictObject({ kind: z.literal("unnamed"), document, unit: z.string() }),
  z.strictObject({ kind: z.literal("failed"), document, condition: z.string(), remedy: RemedySchema }),
]);
/** one such line */
export type DirectionLine = z.infer<typeof DirectionLineSchema>;

/** a design unit to start on, by its current name, beside the first entry that names it */
const FirstUnitSchema = z.strictObject({ unit: z.string(), ...entry });
/** one such unit */
export type FirstUnit = z.infer<typeof FirstUnitSchema>;

/** the order's slot in a session's envelope, which a start with nothing to say of the order leaves out. `lines` is about the
 * session's design unit or a document that cannot be read, and `first` is for a session with nothing in hand. */
export const SessionDirectionSchema = z.strictObject({ lines: z.array(DirectionLineSchema), first: z.array(FirstUnitSchema) });
/** one such slot */
export type SessionDirection = z.infer<typeof SessionDirectionSchema>;

/** read what a session's start shows of the order. it reads the document and nothing else.
 * @param store - the project's store
 * @param unit - the current name of the design unit that the session works on, or null for one with nothing in hand
 * @param units - every design unit, when the start has already read a complete listing. without it no unit is put first.
 * @returns null when there is nothing to show
 */
export async function readSessionDirection(store: Pick<Store, "read">, unit: string | null,
  units: readonly LifecycleEntry[] = []): Promise<SessionDirection | null> {
  const read = await readDirection(store, { document: "project" });
  const line = unit !== null ? describeUnitPlace(read, unit) : read.kind === "unreadable" ? describeFailure(read) : null;
  const first = unit === null && read.kind === "readable" ? await findFirstReady(read, units) : [];
  return line === null && first.length === 0 ? null : { lines: line === null ? [] : [line], first };
}

/** say where a design unit stands in the order. an entry in conflict is passed over, and still counts as naming the unit.
 * @param read - the document as it was read
 * @param unit - the unit's current name
 * @returns null for a document that nobody has written, or that holds no item
 */
export function describeUnitPlace(read: DirectionRead, unit: string): DirectionLine | null {
  if (read.kind === "absent") return null;
  if (read.kind === "unreadable") return describeFailure(read);
  const order = readOrder(read.list), entries = order.flatMap(group => group.entries);
  if (order.length === 0) return null;
  const naming = entries.filter(({ item }) => item.work?.includes(unit)), first = naming.find(({ item }) => conflictsOf(item, read).length === 0);
  if (first !== undefined) return { kind: "entry", document: "project", ...describeEntry(first), entries: entries.length, others: naming.length - 1 };
  const disputed = naming[0]?.item;
  // an offer to add the unit would then repeat an entry that only waits to be settled
  return disputed === undefined ? { kind: "unnamed", document: "project", unit } : { kind: "failed", document: "project",
    condition: `The project's order names \`${unit}\` only in an entry with an unsettled conflict.`,
    remedy: flagConflict(disputed, conflictsOf(disputed, read)).remedy };
}

function describeFailure({ reason, remedy }: Extract<DirectionRead, { kind: "unreadable" }>): DirectionLine {
  return { kind: "failed", document: "project", condition: reason, remedy };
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

/** find the units that the order puts first among those that are planned, not started and held by no recorded dependency. an
 * entry in conflict is passed over. a dependency that the listing lacks counts as unmet, so a unit can be missing here that
 * the project's view, which follows a name through a rename, shows as ready.
 * @param read - the document
 * @param units - every design unit of the project, shipped ones included
 * @returns up to three, in the order, each once with the first entry that names it
 */
export async function findFirstReady(read: ReadableDirection, units: readonly LifecycleEntry[]): Promise<FirstUnit[]> {
  const settled = readOrder(read.list).flatMap(group => group.entries).filter(({ item }) => conflictsOf(item, read).length === 0);
  const standing = selectStandingLifecycleEntries(units, []), { facts } = classifyProjectReadinessRecords({ records: standing.entries.map(readinessRecordOf) });
  // a task list says nothing about a unit that has not started
  const readings = await readNames(settled.flatMap(({ item }) => item.work ?? []), { standing, facts, readTaskCursor: () => Promise.resolve(null) });
  const found = new Map<string, FirstUnit>();
  for (const placed of settled) for (const unit of placed.item.work ?? []) {
    const reading = readings.get(unit);
    if (reading !== undefined && "state" in reading && reading.state.kind === "ready" && !found.has(unit)) found.set(unit, { unit, ...describeEntry(placed) });
  }
  return [...found.values()].slice(0, FIRST_UNITS);
}

function readinessRecordOf({ reference, location, phase, fields }: LifecycleEntry): ProjectReadinessRecord {
  const source = { kind: "store", location } as const;
  return { slug: reference.owner.name, location, state: phase, priority: validatePriority(fields.priority), dependsOn: [...fields.dependsOn], source, sources: [source] };
}

/** what a session's start shows of the project's order: the entry that its design unit serves */
import { z } from "zod";
import type { Store } from "../store/contract.js";
import type { RecordReference } from "../store/identity.js";
import type { ParsedListEntry } from "../store/kinds/entry-list.js";
import { RemedySchema } from "../store/refusal.js";
import { flagConflict } from "./flags.js";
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

/** the order's slot in a session's envelope, which a start with nothing to say of the order leaves out */
export const SessionDirectionSchema = z.strictObject({ lines: z.array(DirectionLineSchema) });
/** one such slot */
export type SessionDirection = z.infer<typeof SessionDirectionSchema>;

/** read what a session's start shows of the order. it reads the document and nothing else.
 * @param store - the project's store
 * @param unit - the current name of the design unit that the session works on
 * @returns null when there is nothing to show
 */
export async function readSessionDirection(store: Pick<Store, "read">, unit: string): Promise<SessionDirection | null> {
  const line = describeUnitPlace(await readDirection(store, { document: "project" }), unit);
  return line === null ? null : { lines: [line] };
}

/** say where a design unit stands in the order. an entry in conflict is passed over, and still counts as naming the unit.
 * @param read - the document as it was read
 * @param unit - the unit's current name
 * @returns null for a document that nobody has written, or that holds no item
 */
export function describeUnitPlace(read: DirectionRead, unit: string): DirectionLine | null {
  if (read.kind === "absent") return null;
  if (read.kind === "unreadable") return { kind: "failed", document: "project", condition: read.reason, remedy: read.remedy };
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

type ReadableDirection = Extract<DirectionRead, { kind: "readable" }>;

function conflictsOf({ id }: ParsedListEntry, { conflicts }: ReadableDirection): readonly RecordReference[] {
  return id === undefined ? [] : conflicts.get(id) ?? [];
}

function describeEntry({ place, item: { title, fields } }: PlacedItem): { place: number; title: string; reason: string | null } {
  return { place, title, reason: fields["Why here"] ?? null };
}

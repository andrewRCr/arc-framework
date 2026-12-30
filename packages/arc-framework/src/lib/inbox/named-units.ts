/** the open work that entries name as their target: what each name fits today, and whether a design unit still takes work */
import { z } from "zod";
import { MetaPauseSchema } from "../active/meta-schema.js";
import { projectScopeWindow } from "../status/slug-position.js";
import { maskComments } from "../store/concurrency/entries.js";
import { targetNamedByLine } from "../store/kinds/entry-fields.js";
import type { OpenWorkItem } from "../store/open-work.js";
import { deriveState } from "../work-unit/lifecycle-resolver.js";
import { readOpenUnit, type OpenWorkReader } from "./entry-readings.js";
import { decodeErrand } from "./lists.js";
import type { OpenPartialErrand } from "./open-work.js";
import type { InboxOutcome, InboxRow, InboxWarning } from "./types.js";

/** an open item that a name fits, under the name it has now. `owner` is null when nothing records one, as for a cohort. */
const NamedItemSchema = z.strictObject({ type: z.enum(["work-unit", "cohort", "errand", "partial-errand"]), name: z.string().min(1),
  uid: z.string().optional(), owner: z.string().min(1).nullable(),
  /** a design unit's state, and whether it still takes work, judged from its record alone */
  state: z.enum(["nonexistent", "provisional", "planned", "planning", "active", "integrating", "parked", "shipped"]).optional(),
  scopeWindow: z.strictObject({ window: z.enum(["open", "gated", "closed"]).nullable(), basis: z.literal("lifecycle"), reason: z.string().min(1) }).optional(),
  /** the command that reads the window from the design unit's checkout, while only that can tell */
  ask: z.string().min(1).optional(),
  /** why its record could not be read, so that its owner, and a design unit's state, are not known */
  unread: z.string().min(1).optional() });
type NamedItem = z.infer<typeof NamedItemSchema>;

/** one name that entries give as their target, without `(planned)` or `(provisional)`. it is `not-open` when no open work
 * has it, and `unknown` when none does but some could not be read. */
export const NamedUnitSchema = z.strictObject({ name: z.string().min(1), entries: z.array(z.string()).min(1),
  state: z.enum(["open", "not-open", "unknown"]), items: z.array(NamedItemSchema) });
/** one such name */
export type NamedUnit = z.infer<typeof NamedUnitSchema>;

/** look up every design unit that entries name, reading the open work once and one record for each open item a name fits
 * @param rows - the entries; `TBD` names nothing, so it is never looked up
 * @param reader - the caller's reader of open work, which is not asked while no entry names anything
 * @returns each name once, in the order the entries give them, and a warning for open work that could not be read
 */
export async function readNamedUnits(rows: readonly Pick<InboxRow, "id" | "raw" | "fields">[], reader: OpenWorkReader): Promise<InboxOutcome<{ units: NamedUnit[]; warnings: InboxWarning[] }>> {
  const names = new Map<string, Set<string>>();
  // a target can wrap onto a line of its own, which only the entry's field shows, and an older entry can have several lines
  for (const { id, raw, fields } of rows) for (const line of [...fields.WU_Target === undefined ? [] : [`- _WU_Target:_ \`${fields.WU_Target}\``], ...maskComments(raw).split("\n")]) {
    const name = targetNamedByLine(line);
    if (name !== undefined) names.set(name, (names.get(name) ?? new Set()).add(id));
  }
  if (names.size === 0) return { status: "ok", result: { units: [], warnings: [] } };
  const work = await reader.openWork();
  if (work.status === "refused") return work;
  const { items, unread } = work.result;
  const units = await Promise.all([...names].map(async ([name, entries]): Promise<NamedUnit> => {
    const fitting = items.filter(item => item.name === name || item.type !== "partial-errand" && item.formerNames.some(former => former === name));
    return { name, entries: [...entries], state: fitting.length > 0 ? "open" : unread.length > 0 ? "unknown" : "not-open",
      items: await Promise.all(fitting.map(item => describeItem(item, reader))) };
  }));
  const warnings = unread.flatMap(item => item.family === "partial-errand" ? [] : [{ code: "open-work-unread",
    reason: `${item.refusal.condition} ${item.refusal.remedy.text} Open ${item.family === "cohort" ? "cohort" : "design unit or Errand"} ${item.uid} may have any of the names looked up.` }]);
  return { status: "ok", result: { units, warnings } };
}

async function describeItem(item: OpenWorkItem | OpenPartialErrand, reader: OpenWorkReader): Promise<NamedItem> {
  if (item.type === "partial-errand") return { type: item.type, name: item.name, owner: null };
  const named = { type: item.type, name: item.name, uid: item.uid };
  if (item.type === "cohort") return { ...named, owner: null };
  return { ...named, ...await (item.type === "errand" ? describeErrand(item, reader) : describeUnit(item, reader)) };
}

async function describeErrand(item: OpenWorkItem, reader: OpenWorkReader): Promise<Pick<NamedItem, "owner" | "unread">> {
  const record = await reader.record(item);
  if (record.status === "refused") return { owner: null, unread: `${record.refusal.condition} ${record.refusal.remedy.text}` };
  const errand = decodeErrand(record.result);
  return errand === null ? { owner: null, unread: `Errand ${item.name} has no readable identity.` } : { owner: errand.owner ?? null };
}

async function describeUnit(item: OpenWorkItem, reader: OpenWorkReader): Promise<Omit<NamedItem, "type" | "name" | "uid">> {
  const read = await readOpenUnit(item, reader);
  if (read.status === "unread") return { owner: null, unread: `${read.reason} ${read.remedy.text}` };
  const { unit } = read, state = deriveState({ phase: unit.phase, location: unit.location });
  const pause = unit.fields.pause === null ? undefined : MetaPauseSchema.parse(unit.fields.pause);
  const { window, reason } = projectScopeWindow(state, null, pause);
  return { owner: unit.fields.owner || null, state, scopeWindow: { window, basis: "lifecycle", reason },
    ...(state === "active" && pause === undefined ? { ask: `arc status ${item.name} --json` } : {}) };
}

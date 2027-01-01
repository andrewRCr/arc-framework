/** `arc direction`'s result: a whole order, the project's or the person's own, and whether a person should confirm it again */
import { z } from "zod";
import { localCalendarDate } from "../local-calendar-date.js";
import { readStoreProjectUnits } from "../status/store-project-input.js";
import type { Store } from "../store/contract.js";
import { RemedySchema, type Remedy } from "../store/refusal.js";
import { workOutEmptyDirection } from "./direction.js";
import { workOutRead } from "./project-direction.js";
import { readDirection, type DirectionChoice } from "./read-direction.js";
import { DirectionSchema, type Direction } from "./schema.js";

/** how many days a confirmation of the order holds */
const CONFIRMED_DAYS = 30;
const DAY_MS = 86_400_000;

/** whether the order is due for a person to confirm, and why: its date is 30 days old or more, a merge left it
 * `unconfirmed`, or it holds no date */
export const ConfirmationSchema = z.discriminatedUnion("due", [
  z.strictObject({ due: z.literal(false) }),
  z.strictObject({ due: z.literal(true), reason: z.enum(["age", "unconfirmed", "undated"]) }),
]);
/** one such answer */
export type Confirmation = z.infer<typeof ConfirmationSchema>;

const [AbsentSchema, , ReadableSchema] = DirectionSchema.options;
const head = { schemaVersion: z.literal(1), mode: z.literal("direction") };
/** the order as the project view's own result holds it, or why it could not be shown */
export const DirectionResultSchema = z.discriminatedUnion("state", [
  z.strictObject({ ...head, state: z.literal("read"), direction: z.discriminatedUnion("kind", [AbsentSchema, ReadableSchema]), confirmation: ConfirmationSchema }),
  z.strictObject({ ...head, state: z.literal("refused"), code: z.string(), reason: z.string(), remedy: RemedySchema, provenance: z.unknown().optional() }),
]);
/** one validated result */
export type DirectionResult = z.infer<typeof DirectionResultSchema>;

/** say whether an order is due to be confirmed, in whole days of the local calendar
 * @param direction - the order, which is never due while nobody has written one
 * @param today - the date on the local calendar, as YYYY-MM-DD
 */
export function judgeConfirmation(direction: Direction, today: string): Confirmation {
  if (direction.kind !== "readable") return { due: false };
  const { orderConfirmed: date } = direction;
  if (date === null) return { due: true, reason: "undated" };
  if (date === "unconfirmed") return { due: true, reason: "unconfirmed" };
  return (Date.parse(today) - Date.parse(date)) / DAY_MS >= CONFIRMED_DAYS ? { due: true, reason: "age" } : { due: false };
}

/** read a whole order. the units are listed only when it holds items.
 * @param choice - which document
 * @param input - the store, the checkout that asks, and the time
 */
export async function readDirectionResult(choice: DirectionChoice, { store, cwd, now }: { readonly store: Store; readonly cwd: string; readonly now: Date }): Promise<DirectionResult> {
  const read = await readDirection(store, choice);
  if (read.kind === "unreadable") return refuseDirection({ code: "direction-unreadable", condition: read.reason, remedy: read.remedy });
  const empty = read.kind === "readable" ? workOutEmptyDirection({ ...read, document: read.list }) : undefined;
  if (read.kind === "absent" || empty !== undefined) {
    return { schemaVersion: 1, mode: "direction", state: "read", direction: empty ?? { kind: "absent" }, confirmation: { due: false } };
  }
  const units = await readStoreProjectUnits({ cwd, store });
  if (units.status === "refused") return refuseDirection(units.refusal);
  const direction = await workOutRead(choice.document, read, { store, units: units.result, now });
  return DirectionResultSchema.parse({ schemaVersion: 1, mode: "direction", state: "read", direction, confirmation: judgeConfirmation(direction, localCalendarDate(now)) });
}

/** put a refusal in the command's own result */
export function refuseDirection({ code, condition, remedy, provenance }: { readonly code: string; readonly condition: string; readonly remedy: Remedy; readonly provenance?: unknown }): DirectionResult {
  return { schemaVersion: 1, mode: "direction", state: "refused", code, reason: condition, remedy, ...provenance === undefined ? {} : { provenance } };
}

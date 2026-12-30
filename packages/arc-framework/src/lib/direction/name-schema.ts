/** what the stored records show about a name on a `Work` line, and the answer ARC gives from it */
import { z } from "zod";
import { SlugSchema } from "../kernel/index.js";
import { StoredUidSchema } from "../store/identity.js";
import { RemedySchema } from "../store/refusal.js";

/** the name something has now, or had last, and its UID where the store keeps one */
const identity = { name: SlugSchema, uid: StoredUidSchema.optional() };

/** a design unit that is open or has shipped. one whose name is not the name looked up gave that name up in a rename. */
const UnitHolderSchema = z.strictObject({ is: z.literal("unit"), ...identity, state: z.enum(["open", "shipped"]),
  /** whether its own name on a `Work` line means this unit; another unit can have that name too */
  fits: z.boolean() });

/** a design unit that a split sent work to. `fits` is whether its name on a `Work` line surely means that unit. */
const SplitDestinationSchema = z.strictObject({ ...identity, origin: z.enum(["made-by-split", "existing"]), fits: z.boolean() });
/** one such unit */
export type SplitDestination = z.infer<typeof SplitDestinationSchema>;

const SplitHolderSchema = z.strictObject({ is: z.literal("split-unit"), ...identity, destinations: z.array(SplitDestinationSchema) });
/** `abandonedAt` is null when the record's history gives no date */
const AbandonedHolderSchema = z.strictObject({ is: z.literal("abandoned-unit"), ...identity, abandonedAt: z.iso.datetime().nullable() });
/** a design unit with a rename on record whose new name leads to no one unit */
const RenamedHolderSchema = z.strictObject({ is: z.literal("renamed-unit"), ...identity, renamedTo: SlugSchema });
/** a design unit that has the name, or had it, and whose record cannot be read */
const UnreadableHolderSchema = z.strictObject({ is: z.literal("unreadable-unit"), ...identity, condition: z.string().min(1), remedy: RemedySchema });
const CohortHolderSchema = z.strictObject({ is: z.literal("cohort"), ...identity, state: z.enum(["open", "closed"]), units: z.array(z.strictObject(identity)) });
const ErrandHolderSchema = z.strictObject({ is: z.literal("errand"), ...identity, state: z.enum(["open", "ended"]) });

const NameHolderSchema = z.discriminatedUnion("is", [UnitHolderSchema, SplitHolderSchema, AbandonedHolderSchema, RenamedHolderSchema,
  UnreadableHolderSchema, CohortHolderSchema, ErrandHolderSchema]);
/** something that has a name or once had it */
export type NameHolder = z.infer<typeof NameHolderSchema>;

/** a record that might change the answer and that this clone lacks or cannot read */
const RecordGapSchema = z.strictObject({ condition: z.string().min(1), remedy: RemedySchema });
/** one such record */
export type RecordGap = z.infer<typeof RecordGapSchema>;

/** everything the records show about one name */
export interface NameRecords {
  readonly name: z.infer<typeof SlugSchema>;
  readonly holders: readonly NameHolder[];
  readonly gaps: readonly RecordGap[];
}

/** the edit to a `Work` line: the name to take out, and the names to put in its place in this order */
const NameRepairSchema = z.strictObject({ takeOut: SlugSchema, putIn: z.array(SlugSchema).min(1) });
/** one such edit */
export type NameRepair = z.infer<typeof NameRepairSchema>;

const asked = { name: SlugSchema, gaps: z.array(RecordGapSchema) };
const repairable = { ...asked, repair: NameRepairSchema.nullable() }, settled = { ...asked, repair: z.null() };
/**
 * what ARC says about a name, and the edit that repairs it when the records give exactly one answer
 *
 * `one-unit` is a name that means one design unit as it stands, so it needs no repair, and `undecided` is every case in
 * which the records show more than one thing or lead nowhere.
 */
export const NameAnswerSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("former-name"), ...repairable, unit: UnitHolderSchema }),
  z.strictObject({ kind: z.literal("split"), ...repairable, unit: SplitHolderSchema }),
  z.strictObject({ kind: z.literal("abandoned"), ...settled, unit: AbandonedHolderSchema }),
  z.strictObject({ kind: z.literal("cohort"), ...settled, cohort: CohortHolderSchema }),
  z.strictObject({ kind: z.literal("errand"), ...settled, errand: ErrandHolderSchema }),
  z.strictObject({ kind: z.literal("several-open"), ...settled, units: z.array(UnitHolderSchema).min(2), others: z.array(NameHolderSchema) }),
  z.strictObject({ kind: z.literal("unreadable"), ...settled, unit: UnreadableHolderSchema }),
  z.strictObject({ kind: z.literal("unknown"), ...settled }),
  z.strictObject({ kind: z.literal("one-unit"), ...settled, unit: UnitHolderSchema, others: z.array(NameHolderSchema) }),
  z.strictObject({ kind: z.literal("undecided"), ...settled, holders: z.array(NameHolderSchema).min(1) }),
]);
/** one such answer */
export type NameAnswer = z.infer<typeof NameAnswerSchema>;

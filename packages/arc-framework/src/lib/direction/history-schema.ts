/** what the history of a direction document says: each version that changed something, with every change it made */
import { z } from "zod";
import { EntryIdSchema } from "../store/identity.js";
import { CommitShaSchema } from "../store/links.js";
import { RemedySchema } from "../store/refusal.js";
import { RemovalKindSchema } from "../store/removal-record.js";

const NamedItemSchema = z.strictObject({ id: EntryIdSchema, title: z.string() });
/** an item under the title it had at that version */
const ChangedItemSchema = NamedItemSchema.extend({ role: z.enum(["outcome", "entry"]) });
/** one such item */
export type ChangedItem = z.infer<typeof ChangedItemSchema>;

/** where an item stood: its number among the outcomes, or among all of the document's entries, both from 1 */
const ItemPlaceSchema = z.strictObject({ number: z.number().int().positive(),
  group: z.enum(["outcomes", "under-outcome", "above-outcomes", "last-list"]),
  /** the outcome that an entry stood under, when it stood under one */
  outcome: NamedItemSchema.nullable(),
  /** the item before it in its group, or null when it came first there */
  follows: NamedItemSchema.nullable() });
/** one such place */
export type ItemPlace = z.infer<typeof ItemPlaceSchema>;

const item = { item: ChangedItemSchema };
/** one change that a version made, with the text before and after. a field that an item does not hold is null. */
export const DirectionChangeSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("added"), ...item, to: ItemPlaceSchema, after: z.string() }),
  /** `removal` is what a removal by command recorded, and null when the item was deleted in the file */
  z.strictObject({ kind: z.literal("removed"), ...item, from: ItemPlaceSchema, before: z.string(),
    removal: z.strictObject({ kind: RemovalKindSchema, reason: z.string() }).nullable() }),
  z.strictObject({ kind: z.literal("moved"), ...item, from: ItemPlaceSchema, to: ItemPlaceSchema }),
  z.strictObject({ kind: z.literal("title"), ...item, before: z.string(), after: z.string() }),
  z.strictObject({ kind: z.literal("field"), ...item, field: z.string().min(1), before: z.string().nullable(), after: z.string().nullable() }),
  /** what stands under an item beside its fields, or all of its text when it changed in its form alone */
  z.strictObject({ kind: z.literal("text"), ...item, before: z.string(), after: z.string() }),
  /** the document's own text: what stands above the first item, and the last list's own */
  z.strictObject({ kind: z.literal("document"), before: z.string(), after: z.string() }),
]);
/** one such change */
export type DirectionChange = z.infer<typeof DirectionChangeSchema>;

const saved = { commit: CommitShaSchema, author: z.string().min(1), date: z.iso.datetime() };
/** a version that changed something, known by its commit, under the person who made it and the time by that person's clock */
export const DirectionVersionSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("changed"), ...saved, changes: z.array(DirectionChangeSchema).min(1),
    /** set when the version it was made from cannot be read. it is compared with the last one before that can be, so what the
     * versions between changed is among its changes. */
    pastUnreadable: z.literal(true).optional() }),
  z.strictObject({ kind: z.literal("unreadable"), ...saved, reason: z.string().min(1) }),
]);
/** one such version */
export type DirectionVersion = z.infer<typeof DirectionVersionSchema>;

const head = { schemaVersion: z.literal(1), mode: z.literal("direction-history") };
/** the versions newest first, of the whole document or of the one item that `id` names, or why there is nothing to show */
export const DirectionHistoryResultSchema = z.discriminatedUnion("state", [
  z.strictObject({ ...head, state: z.literal("read"), id: EntryIdSchema.nullable(), versions: z.array(DirectionVersionSchema) }),
  z.strictObject({ ...head, state: z.literal("refused"), code: z.string(), reason: z.string(), remedy: RemedySchema, provenance: z.unknown().optional() }),
]);
/** one validated result */
export type DirectionHistoryResult = z.infer<typeof DirectionHistoryResultSchema>;

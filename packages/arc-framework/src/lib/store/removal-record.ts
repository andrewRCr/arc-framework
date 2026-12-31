/** what a write records about each list entry it removes */

import { z } from "zod";
import { EntryIdSchema, RecordReferenceSchema } from "./identity.js";

const LIST_KINDS: ReadonlySet<string> = new Set(["personal/inbox", "project-inbox/inbox", "work-item/inbound", "work-item/description",
  "project-vector/direction", "user-vector/direction"]);
const EntryListReferenceSchema = RecordReferenceSchema.refine(({ kind }) => LIST_KINDS.has(kind), "Expected a record that holds list entries");

/** why an entry left its list: decided against, moved into other work, covered by another entry, or already resolved */
export const RemovalKindSchema = z.enum(["declined", "folded", "duplicate", "done"]);

/** the reason a removal gives: one line that says something, in at most 300 characters */
export const RemovalReasonSchema = z.string()
  .regex(/\S/u, "Expected a reason")
  .regex(/^[^\n\v\f\r\u0085\u2028\u2029]*$/u, "Expected a reason on one line")
  // the unicode flag counts code points, so a character of two code units counts once
  .regex(/^.{0,300}$/su, "Expected a reason of at most 300 characters");

/** one removed entry, with the entry that stays in its place if there is one */
export const RemovalRecordSchema = z.strictObject({
  list: EntryListReferenceSchema,
  id: EntryIdSchema,
  title: z.string(),
  kind: RemovalKindSchema,
  reason: RemovalReasonSchema,
  kept: z.strictObject({ list: EntryListReferenceSchema, id: EntryIdSchema }).optional(),
  /** absent when the entry itself does not say */
  capturedBy: z.string().min(1).optional(),
  removedBy: z.string().min(1),
});
/** a validated removal record */
export type RemovalRecord = z.infer<typeof RemovalRecordSchema>;

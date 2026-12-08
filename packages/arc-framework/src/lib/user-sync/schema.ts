/** Runtime schemas for cross-work-unit entries and parse outcomes. */

import { z } from "zod";

/** Strict cross-work-unit entry preserved for identity merge and reconstruction. */
export const CrossWuEntrySchema = z.strictObject({
  section: z.enum(["Memories", "Errand", "Work Unit"]),
  key: z.string().min(1),
  raw: z.string().min(1),
});

/** Strict no-throw parse outcome for one cross-work-unit entry block. */
export const CrossWuEntryParseSchema = z.discriminatedUnion("ok", [
  z.strictObject({ ok: z.literal(true), entry: CrossWuEntrySchema }),
  z.strictObject({ ok: z.literal(false), reason: z.string().min(1) }),
]);

/** Cross-work-unit entry preserved for identity merge and reconstruction. */
export type CrossWuEntry = z.infer<typeof CrossWuEntrySchema>;
/** No-throw parse outcome for one cross-work-unit entry block. */
export type EntryParse = z.infer<typeof CrossWuEntryParseSchema>;

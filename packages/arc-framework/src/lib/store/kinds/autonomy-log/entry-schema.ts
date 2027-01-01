/** what each type of entry in an autonomy log holds */
import { z } from "zod";
import { LandedCloseSchema, MergeByGenerationSchema, MergeByWordSchema, MergeWordSchema } from "./merge-entries.js";

/** the schema of each type of entry this build knows. each is strict, so an entry from a newer build is never half read. */
export const AUTONOMY_ENTRY_SCHEMAS = {
  "merge-word": MergeWordSchema, act: z.union([MergeByGenerationSchema, MergeByWordSchema]), close: LandedCloseSchema,
} as const;
/** a type of entry this build knows */
export type AutonomyEntryType = keyof typeof AUTONOMY_ENTRY_SCHEMAS;
/** one entry's object */
export type AutonomyEntry = z.infer<(typeof AUTONOMY_ENTRY_SCHEMAS)[AutonomyEntryType]>;

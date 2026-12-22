/** look and finding identities that establish a coded cause's recurrence or material trend */
import { z } from "zod";
import { DispositionCauseSchema } from "./disposition-records.js";
import { ReviewFindingIdentitySchema } from "./finding-records.js";

const CauseLookSchema = z.strictObject({
  producerId: z.string().min(1),
  findingIds: z.array(ReviewFindingIdentitySchema).min(1),
});

export const ReviewCauseRecurrenceSchema = z.strictObject({
  cause: DispositionCauseSchema,
  looks: z.tuple([CauseLookSchema, CauseLookSchema, CauseLookSchema]),
});
export const ReviewMaterialCauseSchema = z.strictObject({
  cause: DispositionCauseSchema,
  looks: z.array(CauseLookSchema).min(1),
});
export type ReviewCauseRecurrence = z.infer<typeof ReviewCauseRecurrenceSchema>;
export type ReviewMaterialCause = z.infer<typeof ReviewMaterialCauseSchema>;

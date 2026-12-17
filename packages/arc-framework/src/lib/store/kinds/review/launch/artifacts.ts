/** versions of the exact design and task text given to a review */
import { z } from "zod";
import { RecordVersionSchema } from "../../../identity.js";

export const ReviewLaunchArtifactsSchema = z.strictObject({
  design: z.union([
    z.tuple([z.strictObject({ part: z.literal("spec"), version: RecordVersionSchema })]),
    z.tuple([
      z.strictObject({ part: z.literal("prd"), version: RecordVersionSchema }),
      z.strictObject({ part: z.literal("rfc"), version: RecordVersionSchema }),
    ]),
  ]),
  taskList: RecordVersionSchema,
});
export type ReviewLaunchArtifacts = z.infer<typeof ReviewLaunchArtifactsSchema>;

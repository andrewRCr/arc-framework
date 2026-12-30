/** the exact design text a launch bound, as a fresh local reader's brief carries it */
import { z } from "zod";
import { RecordVersionSchema } from "../../../lib/store/identity.js";

const part = <Part extends "spec" | "prd" | "rfc">(name: Part) =>
  z.strictObject({ part: z.literal(name), version: RecordVersionSchema, content: z.string() });

export const ReviewLaunchDesignSchema = z.union([
  z.tuple([part("spec")]),
  z.tuple([part("prd"), part("rfc")]),
]);
export type ReviewLaunchDesign = z.infer<typeof ReviewLaunchDesignSchema>;

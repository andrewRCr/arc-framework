/** the identity and entry version carried by an Errand offer */
import { z } from "zod";
import { LocusAbsolutePathSchema, LocusOpaqueTextSchema } from "../locus/schema/limits.js";
import { InboxRowSchema } from "./types.js";

/** one offered Errand entry, with its version when the state store provides it */
export const ErrandOfferSchema = z.strictObject({
  kind: z.literal("errand"),
  key: LocusOpaqueTextSchema,
  parentCheckoutPath: LocusAbsolutePathSchema.nullable(),
  version: InboxRowSchema.shape.version.optional(),
});

/** one version-aware offer, also used for offers from checkout files that supply a key alone */
export type ErrandOffer = z.infer<typeof ErrandOfferSchema>;

/** print the offer's version beside its key when available */
export function formatErrandOffer({ key, version }: Pick<ErrandOffer, "key" | "version">): string {
  return version === undefined ? key : `${key} (version ${version})`;
}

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
  /** the person's records hold an approval of this entry. whether it can still be used is for the open to say */
  approved: z.literal(true).optional(),
});

/** one version-aware offer, also used for offers from checkout files that supply a key alone */
export type ErrandOffer = z.infer<typeof ErrandOfferSchema>;

/** print the offer's version beside its key when available */
export function formatErrandOffer({ key, version }: Pick<ErrandOffer, "key" | "version">): string {
  return version === undefined ? key : `${key} (version ${version})`;
}

/** say what the queue offers next, and where that has an approval, how it is started with nobody asked */
export function describeNextOffer(offer: ErrandOffer): string {
  const said = `Next queued Errand: ${formatErrandOffer(offer)}.`, { key, version, approved } = offer;
  return approved === undefined || version === undefined ? said : `${said} It has the person's approval for a run. Check the entry as before any start, and then start it with no ask, under a slug you choose: `
    + `\`arc errand open <slug> --from-inbox ${key} --expected-version ${version} --from-offer --on-approval --json\`. That open says whether the approval can still be used. Where it can't, nothing is opened and the result asks.`;
}

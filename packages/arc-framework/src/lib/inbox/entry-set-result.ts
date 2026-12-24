/** what became of each entry that a request names, in the one shape every command that takes several entries prints */
import { z } from "zod";
import { RemedySchema } from "../store/refusal.js";
import { RoutingListSchema } from "../store/kinds/routing-receipt.js";
import type { EntryName, EntryRefusal } from "./left-entry.js";
import { InboxRowSchema } from "./types.js";

/** a refusal as results print it: of a whole request, or of one entry in it */
const REFUSAL = { code: z.string(), reason: z.string(), remedy: RemedySchema, foundVersion: z.string().optional(),
  home: RoutingListSchema.optional(), errand: z.string().optional(), provenance: z.unknown().optional() };

/** the entry a line of a set's result is about, by its ID and its list as the request named it */
export const NamedEntrySchema = z.strictObject({ id: InboxRowSchema.shape.id, list: z.string() });
/** an entry that was left as it is, and why */
export const LeftEntryResultSchema = NamedEntrySchema.extend({ outcome: z.literal("left"), ...REFUSAL });
/** an entry that was left, as results print it */
export type LeftEntryResult = z.infer<typeof LeftEntryResultSchema>;
/** the refusal of a request that wrote nothing, for a result whose mode the command adds */
export const RefusedRequestSchema = z.strictObject({ schemaVersion: z.literal(1), state: z.literal("refused"), ...REFUSAL });
/** a refused request's result, before its mode */
export type RefusedRequest = z.infer<typeof RefusedRequestSchema>;

/** render one entry that was left
 * @param entry - the entry as the request names it
 * @param refusal - why it was left
 */
export function leftEntryResult({ id, list }: EntryName, refusal: EntryRefusal): LeftEntryResult {
  return { id, list, outcome: "left", ...refusalFields(refusal) };
}

/** render the refusal of a whole request
 * @param refusal - what stopped it
 */
export function refusedRequest(refusal: EntryRefusal): RefusedRequest {
  return { schemaVersion: 1, state: "refused", ...refusalFields(refusal) };
}

function refusalFields({ code, condition, remedy, foundVersion, home, errand, provenance }: EntryRefusal) {
  return { code, reason: condition, remedy, ...(foundVersion === undefined ? {} : { foundVersion }), ...(home === undefined ? {} : { home }),
    ...(errand === undefined ? {} : { errand }), ...(provenance === undefined ? {} : { provenance }) };
}

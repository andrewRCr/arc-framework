/** what the result of an open says of the approval that its entry had, also where the open opened nothing for it */
import { z } from "zod";
import { EntryIdSchema } from "../store/identity.js";
import { GrantSummarySchema, RunQuestionSchema } from "./set-result.js";
import type { raiseErrandGrant } from "./raise.js";
import { AUTONOMY_COORDINATES } from "./terms.js";

const text = z.string().min(1);
const because = z.enum(["setting", "another-identity", "left-queue", "in-conflict", "unreadable", "changed"]);
/** why an approval gave its Errand no grant: a setting forbids a run, or the approval does not stand as the person gave it */
export type UnusedCause = z.infer<typeof because>;
/** an approval that gave no run. where the Errand opened, it has no grant and keeps the stops it has without one. where nobody was
 * asked about the start, nothing opened and the approval stands as it was */
export const UnusedApprovalSchema = z.strictObject({ state: z.literal("not-used"), entry: EntryIdSchema, because,
  /** each term that is not as it was when the person answered */
  changed: z.array(z.enum(AUTONOMY_COORDINATES)),
  /** why, for the person, whole and unchanged. it goes above the question */
  report: text,
  /** the question for the Errand as it is open now, or for the entry where none opened. null where a yes could give no run */
  question: RunQuestionSchema.nullable() });
/** what became of the approval of an entry whose Errand opened. either way the entry's own grant is gone */
export const StartApprovalSchema = z.discriminatedUnion("state", [
  /** the Errand has the grant that the entry had, and runs under it */
  z.strictObject({ state: z.literal("moved"), entry: EntryIdSchema, grant: GrantSummarySchema }),
  UnusedApprovalSchema,
]);

/** a question about a run as it was composed, for an open Errand or for queue entries */
export type AskedRun = Pick<Extract<Awaited<ReturnType<typeof raiseErrandGrant>>, { outcome: "confirmation-required" }>, "confirmation" | "preflight">;
/** the question as a result holds it */
export function questionOf({ confirmation, preflight: { commands, unusable, text: advice } }: AskedRun): z.infer<typeof RunQuestionSchema> {
  return { confirmation: { ...confirmation }, preflight: { commands: [...commands], unusable: [...unusable], text: advice } };
}

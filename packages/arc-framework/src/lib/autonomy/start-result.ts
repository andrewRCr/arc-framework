/** what the result of an open says of the approval that its entry had */
import { z } from "zod";
import { EntryIdSchema } from "../store/identity.js";
import { GrantSummarySchema, RunQuestionSchema } from "./set-result.js";
import { AUTONOMY_COORDINATES } from "./terms.js";

const text = z.string().min(1);
const because = z.enum(["setting", "another-identity", "left-queue", "in-conflict", "unreadable", "changed"]);
/** why an approval gave its Errand no grant: a setting forbids a run, or the approval does not stand as the person gave it */
export type UnusedCause = z.infer<typeof because>;
/** what became of the approval. either way the entry's own grant is gone */
export const StartApprovalSchema = z.discriminatedUnion("state", [
  /** the Errand has the grant that the entry had, and runs under it */
  z.strictObject({ state: z.literal("moved"), entry: EntryIdSchema, grant: GrantSummarySchema }),
  /** the Errand has no grant, and keeps the stops it has without one */
  z.strictObject({ state: z.literal("not-used"), entry: EntryIdSchema, because,
    /** each term that is not as it was when the person answered */
    changed: z.array(z.enum(AUTONOMY_COORDINATES)),
    /** why, for the person, whole and unchanged. it goes above the question */
    report: text,
    /** the question for the Errand as it is open now, or null where a yes could give it no run */
    question: RunQuestionSchema.nullable() }),
]);

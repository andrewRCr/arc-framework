/** the result of `arc autonomy set`, in the envelope the Errand commands return */
import { z } from "zod";
import { ErrandTerminalGenerationSchema, ErrandTerminalSubjectSchema } from "../errand/terminal-result.js";
import { CanonicalDigestSchema } from "../kernel/index.js";
import { LocusAbsolutePathSchema } from "../locus/schema/index.js";
import { EntryIdSchema } from "../store/identity.js";
import { AutonomyGrantSchema } from "../store/kinds/autonomy/index.js";
import { RemedySchema } from "../store/refusal.js";

const text = z.string().min(1), count = z.number().int().nonnegative();
const envelope = { operation: z.literal("autonomy-set"), recommendedPromptText: text };
// the checkout's Errand, by the same names as an Errand command's result: `generation` is its claim's and not the grant's
const errand = { ...envelope, subject: ErrandTerminalSubjectSchema, checkoutPath: LocusAbsolutePathSchema, generation: ErrandTerminalGenerationSchema };
const anyErrand = { ...envelope, subject: errand.subject.nullable(), checkoutPath: errand.checkoutPath.nullable(), generation: errand.generation.nullable() };
const { id, level, clone, generation, spanStart } = AutonomyGrantSchema.shape;

/** one result of asking for a run: given, asked about, refused, or failed */
export const AutonomySetResultSchema = z.discriminatedUnion("outcome", [
  z.strictObject({ outcome: z.literal("applied"), ...errand, grant: z.strictObject({ id, level, clone, generation, spanStart }),
    /** the grant this one ended */
    replaced: EntryIdSchema.nullable(),
    /** what the Errand still owes an answer to, which no grant settles */
    owed: z.strictObject({ stops: count, decisions: count }) }),
  z.strictObject({ outcome: z.literal("confirmation-required"), ...errand, because: z.enum(["not-answered", "text-changed", "records-changed"]), destructiveEffect: text,
    /** what the person answers, whole, and the ID that names it */
    confirmation: z.strictObject({ id: CanonicalDigestSchema, text }),
    /** advice beside the question, which the ID does not cover */
    preflight: z.strictObject({ commands: z.array(text), unusable: z.array(z.strictObject({ setting: text, cause: z.enum(["invalid", "empty", "unreadable"]), reason: text })), text }) }),
  z.strictObject({ outcome: z.literal("refused"), ...anyErrand, reason: text, condition: text, remedy: RemedySchema }),
  z.strictObject({ outcome: z.literal("error"), ...anyErrand,
    error: z.strictObject({ code: z.enum(["locus.autonomy-set.input", "locus.autonomy-set.identity", "locus.autonomy-set.handler"]), message: text }) }),
]);
/** one result of `arc autonomy set` */
export type AutonomySetResult = z.infer<typeof AutonomySetResultSchema>;

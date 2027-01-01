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

const grant = z.strictObject({ id, level, clone, generation, spanStart });
const ids = z.array(EntryIdSchema);
/** what the Errand still owes an answer to, which no grant settles and no end takes away */
const owed = z.strictObject({ stops: count, decisions: count,
  /** how many entries of the log this build can't read, any of which can hold more */
  unread: count });
const applied = { outcome: z.literal("applied"), ...errand, owed };

/** one result of `arc autonomy set`: done, asked about, nothing to do, refused, or failed */
export const AutonomySetResultSchema = z.union([
  z.discriminatedUnion("change", [
    z.strictObject({ change: z.literal("given"), ...applied, grant, /** the grant this one ended */ replaced: EntryIdSchema.nullable() }),
    z.strictObject({ change: z.literal("moved"), ...applied, grant, replaced: EntryIdSchema, /** the clone that had the run */ from: clone }),
    z.strictObject({ change: z.literal("resumed"), ...applied, grant, /** the suspensions and the stops that this answered */ answered: z.strictObject({ suspensions: ids, stops: ids }) }),
    z.strictObject({ change: z.literal("ended"), ...applied, /** each grant that ended */ grants: ids.min(1), /** the clone that had the run, and whether it is this one */ run: z.strictObject({ clone, here: z.boolean() }) }),
  ]),
  z.discriminatedUnion("outcome", [
    /** an end where no grant stands */
    z.strictObject({ outcome: z.literal("idempotent"), ...errand, owed }),
    z.strictObject({ outcome: z.literal("confirmation-required"), ...errand, because: z.enum(["not-answered", "text-changed", "records-changed"]), destructiveEffect: text,
      /** what the person answers, whole, and the ID that names it */
      confirmation: z.strictObject({ id: CanonicalDigestSchema, text }),
      /** advice beside the question, which the ID does not cover */
      preflight: z.strictObject({ commands: z.array(text), unusable: z.array(z.strictObject({ setting: text, cause: z.enum(["invalid", "empty", "unreadable"]), reason: text })), text }) }),
    z.strictObject({ outcome: z.literal("refused"), ...anyErrand, reason: text, condition: text, remedy: RemedySchema }),
    z.strictObject({ outcome: z.literal("error"), ...anyErrand,
      error: z.strictObject({ code: z.enum(["locus.autonomy-set.input", "locus.autonomy-set.identity", "locus.autonomy-set.handler"]), message: text }) }),
  ]),
]);
/** one result of `arc autonomy set` */
export type AutonomySetResult = z.infer<typeof AutonomySetResultSchema>;

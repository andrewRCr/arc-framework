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

/** the parts of an Errand's grant that a result names */
export const GrantSummarySchema = z.strictObject({ id, level, clone, generation, spanStart });
const grant = GrantSummarySchema;
const ids = z.array(EntryIdSchema);
/** what the Errand still owes an answer to, which no grant settles and no end takes away */
const owed = z.strictObject({ stops: count, decisions: count,
  /** how many entries of the log this build can't read, any of which can hold more */
  unread: count });
const applied = { outcome: z.literal("applied"), ...errand, owed };
/** a question about a run, wherever it is put */
export const RunQuestionSchema = z.strictObject({
  /** what the person answers, whole, and the ID that names it */
  confirmation: z.strictObject({ id: CanonicalDigestSchema, text }),
  /** advice beside the question, which the ID does not cover */
  preflight: z.strictObject({ commands: z.array(text), unusable: z.array(z.strictObject({ setting: text, cause: z.enum(["invalid", "empty", "unreadable"]), reason: text })), text }) });
const question = { outcome: z.literal("confirmation-required"), because: z.enum(["not-answered", "text-changed", "records-changed"]), destructiveEffect: text, ...RunQuestionSchema.shape };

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
    z.strictObject({ ...question, ...errand }),
    z.strictObject({ outcome: z.literal("refused"), ...anyErrand, reason: text, condition: text, remedy: RemedySchema }),
    z.strictObject({ outcome: z.literal("error"), ...anyErrand,
      error: z.strictObject({ code: z.enum(["locus.autonomy-set.input", "locus.autonomy-set.identity", "locus.autonomy-set.handler"]), message: text }) }),
  ]),
]);
/** one result of `arc autonomy set` */
export type AutonomySetResult = z.infer<typeof AutonomySetResultSchema>;

// no Errand is open for an entry that waits in the queue, whichever checkout asks
const queued = { ...envelope, subject: z.null(), checkoutPath: z.null(), generation: z.null() };
/** one result of `arc autonomy set --entries` that was not refused and did not fail, which are as above */
export const AutonomyEntriesResultSchema = z.discriminatedUnion("outcome", [
  z.discriminatedUnion("change", [
    z.strictObject({ outcome: z.literal("applied"), change: z.literal("approved"), ...queued, /** one for each entry, in the order they were named */
      grants: z.array(z.strictObject({ entry: EntryIdSchema, /** the version of it that was approved */ version: text, id, level })).min(1),
      /** the entries whose earlier approval, or clash over one, this replaced */ replaced: ids }),
    z.strictObject({ outcome: z.literal("applied"), change: z.literal("withdrawn"), ...queued, /** the entries whose approval is gone. a queued one keeps its place */ withdrawn: ids.min(1), /** those that had none */ without: ids }),
  ]),
  /** nothing to take back */
  z.strictObject({ outcome: z.literal("idempotent"), ...queued, without: ids.min(1) }),
  z.strictObject({ ...question, ...queued, /** in the order asked about, which the answer keeps */ entries: ids.min(1), /** those with an approval that a yes replaces */ replaces: ids }),
]);
/** one result of `arc autonomy set --entries` */
export type AutonomyEntriesResult = z.infer<typeof AutonomyEntriesResultSchema>;

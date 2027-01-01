/** the results of the commands that write and show a run's log, which keep what a person is shown apart from what the session does next */
import { z } from "zod";
import { ErrandTerminalGenerationSchema, ErrandTerminalSubjectSchema } from "../errand/terminal-result.js";
import { SlugSchema } from "../kernel/index.js";
import { LocusAbsolutePathSchema } from "../locus/schema/index.js";
import { EntryIdSchema, StoredUidSchema } from "../store/identity.js";
import { AutonomyGrantSchema } from "../store/kinds/autonomy/index.js";
import { RemedySchema } from "../store/refusal.js";

const text = z.string().min(1);
const stage = <Operation extends string>(operation: Operation) => z.enum([`locus.${operation}.input`, `locus.${operation}.identity`, `locus.${operation}.handler`]);
/** the checkout's Errand, by the same names as an Errand command's result: `generation` is its claim's and not the grant's */
export const anErrand = { subject: ErrandTerminalSubjectSchema, checkoutPath: LocusAbsolutePathSchema, generation: ErrandTerminalGenerationSchema };
const anyErrand = { subject: anErrand.subject.nullable(), checkoutPath: anErrand.checkoutPath.nullable(), generation: anErrand.generation.nullable() };

const choice = z.enum(["go-on", "approve", "confirm", "reverse", "resume", "end"]);
const offered = z.array(z.strictObject({ choice, command: z.array(text).min(1) }));
/** what waits for a person's word, each with the command for every answer it takes */
export const WaitingSchema = z.array(z.strictObject({ entry: EntryIdSchema, about: text, recommendation: text.optional(), answers: offered }));

/** what the session does next. it is never shown to the person */
const ContinuationSchema = z.strictObject({ text, waiting: WaitingSchema,
  /** the generation an act can run under now, or null where nothing is released */
  grantGeneration: EntryIdSchema.nullable() });
/** what was written to the log and the grant. it is never shown to the person */
export const RecordedSchema = z.strictObject({ entries: z.array(z.strictObject({ id: EntryIdSchema, type: text, kind: text })).min(1),
  grant: z.strictObject({ id: EntryIdSchema, generation: EntryIdSchema }).nullable() });

/** the members of a refusal, beside the operation that was refused */
export const refusalShape = { outcome: z.literal("refused"), ...anyErrand, reason: text, condition: text, remedy: RemedySchema };
/** the form of a failure that is no refusal: input that can't be read, no identity, or something that was thrown */
export const errorShape = <Operation extends string>(operation: Operation) =>
  z.strictObject({ operation: z.literal(operation), outcome: z.literal("error"), ...anyErrand, error: z.strictObject({ code: stage(operation), message: text }) });

/** one result of `arc autonomy note` */
export const AutonomyNoteResultSchema = z.discriminatedUnion("outcome", [
  z.strictObject({ operation: z.literal("autonomy-note"), outcome: z.literal("noted"), ...anErrand,
    /** the one part to show the person, whole and unchanged. empty where the note asks nothing */
    report: z.string(), continuation: ContinuationSchema.nullable(), recorded: RecordedSchema }),
  z.strictObject({ operation: z.literal("autonomy-note"), ...refusalShape }),
  errorShape("autonomy-note"),
]);
/** one result of `arc autonomy note` */
export type AutonomyNoteResult = z.infer<typeof AutonomyNoteResultSchema>;

/** one result of `arc autonomy answer` */
export const AutonomyAnswerResultSchema = z.discriminatedUnion("outcome", [
  // the person gave this answer, so there is nothing to show them
  z.strictObject({ operation: z.literal("autonomy-answer"), outcome: z.literal("answered"), ...anErrand, report: z.literal(""), continuation: ContinuationSchema, recorded: RecordedSchema }),
  z.strictObject({ operation: z.literal("autonomy-answer"), ...refusalShape,
    /** each answer that can be recorded instead */
    offered: offered.optional(),
    /** the answers the entry has already */
    answered: z.array(z.strictObject({ id: EntryIdSchema, choice, text, changedDirection: z.boolean(), surprise: text.nullable(), completePass: text.optional(), grant: EntryIdSchema.optional() })).optional(),
    /** what does wait for an answer */
    waiting: WaitingSchema.optional() }),
  errorShape("autonomy-answer"),
]);
/** one result of `arc autonomy answer` */
export type AutonomyAnswerResult = z.infer<typeof AutonomyAnswerResultSchema>;

const version = z.discriminatedUnion("status", [
  z.strictObject({ status: z.literal("whole"), grant: AutonomyGrantSchema }),
  z.strictObject({ status: z.literal("unreadable"), condition: text, text: z.string() }),
]);
/** one result of `arc autonomy show`. its work item can be another one than this checkout holds, so it names no checkout */
export const AutonomyShowResultSchema = z.discriminatedUnion("outcome", [
  z.strictObject({ operation: z.literal("autonomy-show"), outcome: z.literal("shown"),
    workItem: z.strictObject({ kind: z.enum(["errand", "design-unit"]), name: SlugSchema, uid: StoredUidSchema, finished: z.boolean() }),
    /** the level in words, or null where none applies now */
    level: text.nullable(),
    /** what has become of the grant, with each version of it that is stored: the one that stands first, and any a sync kept beside it */
    grant: z.strictObject({ state: z.enum(["none", "in-force", "suspended", "in-conflict", "unreadable"]), because: z.enum(["no-record", "ended", "claim-not-live"]).optional(),
      changed: z.array(text).optional(), suspensions: z.array(EntryIdSchema).optional(), condition: text.optional(), remedy: RemedySchema.optional(),
      run: z.strictObject({ clone: text, here: z.boolean() }).nullable(), versions: z.array(version) }),
    log: z.strictObject({
      /** every entry in its stored order. `entry` is null for what this build can't read, and its text then says what is there */
      entries: z.array(z.strictObject({ id: text.nullable(), at: text.nullable(), entry: z.record(z.string(), z.unknown()).nullable(), grant: EntryIdSchema.nullable().optional(), text: text.optional() })),
      waiting: WaitingSchema }),
    /** all of it in words */
    report: text }),
  z.strictObject({ operation: z.literal("autonomy-show"), outcome: z.literal("refused"), reason: text, condition: text, remedy: RemedySchema }),
  z.strictObject({ operation: z.literal("autonomy-show"), outcome: z.literal("error"), error: z.strictObject({ code: stage("autonomy-show"), message: text }) }),
]);
/** one result of `arc autonomy show` */
export type AutonomyShowResult = z.infer<typeof AutonomyShowResultSchema>;

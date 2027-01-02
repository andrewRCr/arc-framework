/** what each type of entry in an autonomy log holds */
import { z } from "zod";
import { MergeMethodSchema } from "../../../../scripts/review-gate/merge-method.js";
import { AUTONOMY_COORDINATES } from "../../../autonomy/terms.js";
import { BaseMovementSchema } from "../../../git/base-drift-types.js";
import { CanonicalDigestSchema, SlugSchema } from "../../../kernel/index.js";
import { LocusGitOidSchema } from "../../../locus/schema/index.js";
import { EntryIdSchema, StoredUidSchema } from "../../identity.js";
import { AutonomyGrantSchema } from "../autonomy/index.js";

// what a grant names too takes the grant's own form, so that a later reader can compare the two
const { repository, baseBranch } = AutonomyGrantSchema.shape.coordinates.shape.publication.shape;
const { clone } = AutonomyGrantSchema.shape;
const text = z.string().min(1);
const count = z.number().int().nonnegative();
const pullRequest = z.number().int().positive();

/** one exact merge: what a merge ask asked about, and what a merge was admitted for. the two are compared whole */
export const MergeRequestSchema = z.strictObject({ repository, pullRequest, base: baseBranch, head: LocusGitOidSchema, method: MergeMethodSchema });

const deviation = { type: z.literal("deviation") };
const provisional = { ...deviation, kind: z.literal("provisional"), text, undecided: text, chosen: text, setAside: text };
const DeviationSchema = z.union([
  z.strictObject({ ...deviation, kind: z.enum(["signal", "reading", "stall"]), text }),
  z.strictObject({ ...deviation, kind: z.literal("correction"), text, reverses: EntryIdSchema.optional() }),
  z.strictObject({ ...deviation, kind: z.literal("concern"), text, route: text }),
  // a choice has a commit once it is made, and until then the files that hold it
  z.strictObject({ ...provisional, commit: LocusGitOidSchema }),
  z.strictObject({ ...provisional, files: z.array(text).min(1) }),
]);

/** other work in flight that changes some of the same paths. its UID tells it from later work under the same name, and work that has none is known by name alone */
export const WorkOverlapSchema = z.strictObject({ workItem: SlugSchema, uid: StoredUidSchema.optional(), paths: z.array(text).min(1) });

const stop = {
  boundary: z.enum(["commit", "publish", "merge"]).nullable(), reason: text, level: z.enum(["task", "merge-ready"]), head: LocusGitOidSchema,
  imposedBy: z.enum(["setting", "person", "arc"]), decision: z.boolean(),
};
const StopSchema = z.union([
  // only an ask for a look's findings says that a yes to it releases its fixes, and a boundary's own stop never does
  z.strictObject({ type: z.literal("stop"), kind: z.enum(["progress", "design", "gate"]), ...stop, releasesFixes: z.literal(true).optional() }),
  z.strictObject({ type: z.literal("stop"), kind: z.literal("suspension"), ...stop }),
  // apart from what was found, so that the same ask can be put again whatever either text says
  z.strictObject({ type: z.literal("stop"), kind: z.literal("break-out"), ...stop, recommendation: text.optional(),
    overlap: z.array(WorkOverlapSchema).min(1).optional() }),
  z.strictObject({ type: z.literal("stop"), kind: z.literal("merge"), ...stop, request: MergeRequestSchema }),
]);

const answer = { text, changedDirection: z.boolean(), surprise: text.nullable(), completePass: text.optional() };
const AnswerSchema = z.union([
  z.strictObject({ type: z.literal("answer"), to: EntryIdSchema, choice: z.enum(["go-on", "approve", "confirm", "reverse", "resume"]), ...answer }),
  // a stop names no grant, and a later one can stand by the time it is answered, so an end says which grant it ends
  z.strictObject({ type: z.literal("answer"), to: EntryIdSchema, choice: z.literal("end"), ...answer, grant: EntryIdSchema }),
]);

/** one ID or count for each condition a merge given ahead has to meet. it is logged only once every one is met */
const EvidenceSchema = z.strictObject({
  settings: LocusGitOidSchema, method: CanonicalDigestSchema, paths: count, size: count, review: text, checks: count, hostReview: count, overlap: count,
});
const act = <Kind extends string, Target extends z.ZodType>(kind: Kind, target: Target) =>
  ({ type: z.literal("act"), kind: z.literal(kind), namedBy: text, target });
const generation = EntryIdSchema;
const ActSchema = z.union([
  // the commit is not made yet, so the one it goes on top of names it. a provisional decision's own commit names that decision too
  z.strictObject({ ...act("commit", z.strictObject({ parent: LocusGitOidSchema })), generation, decision: EntryIdSchema.optional() }),
  // the change request can have no number yet, and a later call that finds it open has to name the same target
  z.strictObject({ ...act("publish", z.strictObject({ repository, base: baseBranch, head: LocusGitOidSchema })), generation }),
  z.strictObject({ ...act("review", z.strictObject({ launch: z.uuid() })), generation }),
  z.strictObject({ ...act("base-merge", z.strictObject({ baseCommit: LocusGitOidSchema, head: LocusGitOidSchema })), generation, movement: BaseMovementSchema }),
  // a merge the person answered for has no evidence. a merge word releases a merge given ahead and nothing else
  z.strictObject({ ...act("merge", MergeRequestSchema), generation, evidence: EvidenceSchema.optional() }),
  z.strictObject({ ...act("merge", MergeRequestSchema), word: EntryIdSchema, evidence: EvidenceSchema }),
]);

const change = { grant: EntryIdSchema, verb: text, reason: text };
const ChangeSchema = z.union([
  z.strictObject({ type: z.literal("change"), kind: z.enum(["given", "ended", "merge-withdrawn"]), ...change }),
  z.strictObject({ type: z.literal("change"), kind: z.literal("suspended"), ...change, coordinates: z.array(z.enum(AUTONOMY_COORDINATES)).min(1) }),
  z.strictObject({ type: z.literal("change"), kind: z.literal("resumed"), ...change, answers: EntryIdSchema }),
  z.strictObject({ type: z.literal("change"), kind: z.literal("moved"), ...change, clone }),
]);

const CloseSchema = z.union([
  z.strictObject({ type: z.literal("close"),
    landed: z.strictObject({ repository, pullRequest, head: LocusGitOidSchema, mergeCommit: LocusGitOidSchema }) }),
  // the proof is the commit that the branch and its base both stood at
  z.strictObject({ type: z.literal("close"), end: z.literal("nothing-changed"), proof: LocusGitOidSchema }),
  z.strictObject({ type: z.literal("close"), end: z.enum(["abandoned", "promoted", "rolled-back"]) }),
]);

/** the schema of each type of entry this build knows. each is strict, so an entry from a newer build is never half read */
export const AUTONOMY_ENTRY_SCHEMAS = {
  deviation: DeviationSchema, stop: StopSchema, answer: AnswerSchema, act: ActSchema, change: ChangeSchema, close: CloseSchema,
} as const;
/** a type of entry this build knows */
export type AutonomyEntryType = keyof typeof AUTONOMY_ENTRY_SCHEMAS;
/** one entry's object */
export type AutonomyEntry = z.infer<(typeof AUTONOMY_ENTRY_SCHEMAS)[AutonomyEntryType]>;
/** the run stopped, and a person owes it an answer */
export type AutonomyStop = z.infer<typeof StopSchema>;
/** other work in flight that changes some of the same paths */
export type WorkOverlap = z.infer<typeof WorkOverlapSchema>;
/** what a person said to a stop or a provisional decision */
export type AutonomyAnswer = z.infer<typeof AnswerSchema>;
/** a choice the agent made at a point nobody had decided, which a person has still to confirm or reverse */
export type ProvisionalDecision = Extract<AutonomyEntry, { kind: "provisional" }>;
/** something the agent put right, which can be what a person's reversal asked for */
export type AutonomyCorrection = Extract<AutonomyEntry, { kind: "correction" }>;

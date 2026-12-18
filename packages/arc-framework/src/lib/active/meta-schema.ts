/** storage-agnostic semantic contract for work-unit metadata */

import { z } from "zod";

import { StateVersionSchema } from "../store/identity.js";

import {
  SlugSchema,
  PrioritySchema,
  CanonicalDigestSchema,
  WorkClassSchema,
  WorkUnitStateSchema,
} from "../kernel/index.js";

/** whole verb-owned pause section, independent of lifecycle placement */
export const MetaPauseSchema = z.strictObject({
  pausedBy: SlugSchema,
  since: z.string().regex(z.regexes.datetime({})),
  reason: z.string().min(1),
  waitsOn: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("work-unit"), slug: SlugSchema }),
    z.strictObject({ kind: z.literal("note"), text: z.string().min(1) }),
  ]).nullable().default(null),
  resumeNotes: z.string().nullable().default(null),
  open: z.boolean().default(false),
});
/** tolerant scalar evidence from a present Pause section, retaining independent meta fields */
export const ParsedMetaPauseSchema = MetaPauseSchema.extend({
  pausedBy: z.string(), since: z.string(), reason: z.string(),
  waitsOn: z.discriminatedUnion("kind", [
    z.strictObject({ kind: z.literal("work-unit"), slug: z.string() }),
    z.strictObject({ kind: z.literal("note"), text: z.string() }),
  ]).nullable().default(null),
});
/** parsed Pause evidence; durable validation owns its scalar vocabulary */
export type ParsedMetaPause = z.infer<typeof ParsedMetaPauseSchema>;

/** semantic pause state written by pause and resume */
export type MetaPause = z.infer<typeof MetaPauseSchema>;

const SemanticStringSchema = z.string()
  .min(1)
  .regex(/^(?!—$|\[(?:none|internal|TBD)\]$)[\s\S]+$/);

/** resolved or deliberately unresolved work-unit weight */
export const MetaWorkClassSchema = z.union([WorkClassSchema, z.literal("TBD")]);

/** resolved or deliberately unresolved work-unit priority */
export const MetaPrioritySchema = z.union([PrioritySchema, z.literal("TBD")]);

/** semantic origin: a locator, the internal token, or an `[internal] — <prose>` narrative */
export const MetaOriginSchema = SemanticStringSchema;

/** canonical originating Errand generation retained by a promoted work unit, then the unit's name at promotion */
export const MetaPromotionReceiptSchema = z.string()
  .regex(/^errand-v1\/[a-z0-9]+(?:-[a-z0-9]+)*\/[a-f0-9]{32}(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)?$/u);

/** render the receipt a promotion writes, naming the Errand generation and the unit it promoted to */
export function renderPromotionReceipt(source: { slug: string; claimId: string }, promotedTo: string): string {
  return `errand-v1/${source.slug}/${source.claimId}/${promotedTo}`;
}

/**
 * read a promotion receipt's parts; a receipt written before it named the promoted unit has none
 * @returns the originating Errand generation, its slug, and the unit the promotion named, or null when it named none
 */
export function readPromotionReceipt(receipt: string): { generation: string; slug: string; promotedTo: string | null } {
  const [version, slug = "", claimId, promotedTo] = receipt.split("/");
  return { generation: `${version}/${slug}/${claimId}`, slug, promotedTo: promotedTo ?? null };
}

/** Candidate attestation identity projected into the managed work-unit record */
export const MetaCandidateIdSchema = CanonicalDigestSchema;

/** exact Markdown-label to semantic-key mapping for managed meta fields */
export const META_FIELD_KEYS = [
  { name: "State", key: "state" },
  { name: "Owner", key: "owner" },
  { name: "Branch", key: "branch" },
  { name: "Class", key: "workClass" },
  { name: "Priority", key: "priority" },
  { name: "Cohort", key: "cohort" },
  { name: "Depends On", key: "dependsOn" },
  { name: "Origin", key: "origin" },
  { name: "Design", key: "design" },
  { name: "Task List", key: "taskList" },
  { name: "Review Rubric", key: "reviewRubric" },
  { name: "Promotion Receipt", key: "promotionReceipt" },
  { name: "Candidate", key: "candidateId" },
  { name: "Current Workflow", key: "currentWorkflow" },
  { name: "Last Completed", key: "lastCompleted" },
  { name: "Next Task", key: "nextTask" },
  { name: "Blockers", key: "blockers" },
  { name: "Next Action", key: "nextAction" },
  { name: "State at Handoff", key: "stateAtHandoff" },
  { name: "Commit at Handoff", key: "commitAtHandoff" },
  { name: "Session Type", key: "sessionType" },
  { name: "PR URL", key: "prUrl" },
  { name: "Completed", key: "completed" },
] as const;

export type MetaFieldName = (typeof META_FIELD_KEYS)[number]["name"];
export type MetaSemanticKey = (typeof META_FIELD_KEYS)[number]["key"];

const ProjectionValueSchema = z.string().nullable();
type MetaProjectionShape = { [K in MetaFieldName]: typeof ProjectionValueSchema };
const metaProjectionShape = Object.fromEntries(
  META_FIELD_KEYS.map(({ name }) => [name, ProjectionValueSchema]),
) as MetaProjectionShape;

/**
 * complete tokenizer output keyed by the current Markdown labels.
 *
 * historical and ordinary work-unit metas omit Promotion Receipt entirely.
 * normalize that optional projection field to null so downstream semantic
 * adapters retain a complete record without making old metas unreadable.
 */
export const MetaProjectionRecordSchema = z.strictObject(metaProjectionShape).extend({
  "Promotion Receipt": ProjectionValueSchema.optional().default(null),
  Candidate: ProjectionValueSchema.optional().default(null),
  "State at Handoff": ProjectionValueSchema.default(null),
  "Commit at Handoff": ProjectionValueSchema.default(null),
  "Session Type": ProjectionValueSchema.default(null),
});

const ParsedStringSchema = SemanticStringSchema.nullable();

/** tolerant semantic adapter record recovered from a Markdown projection */
export const ParsedMetaRecordSchema = z.strictObject({
  state: ParsedStringSchema,
  owner: ParsedStringSchema,
  branch: ParsedStringSchema,
  workClass: ParsedStringSchema,
  priority: ParsedStringSchema,
  cohort: ParsedStringSchema,
  dependsOn: z.array(SemanticStringSchema),
  origin: ParsedStringSchema,
  design: z.array(SemanticStringSchema),
  taskList: ParsedStringSchema,
  reviewRubric: ParsedStringSchema,
  promotionReceipt: ParsedStringSchema.optional().default(null),
  candidateId: ParsedStringSchema.optional().default(null),
  currentWorkflow: ParsedStringSchema,
  lastCompleted: ParsedStringSchema,
  nextTask: ParsedStringSchema,
  blockers: ParsedStringSchema,
  nextAction: ParsedStringSchema,
  prUrl: ParsedStringSchema,
  completed: ParsedStringSchema,
  stateAtHandoff: StateVersionSchema.nullable().default(null),
  commitAtHandoff: z.string().min(1).nullable().default(null),
  sessionType: z.string().nullable().default(null),
  sessionContext: z.string().nullable().default(null),
  pause: ParsedMetaPauseSchema.nullable().default(null),
  completionNotes: z.array(z.string()).default([]),
  releaseNotesEntry: z.array(z.string()).default([]),
});

/** complete durable semantic record independent of its Markdown projection */
export const MetaRecordSchema = z.strictObject({
  state: WorkUnitStateSchema,
  owner: SemanticStringSchema,
  branch: SemanticStringSchema.nullable(),
  workClass: MetaWorkClassSchema,
  priority: MetaPrioritySchema,
  cohort: SemanticStringSchema.nullable(),
  dependsOn: z.array(SemanticStringSchema),
  origin: MetaOriginSchema,
  design: z.array(SemanticStringSchema),
  taskList: SemanticStringSchema.nullable(),
  reviewRubric: SemanticStringSchema.nullable(),
  promotionReceipt: MetaPromotionReceiptSchema.nullable(),
  candidateId: MetaCandidateIdSchema.nullable(),
  currentWorkflow: SemanticStringSchema.nullable(),
  lastCompleted: SemanticStringSchema.nullable(),
  nextTask: SemanticStringSchema.nullable(),
  blockers: SemanticStringSchema.nullable(),
  nextAction: SemanticStringSchema.nullable(),
  prUrl: SemanticStringSchema.nullable(),
  completed: SemanticStringSchema.nullable(),
  stateAtHandoff: StateVersionSchema.nullable().default(null),
  commitAtHandoff: z.string().min(1).nullable().default(null),
  sessionType: z.enum(["planning", "execution"]).nullable().default(null),
  sessionContext: z.string().nullable().default(null),
  pause: MetaPauseSchema.nullable().default(null),
  completionNotes: z.array(z.string()).default([]),
  releaseNotesEntry: z.array(z.string()).default([]),
});

export type MetaWorkClass = z.infer<typeof MetaWorkClassSchema>;
export type MetaPriority = z.infer<typeof MetaPrioritySchema>;
export type MetaOrigin = z.infer<typeof MetaOriginSchema>;
export type MetaProjectionRecord = z.infer<typeof MetaProjectionRecordSchema>;
export type ParsedMetaRecord = z.infer<typeof ParsedMetaRecordSchema>;
export type MetaRecord = z.infer<typeof MetaRecordSchema>;

/** the entries that record a merge: the approval a person gave ahead and what ends it, the merge admitted, and its landing */
import { z } from "zod";
import { MergeMethodSchema } from "../../../../scripts/review-gate/merge-method.js";
import { CanonicalDigestSchema } from "../../../kernel/index.js";
import { LocusGitOidSchema } from "../../../locus/schema/index.js";
import { EntryIdSchema } from "../../identity.js";
import { isMachineId } from "../../machine-id.js";

/** a repository by its owner and name. whatever a later reader compares with an entry takes these same three forms. */
export const RepositorySchema = z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u);
/** the branch a merge goes into */
export const BaseBranchSchema = z.string().min(1);
/** the ID ARC keeps for one identity in one clone */
export const CloneSchema = z.string().refine(isMachineId, "Expected the ID ARC keeps for an identity in a clone");

const text = z.string().min(1);
const count = z.number().int().nonnegative();
const pullRequest = z.number().int().positive();

/** one exact merge: what a merge ask asked about, and what a merge was admitted for. the two are compared whole. */
export const MergeRequestSchema = z.strictObject({
  repository: RepositorySchema, pullRequest, base: BaseBranchSchema, head: LocusGitOidSchema, method: MergeMethodSchema,
});

/** one ID or count for each condition a merge given ahead has to meet. it is logged only once every one is met. */
export const MergeEvidenceSchema = z.strictObject({
  settings: LocusGitOidSchema, method: CanonicalDigestSchema, paths: count, size: count, review: text, checks: count, hostReview: count, overlap: count,
});

const mergeAct = { type: z.literal("act"), kind: z.literal("merge"), namedBy: text, target: MergeRequestSchema };
/** a merge admitted in a granted run. one the person answered for has no evidence. */
export const MergeByGenerationSchema = z.strictObject({ ...mergeAct, generation: EntryIdSchema, evidence: MergeEvidenceSchema.optional() });
/** a merge admitted on a person's word, which releases a merge given ahead and nothing else */
export const MergeByWordSchema = z.strictObject({ ...mergeAct, word: EntryIdSchema, evidence: MergeEvidenceSchema });

/** the host's confirmed landing, which ends the work */
export const LandedCloseSchema = z.strictObject({
  type: z.literal("close"),
  landed: z.strictObject({ repository: RepositorySchema, pullRequest, head: LocusGitOidSchema, mergeCommit: LocusGitOidSchema }),
});

const mergeWord = { type: z.literal("merge-word") };
/** a person's approval of one exact head, or an ending, which stops every word that does not list it */
export const MergeWordSchema = z.union([
  // a word names no pull request, since one may not exist yet. it lists what it had read, since order in a log means nothing.
  z.strictObject({
    ...mergeWord, entry: z.literal("word"), clone: CloneSchema, head: LocusGitOidSchema, branch: text, base: BaseBranchSchema, method: MergeMethodSchema,
    policy: CanonicalDigestSchema, terms: CanonicalDigestSchema, endings: z.array(EntryIdSchema).min(1),
  }),
  // an ending names no word, so it also stops one its writer has not seen
  z.strictObject({ ...mergeWord, entry: z.literal("ending"), clone: CloneSchema }),
]);

/** what a person handed over for one Errand, as its stored grant holds it */
import { z } from "zod";
import { StandardReviewSourceIdSchema } from "../../../../scripts/review-gate/policy/review-source-id.js";
import { CanonicalDigestSchema, LocusTokenSchema, SlugSchema } from "../../../kernel/index.js";
import { LocusGitOidSchema, LocusTimestampSchema } from "../../../locus/schema/index.js";
import { EntryIdSchema, StoredUidSchema } from "../../identity.js";
import { isMachineId } from "../../machine-id.js";

/** the acts a grant can hand over, in the one order it lists them */
export const GRANT_ACTS = ["publish", "review"] as const;

const ActsSchema = z.array(z.enum(GRANT_ACTS)).min(1).refine(acts => acts.every((act, index) => {
  const earlier = acts[index - 1];
  return earlier === undefined || GRANT_ACTS.indexOf(earlier) < GRANT_ACTS.indexOf(act);
}), `Acts are listed once each, in the order ${GRANT_ACTS.join(", ")}`);

// each version is the one `entryVersion` gives
const EntriesSchema = z.array(z.strictObject({ entry: EntryIdSchema, version: z.string().regex(/^v1:[0-9a-f]{16}$/u) }))
  .refine(entries => new Set(entries.map(({ entry }) => entry)).size === entries.length, "Each entry is listed once");

const CoordinatesSchema = z.strictObject({
  owner: SlugSchema,
  // the text is an entry's as approved, or else the claim's stated intent. an Errand's description can hold several entries,
  // and linking one more changes the concern, so each is kept with its version
  concern: z.strictObject({ text: z.string(), description: EntriesSchema }),
  publication: z.strictObject({
    repository: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u),
    baseBranch: z.string().min(1),
    changeRequest: z.number().int().positive().nullable(),
  }),
  // the sources as the project lists them, a repeat included, since the setting admits one
  reviewSources: z.array(StandardReviewSourceIdSchema),
});

/** every term the person's answer covers, and the run it starts. a build reads a grant whole or not at all, so nothing
 * here is optional: what a grant does not have is stored as null */
export const AutonomyGrantSchema = z.strictObject({
  formatVersion: z.literal(1),
  id: EntryIdSchema,
  subject: z.strictObject({ kind: z.literal("errand"), slug: SlugSchema, uid: StoredUidSchema, claimId: LocusTokenSchema }),
  giver: z.strictObject({ identity: SlugSchema, at: LocusTimestampSchema, relayed: z.boolean() }),
  level: z.literal("merge-ready"),
  acts: ActsSchema,
  confirmation: z.strictObject({ id: CanonicalDigestSchema, text: z.string().min(1) }),
  plan: z.string().min(1).nullable(),
  source: EntriesSchema.min(1).nullable(),
  spanStart: LocusGitOidSchema.nullable(),
  // a cap, and so no coordinate: the lower of it and the current setting applies, and a change suspends nothing
  passCeiling: z.number().int().positive(),
  // the source the person chose for this Errand alone. it is no coordinate, since no other record holds the choice to
  // compare it with
  chosenReviewSource: StandardReviewSourceIdSchema.nullable(),
  coordinates: CoordinatesSchema,
  clone: z.string().refine(isMachineId, "Expected the ID ARC keeps for an identity in a clone"),
  generation: EntryIdSchema,
});
/** one Errand's whole grant */
export type AutonomyGrant = z.infer<typeof AutonomyGrantSchema>;

/** what a person handed over, as its stored grant holds it: for one Errand, or for a queue entry not yet started */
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
const EntrySchema = z.strictObject({ entry: EntryIdSchema, version: z.string().regex(/^v1:[0-9a-f]{16}$/u) });
const EntriesSchema = z.array(EntrySchema)
  .refine(entries => new Set(entries.map(({ entry }) => entry)).size === entries.length, "Each entry is listed once");

// the members both grants hold alike, so that a later term is added to the two at once
const GRANT_MEMBERS = {
  formatVersion: z.literal(1),
  id: EntryIdSchema,
  giver: z.strictObject({ identity: SlugSchema, at: LocusTimestampSchema, relayed: z.boolean() }),
  level: z.literal("merge-ready"),
  acts: ActsSchema,
  confirmation: z.strictObject({ id: CanonicalDigestSchema, text: z.string().min(1) }),
  // a cap, and so no coordinate: the lower of it and the current setting applies, and a change suspends nothing
  passCeiling: z.number().int().positive(),
  // the source the person chose for this work alone. it is no coordinate, since no other record holds the choice to
  // compare it with
  chosenReviewSource: StandardReviewSourceIdSchema.nullable(),
};
const COORDINATE_MEMBERS = {
  owner: SlugSchema,
  // the sources as the project lists them, a repeat included, since the setting admits one
  reviewSources: z.array(StandardReviewSourceIdSchema),
};
const PUBLICATION_MEMBERS = {
  repository: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u),
  baseBranch: z.string().min(1),
};

/** every term the person's answer covers, and the run it starts. a build reads a grant whole or not at all, so nothing
 * here is optional: what a grant does not have is stored as null */
export const AutonomyGrantSchema = z.strictObject({
  ...GRANT_MEMBERS,
  subject: z.strictObject({ kind: z.literal("errand"), slug: SlugSchema, uid: StoredUidSchema, claimId: LocusTokenSchema }),
  plan: z.string().min(1).nullable(),
  source: EntriesSchema.min(1).nullable(),
  spanStart: LocusGitOidSchema.nullable(),
  coordinates: z.strictObject({
    ...COORDINATE_MEMBERS,
    // the text is an entry's as approved, or else the claim's stated intent. an Errand's description can hold several entries,
    // and linking one more changes the concern, so each is kept with its version
    concern: z.strictObject({ text: z.string(), description: EntriesSchema }),
    publication: z.strictObject({ ...PUBLICATION_MEMBERS, changeRequest: z.number().int().positive().nullable() }),
  }),
  clone: z.string().refine(isMachineId, "Expected the ID ARC keeps for an identity in a clone"),
  generation: EntryIdSchema,
});
/** one Errand's whole grant */
export type AutonomyGrant = z.infer<typeof AutonomyGrantSchema>;

/** the same terms, given for one queue entry before any Errand starts from it. it has no run, and so no subject, clone,
 * generation or starting commit, and no plan or change request can exist yet */
export const EntryGrantSchema = z.strictObject({
  ...GRANT_MEMBERS,
  plan: z.null(),
  source: z.tuple([EntrySchema]),
  coordinates: z.strictObject({
    ...COORDINATE_MEMBERS,
    // the entry's whole text as approved, kept beside its version so that a later start can show what changed
    concern: z.strictObject({ text: z.string().min(1) }),
    publication: z.strictObject({ ...PUBLICATION_MEMBERS, changeRequest: z.null() }),
  }),
});
/** one queue entry's whole grant */
export type EntryGrant = z.infer<typeof EntryGrantSchema>;

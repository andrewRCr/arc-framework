/** the step that stores an approval once its answer is carried out: the input it carries, and the entry that input becomes */
import { z } from "zod";
import { spineRemedy, type SpineRemedy } from "../../scripts/integration/spine-refusal.js";
import { errandBranchType } from "../errand/branch-type.js";
import { LocusTokenSchema, SlugSchema } from "../kernel/index.js";
import { addAutonomyEntry, AUTONOMY_ENTRY_SCHEMAS, type AutonomyEntry } from "../store/kinds/autonomy-log/index.js";
import { mergeWordGiveArgv, type MergeWordAsk } from "./command-lines.js";
import type { WordOffered } from "./offer.js";

/** an ask that can give the merge of its Errand ahead */
export type GivingAsk = Exclude<MergeWordAsk, "other">;
type WordEntry = Extract<AutonomyEntry, { type: "merge-word"; entry: "word" }>;

// the entry's own fields, so that no input passes that the log would refuse
const { base, method, policy, terms, endings } = AUTONOMY_ENTRY_SCHEMAS["merge-word"].options[0].shape;

/** what an ask went by, which the approval has to say as well. the ask only names the approval's title. */
export const MergeWordGiveInputSchema = z.strictObject({
  schemaVersion: z.literal(1),
  ask: z.enum(["change-gate", "findings", "author-check"] satisfies GivingAsk[]),
  claim: z.strictObject({ slug: SlugSchema, claimId: LocusTokenSchema, branch: z.string() })
    .refine(({ slug, branch }) => errandBranchType(branch, slug) !== null, { path: ["branch"], error: "Expected the branch of the Errand the claim names" }),
  base, method, policy, terms,
  /** every ending the log held once the ask was recorded, that ask's own included */
  endings,
});
export type MergeWordGiveInput = z.input<typeof MergeWordGiveInputSchema>;

/** the input for an approval that an offered ask gives, with every ending the log then holds */
export function giveInput(ask: GivingAsk, offer: WordOffered, listed: readonly string[]): MergeWordGiveInput {
  const { slug, claimId, branch } = offer.errand;
  return { schemaVersion: 1, ask, claim: { slug, claimId, branch }, base: offer.base, method: offer.method, policy: offer.policy,
    terms: offer.terms.termsDigest, endings: [...listed] };
}

/** the step that stores the approval, and what has to have happened first */
export function giveStep(input: MergeWordGiveInput): SpineRemedy {
  const after = input.ask === "change-gate" ? "the commit the answer releases" : "the last of the fixes the answer approves is committed";
  return spineRemedy("The approval is stored only where the answer gives the merge in words, and only once that answer is carried out.",
    `Run it after ${after}, or at the head the ask was about where the answer releases no commit. Where the same answer chooses a further review pass, `
    + "store that pass first, and don't run this if it can't be stored. Then store the approval", mergeWordGiveArgv(input.claim.slug), input);
}

const TITLES: Record<GivingAsk, string> = {
  "change-gate": "Merge approved ahead at the change gate", findings: "Merge approved ahead with the review findings",
  "author-check": "Merge approved ahead with the author check",
};
/** the title of an approval, which says where it was given */
export const wordTitle = ({ ask }: MergeWordGiveInput): string => TITLES[ask];

/** the entry an input becomes, in this clone and at this head */
export function wordEntry(input: MergeWordGiveInput, clone: string, head: string): WordEntry {
  return { type: "merge-word", entry: "word", clone, head, branch: input.claim.branch, base: input.base, method: input.method, policy: input.policy,
    terms: input.terms, endings: input.endings };
}

/** whether the approval an input gives could be stored, at a head that isn't known yet and so counts as the longest a repository can name */
export function wordFits(input: MergeWordGiveInput, clone: string): boolean {
  return addAutonomyEntry(null, wordEntry(input, clone, "f".repeat(64)), { at: new Date(0), random: () => 0, title: wordTitle(input) }).status === "added";
}

/** why an approval can't be stored once it has to list this many asks */
export const tooLongReason = (asks: number): string =>
  `An approval given ahead has to list each of the ${asks} asks on record for this Errand, and that no longer fits. Ask for the merge once it is ready.`;

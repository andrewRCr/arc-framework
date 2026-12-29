/** the complete pass a review lane still owes where its last one missed the bar and its terms ask for another */
import type { OwnerIdentity } from "../../../lib/store/identity.js";
import type { Store } from "../../../lib/store/contract.js";
import { readConfigSettings } from "../../../lib/config/status-reader.js";
import { createReviewOutcomePort } from "../../../lib/store/kinds/review/outcome/access.js";
import { listLiveReviewLaunches } from "../../../lib/store/kinds/review/launch/access.js";
import type { ReviewOutcome } from "../../../lib/store/kinds/review/outcome/schema.js";
import { reviewFactListingError } from "../../../lib/store/kinds/review/fact-access.js";
import { resolveConfiguredLanePolicy } from "../policy/lane-policy-config.js";
import { StandardReviewObligationProjectionSchema, type StandardReviewObligationProjection }
  from "../policy/standard-review-projection-schema.js";
import type { ReviewClosure } from "../review-closure-schema.js";

/** the review terms a producer's stored requirement holds, as a lane request carries them */
export function requirementTerms(requirement: NonNullable<ReviewOutcome["requirement"]>): StandardReviewObligationProjection {
  const { obligation, reasons, rubricVersion, rubricDigest, retrigger, count } = requirement;
  return StandardReviewObligationProjectionSchema.parse({ obligation, reasons, rubricVersion, rubricDigest, retrigger, count });
}

/** the review terms a producer ran under, as its stored outcome holds them */
export function producerReviewTerms(outcome: Pick<ReviewOutcome, "requirement" | "hosted">): StandardReviewObligationProjection | undefined {
  const requirement = outcome.hosted?.requirement ?? outcome.requirement;
  return requirement === undefined ? undefined : requirementTerms(requirement);
}

/**
 * the terms under which a lane whose reads are done still owes a complete pass.
 *
 * the bar is a complete pass with nothing critical or major and clean reads of its fixes. short of it, `incremental`
 * terms close on those reads, and `full-final` takes another complete pass or an accepted stop.
 *
 * @param bar - The credited bar, whose counts cover the last complete pass and each read since.
 * @param complete - The outcome of the bar's complete pass.
 */
export function owedCompletePassTerms(bar: ReviewClosure["codeBar"], complete: ReviewOutcome | undefined):
StandardReviewObligationProjection | undefined {
  if (bar === undefined || complete === undefined || bar.critical + bar.major === 0) return undefined;
  const terms = producerReviewTerms(complete);
  return terms?.retrigger === "full-final" ? terms : undefined;
}

/** a complete pass still owed, with its terms, the project's sources in order and the launch standing at the head, if any */
export interface OwedCompletePass { terms: StandardReviewObligationProjection; sources: readonly string[]; launchId?: string }

/** the outcome of the complete pass a closure's bar starts from, or of the pass the caller names where it has no bar */
async function readBarProducer(input: { store: Store; owner: OwnerIdentity; closure: ReviewClosure; lastProducerId?: string }):
Promise<ReviewOutcome | undefined> {
  const producerId = input.closure.codeBar?.completeProducerId ?? input.lastProducerId;
  if (producerId === undefined) return undefined;
  const listing = await createReviewOutcomePort(input.store, input.owner).list();
  if (listing.status !== "complete") throw reviewFactListingError(listing);
  return listing.records.find(({ value }) => value.attemptId === producerId)?.value;
}

/** read the terms the credited complete pass ran under, or the lane's last one after a stop, which later work on the lane keeps */
export async function readCreditedPassTerms(input: Parameters<typeof readBarProducer>[0]): Promise<StandardReviewObligationProjection | undefined> {
  const complete = await readBarProducer(input);
  return complete === undefined ? undefined : producerReviewTerms(complete);
}

/** what the merge closure says of a complete pass still owed, which tells that blocker from its other owed code reads */
export const OWED_COMPLETE_PASS_REMEDY = "The last complete pass and its fixes' reads found something critical or major. "
  + "Run another complete pass at this head, or obtain an Owner-accepted stop, then retry.";

/** identify the merge blocker that describes the owed complete pass itself */
export function isOwedCompletePassBlocker(blocker: ReviewClosure["blockers"][number], headSha: string): boolean {
  // closure also uses code-read-owed for failed reads and reads of a changed head
  return blocker.kind === "code-read-owed" && blocker.headSha === headSha && blocker.remedy === OWED_COMPLETE_PASS_REMEDY;
}

/**
 * read whether a published unit's lane still owes a complete pass at the head its closure compared.
 *
 * @param input - The owner's store and checkout, and its closure at the head. Independent blockers take precedence,
 *   and a stop that holds, or review turned off, leaves no pass to owe.
 */
export async function readOwedCompletePass(input: { cwd: string; store: Store; owner: OwnerIdentity; closure: ReviewClosure; headSha: string }):
Promise<OwedCompletePass | undefined> {
  const { closure: { codeBar, blockers, acceptedStop } } = input;
  if (codeBar === undefined || codeBar.critical + codeBar.major === 0 || acceptedStop?.kind === "holds"
    || blockers.some(blocker => !isOwedCompletePassBlocker(blocker, input.headSha))) return undefined;
  const [complete, { settings }] = await Promise.all([readBarProducer(input), readConfigSettings(input.cwd)]);
  const { sources } = resolveConfiguredLanePolicy({ lane: "standard", settings });
  const terms = owedCompletePassTerms(codeBar, complete);
  if (terms === undefined || sources.length === 0) return undefined;
  const launch = (await listLiveReviewLaunches(input.store, input.owner)).map(record => record.value)
    .filter(({ binding }) => (binding.kind === "singleton" ? binding.singleton.headSha : binding.headSha) === input.headSha).at(-1);
  return { terms, sources, ...(launch === undefined ? {} : { launchId: launch.id }) };
}

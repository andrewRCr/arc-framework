/** read what review itself answers for a run's merge at one head, and every look it has on record. nothing here is written, fetched or taken from a session */
import { readActReviewClosure } from "../../scripts/review-gate/runtime/review-closure.js";
import type { ReviewClosure } from "../../scripts/review-gate/review-closure-schema.js";
import type { GitExec } from "../git/exec.js";
import type { Store } from "../store/contract.js";
import { createReviewResponsePort } from "../store/kinds/review/evidence-root-selection/responses.js";
import { createProjectIdentityReader } from "../store/project-identity.js";
import type { HeldErrand } from "./errand-in-hand.js";
import type { ReviewAccount, ReviewAnswer, ReviewLook } from "./merge-ask.js";

/** the Errand whose merge is asked about, and where it is read */
export interface MergeReviewInput {
  readonly store: Store;
  readonly exec: GitExec;
  readonly checkoutRoot: string;
  readonly errand: HeldErrand;
  readonly head: string;
  /** the sources the project has set, none where review is switched off */
  readonly sources: readonly string[];
}

/**
 * read review's account of one head, as the merge command reads it, apart from what only the host knows. a look still
 * running at an earlier head is dropped as a merge drops it, and that is not recorded here
 * @returns the answer with each look. a record that can't be read is thrown
 */
export async function readMergeReview(input: MergeReviewInput): Promise<ReviewAccount> {
  const repositoryId = await createProjectIdentityReader(input.store)();
  const [closure, looks] = await Promise.all([readClosure(input, repositoryId), readLooks(input, repositoryId)]);
  return { answer: answerOf(closure, input.sources), looks };
}

function readClosure({ store, exec, checkoutRoot, head, errand: { owner, record: { claimId } } }: MergeReviewInput, repositoryId: string): Promise<ReviewClosure> {
  return readActReviewClosure({ cwd: checkoutRoot, exec, store, owner, repositoryId, act: "merge", expectsCodeRead: true, expectedHeadSha: head, readOnly: true, dropsEarlierReads: true,
    subject: { lineage: { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: claimId, headSha: head }, headSha: head, subjectDigest: null } });
}

/** what is open comes first, since no merge goes ahead past it. review that is switched off is never a settled one */
function answerOf({ blockers: [blocker], acceptedStop, creditedLook }: ReviewClosure, sources: readonly string[]): ReviewAnswer {
  if (blocker !== undefined) return { by: "open", needs: blocker.remedy };
  const accepted = acceptedStop?.kind === "holds", head = creditedLook?.headSha ?? null;
  if (sources.length === 0) return { by: "off", head, accepted };
  return accepted ? { by: "accepted-risk" } : { by: "settled", head };
}

/** list each look that ended, in the order they were made, with what was approved for its findings */
async function readLooks({ store, errand: { owner } }: MergeReviewInput, repositoryId: string): Promise<ReviewLook[]> {
  const { outcomes, evidence } = await createReviewResponsePort(store, owner).list(), responses = new Map(evidence.map(({ value }) => [value.dispositionSet.producerId, value]));
  const made = outcomes.map(({ value }) => value).filter(({ lane, lineage, target }) => lane === "standard" && lineage.kind !== "delivery-member" && target.repositoryId === repositoryId);
  return made.sort((one, other) => one.logicalPass - other.logicalPass || one.retryGeneration - other.retryGeneration || one.endedAt.localeCompare(other.endedAt)).map(outcome => {
    const response = responses.get(outcome.attemptId);
    return { source: outcome.source.sourceId, head: outcome.target.headSha, pass: outcome.logicalPass, coverage: outcome.effectiveCoverage ?? outcome.requestedCoverage, outcome: outcome.outcome,
      found: outcome.findings.length, fixedAt: response?.performance?.producedHeadSha ?? null,
      findings: response?.dispositionSet.findings.map(({ title, locus, disposition }) => ({ name: title ?? locus, disposition })) ?? null };
  });
}

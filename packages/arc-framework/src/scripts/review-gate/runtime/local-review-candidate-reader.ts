/**
 * the Candidate reads a local review shares with its lane, bound to the invocation's selected store.
 *
 * kept apart from local preparation's composition, so a lane's pass count can read a Candidate's supersession ancestors
 * without loading the composition that reads the lane's status.
 *
 * @module
 */
import { readCandidateRecord } from "../../../lib/store/kinds/review/candidate/access.js";
import { readRepositoryCandidateSupersessionChain } from "../../../lib/store/kinds/review/candidate/history.js";
import { resolveReviewInvocation, type ReviewInvocationInput } from "./invocation.js";
import type { LocalReviewCandidateReader } from "./local-review-subject.js";

/** Bind Candidate reads to the invocation's selected store. */
export function createLocalReviewCandidateReader(options: ReviewInvocationInput): LocalReviewCandidateReader {
  const input = { ...options, ...resolveReviewInvocation(options) };
  const reviewRecordStore = input.store;
  return {
    read: workUnitId => readCandidateRecord(input.cwd, workUnitId, { store: reviewRecordStore, owner: input.workItem }),
    readSupersessionAncestors: async (workUnitId, candidateId) => {
      const record = await readCandidateRecord(input.cwd, workUnitId, { store: reviewRecordStore, owner: input.workItem });
      if (record === null || record.attestation.candidateId !== candidateId) {
        throw new Error("Candidate supersession authority is unavailable for local review");
      }
      return readRepositoryCandidateSupersessionChain({ ...input, workUnit: workUnitId, record });
    },
  };
}

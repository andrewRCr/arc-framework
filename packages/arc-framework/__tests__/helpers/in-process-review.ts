/** Review command handlers driven in this process, for setup a test does not assert on at the CLI boundary. */
import { evaluatorDisclosure } from "../fixtures/evaluator-disclosure.js";
import type { EvaluatorDisclosure } from "../../src/scripts/review-gate/core/evaluator-disclosure.js";
import { withReviewReport } from "../fixtures/review-report-input.js";

import {
  handleReviewChunkingResolve,
  handleReviewLocalAttest,
  handleReviewLocalPrepare,
  handleReviewReduce,
  handleReviewRespond,
} from "../../src/handlers/review.js";
import { attestLocalReviewCommand } from "../../src/scripts/review-gate/runtime/local-attest-command.js";
import { createLocalAttestDependencies } from "../../src/scripts/review-gate/runtime/local-attest-composition.js";
import { prepareLocalReview } from "../../src/scripts/review-gate/runtime/local-prepare.js";
import { createLocalPrepareDependencies } from "../../src/scripts/review-gate/runtime/local-prepare-composition.js";
import { reduceReviewCommand } from "../../src/scripts/review-gate/runtime/reduce-command.js";
import { createReduceDependencies } from "../../src/scripts/review-gate/runtime/reduce-composition.js";
import { makeGitExec } from "./integration.js";
import type { ReviewInvocationOptions } from "../../src/scripts/review-gate/runtime/invocation.js";

/** One review command's JSON envelope. */
export interface InProcessReviewEnvelope {
  state: string;
  nextAction: string;
  payload: Record<string, unknown>;
}

/** The process boundary a review handler otherwise takes from its command line. */
interface ReviewHandlerBoundary {
  resolveRoot(cwd: string): string | null;
  readText(source: string): Promise<string>;
  write(text: string): void;
  setExitCode(code: number): void;
}

async function invoke(
  root: string,
  request: unknown,
  handle: (boundary: ReviewHandlerBoundary) => Promise<void>,
): Promise<InProcessReviewEnvelope> {
  const output: string[] = [];
  const exits: number[] = [];
  await handle({
    resolveRoot: () => root,
    readText: async () => JSON.stringify(request),
    write: (text) => { output.push(text); },
    setExitCode: (code) => { exits.push(code); },
  });
  if (exits.length > 0) throw new Error(`review handler exited ${exits.join(", ")}: ${output.join("")}`);
  return JSON.parse(output.join("")) as InProcessReviewEnvelope;
}

/**
 * Review commands run through their own handlers, so each still parses its request and validates its envelope; only
 * the built CLI's process start, the dominant cost of a review command, is skipped.
 */
export const inProcessReview = {
  size: (root: string, request: unknown, invocation: ReviewInvocationOptions = {}): Promise<InProcessReviewEnvelope> => invoke(root, request,
    (boundary) => handleReviewChunkingResolve("-", boundary, undefined, invocation)),
  prepare: (root: string, request: unknown, invocation: ReviewInvocationOptions = {}): Promise<InProcessReviewEnvelope> => invoke(root, request, (boundary) =>
    handleReviewLocalPrepare("-", { ...boundary, prepare: (input) =>
      prepareLocalReview(input, createLocalPrepareDependencies({ ...invocation, cwd: root, exec: makeGitExec(root) })) })),
  attest: (root: string, request: unknown, invocation: ReviewInvocationOptions = {}): Promise<InProcessReviewEnvelope> => invoke(root, request, (boundary) =>
    handleReviewLocalAttest("-", { ...boundary, attest: (input) =>
      attestLocalReviewCommand(input, createLocalAttestDependencies({ ...invocation, cwd: root, exec: makeGitExec(root) })) })),
  reduce: (root: string, request: unknown, invocation: ReviewInvocationOptions = {}): Promise<InProcessReviewEnvelope> => invoke(root, request, (boundary) =>
    handleReviewReduce("-", { ...boundary, reduce: (input) =>
      reduceReviewCommand(input, createReduceDependencies({ ...invocation, cwd: root, exec: makeGitExec(root) })) })),
  // the handler's own respond, which names a recorded fix's next look from the lane at the fix head
  respond: (root: string, request: unknown, invocation: ReviewInvocationOptions = {}): Promise<InProcessReviewEnvelope> => invoke(root, withReviewReport(request), (boundary) =>
    handleReviewRespond("-", boundary, undefined, { ...invocation, exec: makeGitExec(root) })),
};

/** The fields of a prepared local review that its result must bind. */
export interface PreparedLocalReview {
  operationId: string;
  target: { targetId: string; headSha: string; headTree: string };
  request: { evaluatorIdentity: string };
  reviewerPayload: {
    sourceDigest: string;
    guidanceDigest: string;
    guidance: { rubricVersion: string; rubricDigest: string };
  };
}

/** One normalized local review finding. */
export interface LocalReviewFinding {
  findingId: string;
  severity: string;
  locus: string;
  evidenceUrlOrId: string;
}

/**
 * Bind a normalized local review result to the exact operation it reviews.
 *
 * @param prepared - The prepared operation's payload
 * @param reviewRunId - Evaluator run identity for the result
 * @param findings - Findings to report; none makes the result clean
 * @param disclosure - What reached the evaluator; a chunked review's aggregate passes one with its contributors
 * @returns An attest request for that operation
 */
export function localReviewResult(
  prepared: PreparedLocalReview,
  reviewRunId: string,
  findings: readonly LocalReviewFinding[],
  disclosure: EvaluatorDisclosure = evaluatorDisclosure(),
): Record<string, unknown> {
  return {
    schemaVersion: 1,
    operationId: prepared.operationId,
    result: {
      status: "complete",
      disclosure,
      result: findings.length === 0 ? "clean" : "findings",
      targetId: prepared.target.targetId,
      headSha: prepared.target.headSha,
      headTree: prepared.target.headTree,
      rubricVersion: prepared.reviewerPayload.guidance.rubricVersion,
      rubricDigest: prepared.reviewerPayload.guidance.rubricDigest,
      sourceDigest: prepared.reviewerPayload.sourceDigest,
      guidanceDigest: prepared.reviewerPayload.guidanceDigest,
      evaluatorIdentity: prepared.request.evaluatorIdentity,
      reviewRunId,
      applicabilityId: null,
      findings,
    },
  };
}

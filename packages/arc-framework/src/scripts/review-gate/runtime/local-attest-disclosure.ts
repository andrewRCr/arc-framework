/** What attest does with a complete result's disclosure: keep it in the receipt, or stop before recording. */

import { canonicalDigest, type CanonicalDigest } from "../../../lib/kernel/index.js";
import type { OwnerIdentity } from "../../../lib/store/identity.js";
import {
  completeEvaluatorDisclosure,
  deriveEvaluatorLabel,
  type EvaluatorDisclosure,
  type EvaluatorStatements,
  type RecordedEvaluatorDisclosure,
  type SeparationAcceptance,
} from "../core/evaluator-disclosure.js";
import type { NormalizedLocalReviewResult } from "../core/local-review-result.js";
import type { ReviewScopeMode } from "../core/review-primitives.js";
import { renderEvaluatorDisclosureLine } from "./evaluator-disclosure-line.js";

/** A disclosure attest has to stop for, so no receipt may hold it. */
export const UNRECORDABLE = Symbol("unrecordable disclosure");

/** The coordinates an acceptance is bound to beside the result itself. */
export interface AcceptanceBinding {
  operationId: string;
  /** The work item whose store keys the operation, where one does. */
  workItem?: OwnerIdentity;
}

/**
 * Digest one result on one prepared review, so an acceptance of it records nothing else.
 *
 * @param binding - The prepared review's operation and, where the store keys it under one, its work item
 * @param result - The result as normalization returns it, bindings and disclosure included
 * @returns The digest a stop carries and an acceptance must name
 */
export function separationAcceptanceDigest(binding: AcceptanceBinding, result: NormalizedLocalReviewResult):
  CanonicalDigest {
  return canonicalDigest({ domain: "arc.review.separation-acceptance/v1", operationId: binding.operationId,
    workItem: binding.workItem ?? null, result });
}

/**
 * Decide what a receipt keeps of a result's disclosure, before any refusal or comparison.
 *
 * @param result - The normalized result
 * @param acceptance - The acceptance the request carried, if any
 * @param resultDigest - This result's digest on this prepared review
 * @returns The member to record, undefined for a result that disclosed nothing, or UNRECORDABLE
 */
export function recordableDisclosure(result: NormalizedLocalReviewResult, acceptance: SeparationAcceptance | undefined,
  resultDigest: CanonicalDigest): RecordedEvaluatorDisclosure | undefined | typeof UNRECORDABLE {
  if (result.disclosure === undefined) return undefined;
  const complete = completeEvaluatorDisclosure(result.disclosure);
  const label = deriveEvaluatorLabel(result.disclosure);
  if (complete === null || label === null || label === "author-run") return UNRECORDABLE;
  if (label === "independent") return acceptance === undefined ? { ...complete, label } : UNRECORDABLE;
  return acceptance?.resultDigest === resultDigest ? { ...complete, label, acceptance } : UNRECORDABLE;
}

/** A stop attest returns instead of recording. */
export interface LocalAttestDisclosureStop {
  state: "disclosure-missing" | "author-run" | "separation-failure";
  condition: string;
  continuations: string[];
  disclosureLine: string;
  resultDigest?: CanonicalDigest;
}

/** Why a disclosure cannot be recorded as returned, as attest's final check finds it. */
export class LocalAttestDisclosureInputError extends Error {}

const RERUN_SAME_KIND = "Or rerun the review: `arc review local prepare`, called again, returns this pending review "
  + "with its stored instructions for a fresh evaluator of the same kind, whose result is attested here under its own "
  + "`reviewRunId`. For another kind of evaluator, cancel this review and prepare it again.";

function unanswered(statements: EvaluatorStatements): string[] {
  return (["sessionFiles", "otherReviews", "workedIn", "given", "workedOnChange"] as const)
    .flatMap(name => statements[name] === undefined ? [`\`${name}\` unanswered`]
      : statements[name] === "cannot-say" ? [`\`${name}\` answered "cannot-say"`] : []);
}

function missingAnswers(result: NormalizedLocalReviewResult): string {
  const disclosure = result.disclosure;
  if (disclosure === undefined) return "The result carries no disclosure.";
  const accounts = [["the evaluator", disclosure.statements] as const,
    ...(disclosure.contributors ?? []).map(({ reviewRunId, statements }) => [`contributor ${reviewRunId}`, statements] as const)];
  const gaps = accounts.flatMap(([who, statements]) => unanswered(statements).map(gap => `${who} left ${gap}`));
  return `The disclosure is incomplete: ${gaps.join("; ")}.`;
}

/** The runs whose reports one evaluator names as handed to it from this pass. */
function assignedRuns(statements: EvaluatorStatements): string[] {
  if (!Array.isArray(statements.otherReviews)) return [];
  return statements.otherReviews.flatMap(({ origins, samePassRunId }) =>
    origins.includes("assigned") && samePassRunId !== undefined ? [samePassRunId] : []);
}

/** One way a chunked disclosure fails to account for its pass, and what the caller can do about it. */
export interface SamePassGap {
  kind: keyof typeof SAME_PASS_CONTINUATIONS;
  text: string;
}

const SAME_PASS_CONTINUATIONS = {
  "unnamed-own-pass": ["Ask the aggregate's evaluator to name in `otherReviews` each report of this pass it was handed, "
    + "as `assigned` with its writer's `samePassRunId`, then attest its result again. Where it cannot, rerun the "
    + "aggregate."],
  "repeated-run": ["List each contributor's disclosure once. Where two runs reported one `reviewRunId`, rerun one of "
    + "them under a new `reviewRunId`, with every report that read its report, then attest the new aggregate's result."],
  "aggregate-run": ["Keep the aggregate's own disclosure out of the contributor list. Where a contributor's run "
    + "reported the aggregate's `reviewRunId`, rerun the aggregate under a new one, then attest its result."],
  "missing-writer": ["Add each missing contributor's disclosure to the list under its `reviewRunId`, then attest the "
    + "aggregate's result again.", "Where a contributor cannot give one, rerun it and every report that read its "
    + "report, then attest the new aggregate's result."],
} as const satisfies Record<string, readonly string[]>;

/**
 * Find where a disclosure fails to account for the reports of its own pass.
 *
 * @param disclosure - The aggregate's disclosure, with its contributors
 * @param scopeMode - How the review was prepared
 * @param aggregateRunId - The attested result's own run
 * @returns Each failure, empty when every report named as assigned from this pass has its writer's disclosure
 */
export function samePassDisclosureGaps(disclosure: EvaluatorDisclosure, scopeMode: ReviewScopeMode,
  aggregateRunId: string): SamePassGap[] {
  const contributors = disclosure.contributors ?? [];
  const gaps: SamePassGap[] = [];
  if (scopeMode === "chunked" && assignedRuns(disclosure.statements).length === 0) {
    gaps.push({ kind: "unnamed-own-pass", text: "the aggregate names no report of its own pass as assigned" });
  }
  const runs = contributors.map(({ reviewRunId }) => reviewRunId);
  for (const run of new Set(runs.filter((run, index) => runs.indexOf(run) !== index))) {
    gaps.push({ kind: "repeated-run", text: `two contributors report run ${run}` });
  }
  if (runs.includes(aggregateRunId)) {
    gaps.push({ kind: "aggregate-run", text: `a contributor reports the aggregate's run ${aggregateRunId}` });
  }
  const accounts = [disclosure.statements, ...contributors.map(({ statements }) => statements)];
  for (const run of new Set(accounts.flatMap(assignedRuns))) {
    if (!runs.includes(run)) gaps.push({ kind: "missing-writer", text: `no contributor disclosure for assigned run ${run}` });
  }
  return gaps;
}

function samePassStop(gaps: readonly SamePassGap[], disclosureLine: string): LocalAttestDisclosureStop {
  return { state: "disclosure-missing", disclosureLine,
    condition: `The disclosure does not account for this pass's reports: ${gaps.map(({ text }) => text).join("; ")}.`,
    continuations: [...new Set(gaps.map(({ kind }) => kind))].flatMap(kind => SAME_PASS_CONTINUATIONS[kind]) };
}

/**
 * Check a complete result's disclosure, last before its receipt is published.
 *
 * @param input - The normalized result, the request's acceptance, the digest, and the active local identity
 * @returns The stop to return, or null when the result may be recorded
 * @throws LocalAttestDisclosureInputError for an acceptance from someone other than the active local identity, or for
 * an acceptance sent with a result that needs none
 */
export function checkLocalAttestDisclosure(input: {
  result: NormalizedLocalReviewResult;
  acceptance?: SeparationAcceptance;
  resultDigest: CanonicalDigest;
  activeIdentity: string;
  scopeMode: ReviewScopeMode;
}): LocalAttestDisclosureStop | null {
  const { result, acceptance, resultDigest } = input;
  const disclosureLine = renderEvaluatorDisclosureLine(result.disclosure);
  const disclosure = result.disclosure;
  const label = disclosure === undefined ? null : deriveEvaluatorLabel(disclosure);
  if (disclosure === undefined || label === null) return { state: "disclosure-missing", condition: missingAnswers(result), disclosureLine,
    continuations: ["Ask the evaluator for the missing answers, then attest its result again with them.",
      "Where it cannot give them, rerun the review. `arc review local prepare`, called again, returns this pending "
        + "review with its stored instructions for a fresh evaluator of the same kind."] };
  const gaps = samePassDisclosureGaps(disclosure, input.scopeMode, result.reviewRunId);
  if (gaps.length > 0) return samePassStop(gaps, disclosureLine);
  if (label === "author-run") return { state: "author-run", disclosureLine,
    condition: "The disclosure shows an author's run: an evaluator worked on the change, or continues a conversation "
      + "that did. It cannot count, and no acceptance can make it count.",
    continuations: ["Rerun the review with an evaluator that did not work on the change. `arc review local prepare`, "
      + "called again, returns this pending review with its stored instructions; for another kind of evaluator, cancel "
      + "this review and prepare it again."] };
  if (label === "independent") {
    if (acceptance !== undefined) throw new LocalAttestDisclosureInputError("an acceptance applies only to a separation failure");
    return null;
  }
  if (acceptance?.resultDigest !== resultDigest) return { state: "separation-failure", disclosureLine, resultDigest,
    condition: "The disclosure shows the caller's reasoning reached the evaluator, so the result counts only with the "
      + "Owner's acceptance of exactly this result on this prepared review.",
    continuations: ["Show the Owner the disclosure line. With the Owner's acceptance, attest this same result again "
      + "with `acceptance`: `acceptedBy`, `acceptedAt` and this `resultDigest`.", RERUN_SAME_KIND] };
  if (acceptance.acceptedBy !== input.activeIdentity) {
    throw new LocalAttestDisclosureInputError("acceptance acceptor is not the active local identity");
  }
  return null;
}

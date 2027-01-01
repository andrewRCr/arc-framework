/** Cross-record admission for immutable review decisions. */
import type { BrokenRule, WriteCheckInput } from "../../../write-check.js";
import { brokenRule } from "../../rule-support.js";
import { readDecisionCheckHistory } from "./history.js";
import { parseReviewDecision, decodeReviewDecision } from "./parser.js";
import { reviewDecisionKey } from "./key.js";
import { decodeReviewOutcome } from "../outcome/parser.js";
import type { ReviewDecision } from "./schema.js";
import { laneSubjectOwnerMatches } from "../../../../../scripts/review-gate/core/lane-admission.js";
import { reviewOutcomeLaunchRequestId } from "../launch/request-id.js";
import { isLiveReviewVehicle } from "../live-vehicle.js";
import { sameOwner } from "../../../identity.js";
import { decodeReviewLaunch } from "../launch/schema.js";
import { followsCancelledRead, heldPassRequests, hasNamedStop, launchedPassConclusion, type HeldPassChoice } from "./held-additional-pass.js";
import { sameAdditionalPassBasis } from "../../../../../scripts/review-gate/policy/review-additional-pass.js";

/** Check the decision's key, producer, and withdrawal authority against the proposed record set. */
export async function checkReviewDecision(input: WriteCheckInput): Promise<readonly BrokenRule[]> {
  if (input.next === undefined) return [brokenRule("review.decision.removal", "Review decisions cannot be removed.",
    "Preserve this decision and record a withdrawal decision to retract it.")];
  const value = parseReviewDecision(input.next.content);
  if (value === null) return [];
  const rules = input.reference.key === reviewDecisionKey(value) ? [] : [brokenRule("review.decision.key",
    "The decision key differs from its content identity.", "Store the decision under its computed key.")];
  if (value.choice.kind === "held-additional-pass") return [...rules, ...await checkHeldPass(input, value.choice)];
  if (value.choice.kind === "local-result-confirmed") return [...rules, ...await checkLocalResult(input, value)];
  if (value.choice.kind !== "withdrawal") return [...rules, ...await checkApprovedFixProducer(input, value)];
  const history = await readDecisionCheckHistory(input, "review/decision", decodeReviewDecision);
  if (history.status !== "known") return [...rules, history.rule];
  const targetKey = value.choice.decisionKey;
  const target = history.entries.find(({ key }) => key === targetKey)?.value;
  if (target?.choice.kind === "held-additional-pass") rules.push(brokenRule("review.decision.hold-withdrawal",
    "A held pass cannot be withdrawn.", "Conclude the complete pass or record an Owner-accepted stop naming it."));
  if (target?.choice.kind === "local-result-confirmed") rules.push(brokenRule("review.decision.confirmation",
    "A completed head observation cannot be withdrawn.", "Keep the confirmation with its exact receipt."));
  if (target === undefined || target.choice.kind === "withdrawal") rules.push(brokenRule("review.decision.withdrawal-target",
    "A withdrawal must name a non-withdrawal decision on the same work item.", "Choose an existing decision on this work item."));
  if (target?.choice.kind !== "extra-pass" || target.choice.precondition.kind !== "approved-fix") return rules;
  if (value.decidedBy !== target.decidedBy) rules.push(brokenRule("review.decision.withdrawal-decider",
    "Only the original authorizer may withdraw this approved-fix pass.", "Record the withdrawal with the original authorizer."));
  const outcomes = await readDecisionCheckHistory(input, "review/outcome", decodeReviewOutcome);
  if (outcomes.status !== "known") return [...rules, outcomes.rule];
  if (outcomes.entries.some(({ value: outcome }) => outcome.admittedBy === targetKey)) {
    rules.push(brokenRule("review.decision.withdrawal-consumed", "An ended attempt already cites this approved-fix admission.",
      "Keep the consumed decision and use its permitted retry or successor continuation."));
  }
  return rules;
}

const invalidHoldBasis = () => brokenRule("review.decision.hold-basis",
  "The held pass does not have the exact confirmed producer or accepted stop it follows.",
  "Resolve the current review lane and record the Owner's choice using its standing producer or stop.");

async function checkHeldPass(input: WriteCheckInput, choice: HeldPassChoice): Promise<readonly BrokenRule[]> {
  if (!sameOwner(input.reference.owner, choice.owner)) return [brokenRule("review.decision.hold-owner",
    "The held pass belongs to a different work-item generation.",
    "Record the Owner's choice in the linked checkout of the work item named by this decision.")];
  const history = await readDecisionCheckHistory(input, "review/decision", decodeReviewDecision);
  if (history.status !== "known") return [history.rule];
  const related = history.entries.filter(({ key }) => key !== input.reference.key);
  const prior = related.flatMap(({ key, value }) => value.choice.kind === "held-additional-pass"
    && isLiveReviewVehicle(choice.vehicle, value.choice.vehicle)
    && value.choice.repositoryId === choice.repositoryId && sameOwner(value.choice.owner, choice.owner)
    ? [{ key, choice: value.choice }] : []).sort((a, b) => b.choice.generation - a.choice.generation)[0];
  if (choice.generation !== (prior?.choice.generation ?? 0) + 1
    || (prior !== undefined && sameAdditionalPassBasis(choice.basis, prior.choice.basis))) {
    return [brokenRule("review.decision.hold-generation", "The held pass must follow the previous choice on a new basis.",
      "Reuse the recorded held pass or resolve the updated lane before recording a new choice.")];
  }
  const decisions = related.map(({ value }) => value);
  const pendingPrior = prior !== undefined && !hasNamedStop(prior.choice, prior.key, decisions) ? prior : undefined;
  if (choice.basis.kind === "accepted-stop") {
    const key = choice.basis.decisionKey;
    const stop = related.find(entry => entry.key === key)?.value.choice;
    if (stop?.kind !== "accepted-stop" || stop.offer.repositoryId !== choice.repositoryId || stop.offer.vehicle !== choice.vehicle
      || !sameOwner(stop.offer.owner, choice.owner) || stop.offer.passCount !== choice.completedPasses
      || decisions.some(value => value.choice.kind === "withdrawal" && value.choice.decisionKey === key)) return [invalidHoldBasis()];
    if (pendingPrior === undefined) return [];
  }
  return checkHeldProducer(input, choice, decisions, pendingPrior);
}

async function checkHeldProducer(input: WriteCheckInput, choice: HeldPassChoice, decisions: readonly ReviewDecision[],
  prior: { key: string; choice: HeldPassChoice } | undefined): Promise<readonly BrokenRule[]> {
  const launches = await readDecisionCheckHistory(input, "review/launch", decodeReviewLaunch);
  if (launches.status !== "known") return [launches.rule];
  const endings = await readDecisionCheckHistory(input, "review/outcome", decodeReviewOutcome);
  if (endings.status !== "known") return [endings.rule];
  const reads = launches.entries.map(({ value }) => value);
  if (prior !== undefined && followsCancelledRead(choice.basis, prior, { launches: reads, decisions,
    outcomes: endings.entries.map(({ value }) => value) })) return [];
  if (prior !== undefined) {
    const named = heldPassRequests(prior.choice, prior.key, reads);
    if (!endings.entries.some(({ value }) => launchedPassConclusion(prior.choice, named, value, decisions, true))) {
      return [brokenRule("review.decision.hold-outstanding", "An additional pass for this change is still outstanding.",
        "Reuse the existing hold until its complete pass or named stop concludes it.")];
    }
  }
  const basis = choice.basis;
  if (basis.kind === "accepted-stop") return [];
  const requests = heldPassRequests(choice, undefined, reads);
  return endings.entries.some(({ value }) => value.attemptId === basis.producerId
    && launchedPassConclusion(choice, requests, value, decisions, false)) ? [] : [invalidHoldBasis()];
}

async function checkLocalResult(input: WriteCheckInput, value: ReviewDecision): Promise<readonly BrokenRule[]> {
  const choice = value.choice;
  if (choice.kind !== "local-result-confirmed") return [];
  const history = await readDecisionCheckHistory(input, "review/outcome", decodeReviewOutcome);
  if (history.status !== "known") return [history.rule];
  const result = history.entries.find(({ key }) => key === choice.outcomeKey)?.value;
  if (result?.local?.receipt !== undefined && result.lane === value.lane && result.target.headSha === value.subject.headSha
    && laneSubjectOwnerMatches(result.lineage, value.subject.lineage)
    && reviewOutcomeLaunchRequestId(result) === choice.requestId) return [];
  return [brokenRule("review.decision.confirmed-result",
    "The local result confirmation does not match its stored receipt.",
    "Restore the exact receipt outcome and replay the local attestation at its head.")];
}

async function checkApprovedFixProducer(input: WriteCheckInput, value: ReviewDecision): Promise<readonly BrokenRule[]> {
  if (value.choice.kind !== "extra-pass" || value.choice.precondition.kind !== "approved-fix") return [];
  const precondition = value.choice.precondition;
  const history = await readDecisionCheckHistory(input, "review/outcome", decodeReviewOutcome);
  if (history.status !== "known") return [history.rule];
  const producer = history.entries.find(({ value: outcome }) => outcome.attemptId === precondition.producerId
    && outcome.target.repositoryId === precondition.repositoryId && outcome.lane === value.lane
    && laneSubjectOwnerMatches(outcome.lineage, value.subject.lineage)
    && outcome.target.headSha === precondition.originatingHeadSha
    && (outcome.lineage.kind !== "delivery-member" && outcome.lane !== "frontline"
      || outcome.logicalPass === precondition.exhaustedPassCount)
    && (outcome.outcome === "clean" || outcome.outcome === "findings"));
  return producer === undefined ? [brokenRule("review.decision.approved-fix-producer",
    `Approved-fix producer ${precondition.producerId} does not match a stored finished outcome for this decision.`,
    "Restore the original producer outcome or correct the authorization binding before retrying.")] : [];
}

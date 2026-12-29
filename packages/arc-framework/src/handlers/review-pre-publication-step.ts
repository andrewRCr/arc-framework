/**
 * the command a design unit's open pre-publication runs next, before its own re-entry.
 *
 * pre-publication reads what review at this head still owes; the read itself runs elsewhere. Where a local source is
 * selected, that is the local read with the author's criteria walk attached, and otherwise the launch that records the
 * walk alone. The re-entry replays the author's judgments and stays the return once the reads are done.
 *
 * @module
 */
import { readConfigSettings } from "../lib/config/status-reader.js";
import type { Store } from "../lib/store/contract.js";
import type { OwnerIdentity } from "../lib/store/identity.js";
import { listLiveReviewLaunches } from "../lib/store/kinds/review/launch/access.js";
import { reviewContinuation, type ReviewContinuation } from "../scripts/review-gate/core/review-continuation.js";
import { LOCAL_PREPARE_ARGV } from "../scripts/review-gate/core/review-local-continuations.js";
import { resolveConfiguredLanePolicy } from "../scripts/review-gate/policy/lane-policy-config.js";
import { PrePublicationLaneJudgmentsSchema } from "../scripts/review-gate/policy/pre-publication-request.js";
import type { ReviewResolveEnvelope } from "../scripts/review-gate/policy/review-policy-driver.js";
import { REVIEW_SOURCE_CAPABILITIES } from "../scripts/review-gate/policy/review-source-eligibility.js";
import { LocalReviewRoutingInputSchema } from "../scripts/review-gate/policy/routing-schema.js";
import type { ReviewClosure } from "../scripts/review-gate/review-closure-schema.js";
import { closureStopOffer, localReadInvocation, PREPARE_SUPPLY } from "../scripts/review-gate/review-resolve-continuations.js";
import type { ReviewPrePublicationJudgment } from "./review-pre-publication-replay.js";

const LAUNCH_ARGV = ["arc", "review", "launch", "-"] as const;
const SIZING = "The sizedAt binding `arc review changeset resolve` with forLaunch returns at this head.";
const MARKS = "The author's criteria walk: a mark for each Success Criterion at this head.";

/** the launches this unit has recorded and the reader its project configures, as its next step reads them */
export interface UnitLaunches {
  /** whether the unit has launched at any head */
  some: boolean;
  /** whether a launch stands at this head */
  atHead: boolean;
  /** whether publication waits on a launch no code read would bring first: the unit's own, or a published head's for a held pass */
  owed: boolean;
  /** whether the project configures a local reader */
  readsLocally: boolean;
}

/**
 * read whether the unit has launched, whether publication waits on a launch, and whether it can read locally.
 *
 * once published, a held pass the pull request runs is requested under a launch at the head, which carries the author's marks.
 */
export async function readUnitLaunches(input: { cwd: string; store: Store; owner: OwnerIdentity },
  at: { repositoryId: string; headSha: string; published: boolean; closure: ReviewClosure }): Promise<UnitLaunches> {
  const [launches, { settings }] = await Promise.all([listLiveReviewLaunches(input.store, input.owner), readConfigSettings(input.cwd)]);
  const own = launches.map(({ value }) => value).filter(launch => launch.repositoryId === at.repositoryId);
  const { sources } = resolveConfiguredLanePolicy({ lane: "standard", settings });
  const atHead = own.some(({ binding }) => (binding.kind === "singleton" ? binding.singleton.headSha : binding.headSha) === at.headSha);
  const { owedOnPullRequest } = at.closure;
  const holds = owedOnPullRequest !== undefined && "decisionKey" in owedOnPullRequest;
  const firstWalk = at.closure.blockers.some(blocker => blocker.kind === "criteria-launch-required" && blocker.launchId === undefined);
  return { some: !firstWalk && own.length > 0, atHead,
    owed: firstWalk || (at.published && holds && !atHead),
    readsLocally: sources.some(source => REVIEW_SOURCE_CAPABILITIES[source]?.nextAction === "local-prepare") };
}

/** the lane positions at which the head waits on a launch and not on an answer, a result or an Owner's decision */
const AWAITS_LAUNCH: ReadonlySet<string> = new Set(["ready", "awaiting-change-request", "unavailable", "no-op", "owner-accepted", "pass-complete"]);

/** whether the lane's policy leaves the next look to a local source */
function selectsLocalRead(policy: ReviewResolveEnvelope | null): boolean {
  if (policy === null || !(policy.state === "ready" || policy.state === "coverage-required" || policy.state === "chunk-pending")) return false;
  return REVIEW_SOURCE_CAPABILITIES[policy.payload.sourceId]?.nextAction === "local-prepare";
}

/** the change set's routing judgments the call already holds, in the form a local read takes them */
function routingFacts(changeSet: unknown): object | undefined {
  if (typeof changeSet !== "object" || changeSet === null) return undefined;
  const { changeSetState, ...facts } = changeSet as Record<string, unknown>;
  void changeSetState;
  const parsed = LocalReviewRoutingInputSchema.safeParse(facts);
  return parsed.success ? parsed.data : undefined;
}

/** the lane judgments a step carries on from the call */
function laneJudgments(judgment: ReviewPrePublicationJudgment) {
  const { scopeMode, invocation, ceilingOverride } = PrePublicationLaneJudgmentsSchema.parse(judgment.lanes ?? {}).standard ?? {};
  return { scopeMode, invocation, ceilingOverride };
}

/** a launch's own members at this head: a unit's first launch is its criteria walk */
function launchMembers(judgment: ReviewPrePublicationJudgment, launches: UnitLaunches) {
  const { scopeMode } = laneJudgments(judgment);
  return { schemaVersion: 1, purpose: launches.some ? "follow-up" : "criteria-walk", ...(scopeMode === undefined ? {} : { scope: scopeMode }) };
}

/**
 * the local code read at this head, whose launch carries the author's criteria walk.
 *
 * @param invariant - What the head owes.
 * @param call - The call's judgments, and the unit's launches.
 * @param complete - Whether the read is the whole pass the Owner holds, whose coverage is already chosen.
 */
export function localReadStep(invariant: string, call: { judgment: ReviewPrePublicationJudgment; launches: UnitLaunches; closure?: ReviewClosure },
  complete: boolean): ReviewContinuation {
  const facts = routingFacts(call.judgment.changeSet);
  const { invocation, ...judgments } = laneJudgments(call.judgment);
  const held = complete ? call.closure?.blockers.find(blocker => blocker.kind === "additional-pass-owed") : undefined;
  const policyJudgment = { ...judgments, invocation: localReadInvocation(invocation), additionalPassAuthorization: held?.localAuthorization };
  return reviewContinuation({ invariant, correction: "Prepare the local read", argv: LOCAL_PREPARE_ARGV,
    stdin: { schemaVersion: 1, launch: launchMembers(call.judgment, call.launches), ...(facts === undefined ? {} : { routingFacts: facts }),
      ...(Object.values(policyJudgment).every(value => value === undefined) ? {} : { policyJudgment }),
      ...(complete ? { coverageAdmission: { requestedCoverage: "complete" } } : {}) },
    supply: [...PREPARE_SUPPLY.filter(({ path }) => facts === undefined || path[0] !== "routingFacts"),
      { path: ["launch", "sizedAt"], detail: SIZING }, { path: ["launch", "marks"], detail: MARKS }] });
}

/**
 * name the step an open pre-publication waits on.
 *
 * @param input - The lane's policy and closure at this head, the call's judgments, and the unit's launches.
 * @returns The stop's offer where no reader can run what is owed, the local read, or the launch; nothing where only the
 *   re-entry advances, as once the head's launch stands.
 */
export function pendingReviewStep(input: { policy: ReviewResolveEnvelope | null; closure: ReviewClosure;
  judgment: ReviewPrePublicationJudgment; launches: UnitLaunches }): ReviewContinuation | undefined {
  const { policy, closure, judgment, launches } = input;
  const stop = closureStopOffer(closure);
  if (stop !== undefined) return stop;
  if (selectsLocalRead(policy)) {
    return localReadStep("This head's code read is a local one, and its launch carries the author's criteria walk.", input,
      closure.blockers.some(blocker => blocker.kind === "additional-pass-owed"));
  }
  if ((launches.atHead && launches.some) || policy === null || !AWAITS_LAUNCH.has(policy.state)) return undefined;
  const { invocation } = laneJudgments(judgment);
  // the launch routes by the project's order on its own, so an explicit choice that waits for the pull request goes with it
  const codeSource = policy.state === "awaiting-change-request" && invocation?.mode === "force" ? { codeSource: invocation.sourceId } : {};
  return launchStep("Review at this head starts from its launch, which records the author's criteria walk.", input, codeSource);
}

/**
 * the launch at this head, which records the author's marks and what the pull request still owes a read.
 *
 * @param invariant - What the head owes.
 * @param call - The call's judgments, and the unit's launches.
 * @param options - The chosen reader or a fresh criteria walk.
 */
export function launchStep(invariant: string, call: { judgment: ReviewPrePublicationJudgment; launches: UnitLaunches },
  options: { codeSource?: string; purpose?: "criteria-walk" } = {}): ReviewContinuation {
  return reviewContinuation({ invariant, correction: "Launch it", argv: LAUNCH_ARGV,
    stdin: { ...launchMembers(call.judgment, call.launches), ...options },
    supply: [{ path: ["sizedAt"], detail: SIZING }, { path: ["marks"], detail: MARKS }] });
}

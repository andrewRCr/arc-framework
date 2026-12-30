/** Record and resolve the Owner's stored ceiling and additional review-pass judgments. */
import { reviewFactListingError } from "../../../lib/store/kinds/review/fact-access.js";
import { resolveIdentity } from "../../../lib/git/identity.js";
import type { ReviewInvocationInput } from "./invocation.js";
import { ReviewDecisionSchema, type ReviewDecision } from "../../../lib/store/kinds/review/decision/schema.js";
import { reviewDecisionKey } from "../../../lib/store/kinds/review/decision/key.js";
import { liveExtraPasses, withdrawnExtraPassKeys } from "./native-extra-pass-reach.js";
import type { ReviewLaneJudgment } from "../policy/review-policy-driver.js";
import { requestedExtraPasses, refuseExtraPass, refuseAdditionalPassBinding,
  type ExtraPassChoice, type RequestedExtraPass } from "./native-extra-pass-input.js";
import type { ReviewPolicyRequest, ReviewCeilingOverride, ReviewAdditionalPassAuthorization } from "../policy/review-policy-driver.js";
import type { NativeReviewFactPorts } from "../core/ports.js";
import type { ReviewResult } from "../core/review-result.js";
import { canonicalize } from "../../../lib/kernel/index.js";
import type { LaunchedReviewPassProgress } from "../core/review-pass-allocation.js";
import { hasNamedStop, readHeldPassState } from "../../../lib/store/kinds/review/decision/held-additional-pass.js";
import { corroborateLocalReviewOwner, readLocalReviewLiveContext } from "../hosts/local/live-context.js";
import { resolveLocalReviewVehicle } from "../hosts/local/review-authority.js";
import { readReviewLaunchHead } from "./review-launch-source.js";
import { sameOwner } from "../../../lib/store/identity.js";
import { withRepositoryReviewOperationLock } from "../hosts/local/git-common-state.js";
import { additionalPassBasis, sameAdditionalPassBasis, type HeldAdditionalPassBasis } from "../policy/review-additional-pass.js";
import { projectedCeilingPass } from "../policy/review-ceiling-override.js";
import { consistentReviewDecisionReference } from "../policy/review-grant-references.js";
import { readLatestReviewStartingPointEvidence } from "../../../lib/store/kinds/review/launch/starting-point.js";
import { readAcceptedStop } from "../../../lib/store/kinds/review/decision/accepted-stop.js";
import { createReviewOutcomePort } from "../../../lib/store/kinds/review/outcome/access.js";
import { olderReviewProducer, usesLaunchedReviewAuthority } from "./accepted-stop-policy.js";

export interface NativeExtraPassInput {
  facts: Pick<NativeReviewFactPorts, "decisions" | "readProjectId" | "readLaunchedPassProgress">;
  repositoryId: string;
  launchedOnly?: boolean;
  subject: ReviewDecision["subject"];
  lane: ReviewDecision["lane"];
  completedPasses: number;
  nextLogicalPass?: number;
  terminalLogicalPass?: number;
  refusedAfter?: LaunchedReviewPassProgress["refusedAfter"];
  policyTarget: ReviewPolicyRequest["target"];
  ceilingOverride?: ReviewCeilingOverride;
  additionalPassAuthorization?: ReviewAdditionalPassAuthorization;
  judgment?: ReviewLaneJudgment;
  actor?: string;
  now?: string;
}
export interface NativeExtraPassResolution {
  judgment?: ReviewLaneJudgment;
}

/** Resolve a lane's stored extra-pass authority before applying pure review policy. */
export async function resolveNativeExtraPassJudgment(input: NativeExtraPassInput): Promise<NativeExtraPassResolution> {
  const decisions = await readLiveExtraPassDecisions(input);
  await requireLaunchedGrantProducer(input);
  const requests = requestedExtraPasses(input);
  await validateExtraPassReferences(input, decisions, requests);
  for (const request of requests) {
    if (request.decisionKey !== undefined) continue;
    const recorded = await recordExtraPassDecision(input, request.choice, decisions);
    if (!decisions.some(value => reviewDecisionKey(value) === reviewDecisionKey(recorded))) decisions.push(recorded);
  }
  const live = liveExtraPasses(decisions, input);
  const ceiling = input.judgment?.ceilingOverride?.conditionalPassAuthorizationId === undefined
    && input.ceilingOverride?.conditionalPassAuthorizationId === undefined
    ? live.find(value => value.choice.kind === "extra-pass" && value.choice.precondition.kind === "ceiling") : undefined;
  const additional = live.find(value => value.choice.kind === "extra-pass" && value.choice.precondition.kind === "additional");
  const { ceilingOverride: carriedCeiling, additionalPassAuthorization: carriedAdditional, ...routing } = input.judgment ?? {};
  void carriedAdditional;
  const judgment = { ...routing,
    ...(carriedCeiling?.conditionalPassAuthorizationId === undefined ? {} : { ceilingOverride: carriedCeiling }),
    ...(ceiling?.choice.kind !== "extra-pass" ? {} : {
    ceilingOverride: { exhaustedPassCount: ceiling.choice.passCount, nextPass: projectedCeilingPass(input, ceiling.choice.passCount), decisionKey: reviewDecisionKey(ceiling) },
  }), ...(additional?.choice.kind !== "extra-pass" || additional.choice.precondition.kind !== "additional"
    || additional.subject.headSha === null ? {} : { additionalPassAuthorization: {
      headSha: additional.subject.headSha, precedingProducerId: additional.choice.precondition.precedingProducerId,
      completedPasses: input.completedPasses, nextPass: input.nextLogicalPass ?? input.completedPasses + 1, decisionKey: reviewDecisionKey(additional),
    } }) };
  return Object.keys(judgment).length === 0 ? {} : { judgment };
}

/** Require each supplied ordinary decision reference to name the live grant of its kind within this invocation's reach. */
export async function validateNativeExtraPassReferences(input: NativeExtraPassInput): Promise<void> {
  await requireLaunchedGrantProducer(input);
  await validateExtraPassReferences(input, await readLiveExtraPassDecisions(input), requestedExtraPasses(input));
}

/** Compare replayed ordinary inputs with exact existing live authority without recording or renewing a grant. */
export async function recordedNativeExtraPassJudgmentMatches(input: NativeExtraPassInput): Promise<boolean> {
  const decisions = await readLiveExtraPassDecisions(input);
  let requests: RequestedExtraPass[];
  const additional = input.additionalPassAuthorization ?? input.judgment?.additionalPassAuthorization;
  if (additional?.basis !== undefined && input.ceilingOverride === undefined && input.judgment?.ceilingOverride === undefined) {
    const latest = decisions.filter(({ choice }) => choice.kind === "held-additional-pass" && choice.repositoryId === input.repositoryId)
      .sort((a, b) => heldGeneration(b) - heldGeneration(a))[0];
    return latest?.choice.kind === "held-additional-pass"
      && sameAdditionalPassBasis(latest.choice.basis, additional.basis)
      && (additional.decisionKey === undefined || reviewDecisionKey(latest) === additional.decisionKey);
  }
  try { requests = requestedExtraPasses(input); }
  catch (error) {
    if (error instanceof Error && "code" in error && error.code === "invalid-input") return false;
    throw error;
  }
  const live = liveExtraPasses(decisions, input);
  return requests.length > 0 && requests.every(request => live.some(value =>
    canonicalize(value.subject) === canonicalize(input.subject)
    && value.choice.kind === "extra-pass" && ordinaryChoiceMatches(value.choice, request.choice)
    && (request.decisionKey === undefined || request.decisionKey === reviewDecisionKey(value))));
}

function heldGeneration(value: ReviewDecision): number {
  return value.choice.kind === "held-additional-pass" ? value.choice.generation : 0;
}

function ordinaryChoiceMatches(left: ExtraPassChoice, right: ExtraPassChoice): boolean {
  if (left.precondition.kind === "approved-fix" || right.precondition.kind === "approved-fix"
    || left.passCount !== right.passCount || left.precondition.kind !== right.precondition.kind) return false;
  return right.precondition.kind !== "additional" || left.precondition.kind === "additional"
    && left.precondition.precedingProducerId === right.precondition.precedingProducerId;
}

async function readExtraPassDecisions(input: NativeExtraPassInput): Promise<ReviewDecision[]> {
  if (await input.facts.readProjectId() !== input.repositoryId) throw new Error("Restore the selected review project's identity, then retry its extra-pass judgment.");
  const listing = await input.facts.decisions.list();
  if (listing.status !== "complete") throw reviewFactListingError(listing);
  return listing.records.map(({ value }) => value);
}

async function readLiveExtraPassDecisions(input: NativeExtraPassInput): Promise<ReviewDecision[]> {
  const decisions = await readExtraPassDecisions(input);
  if (input.launchedOnly !== true) return decisions;
  const live = await Promise.all(decisions.map(async value => {
    const choice = value.choice;
    if (choice.kind !== "extra-pass" || choice.precondition.kind !== "additional") return value;
    return await input.facts.readLaunchedPassProgress?.(choice.precondition.precedingProducerId) === undefined ? undefined : value;
  }));
  return live.filter(value => value !== undefined);
}

async function requireLaunchedGrantProducer(input: NativeExtraPassInput): Promise<void> {
  if (input.launchedOnly !== true) return;
  const additional = input.additionalPassAuthorization ?? input.judgment?.additionalPassAuthorization;
  const authorizationId = (input.ceilingOverride ?? input.judgment?.ceilingOverride)?.conditionalPassAuthorizationId;
  const conditional = authorizationId === undefined ? null : await input.facts.decisions.read(authorizationId);
  const choice = conditional?.value.choice;
  const fixProducerId = choice?.kind === "extra-pass" && choice.precondition.kind === "approved-fix"
    ? choice.precondition.producerId : undefined;
  for (const producerId of new Set([additional?.precedingProducerId, fixProducerId])) {
    if (producerId !== undefined && await input.facts.readLaunchedPassProgress?.(producerId) === undefined) throw olderReviewProducer();
  }
}

async function validateExtraPassReferences(input: NativeExtraPassInput, decisions: readonly ReviewDecision[], requests: readonly RequestedExtraPass[]): Promise<void> {
  const live = liveExtraPasses(decisions, input);
  for (const request of requests) {
    if (request.decisionKey === undefined) continue;
    const record = await input.facts.decisions.read(request.decisionKey);
    const selected = live.find(value => value.choice.kind === "extra-pass"
      && value.choice.precondition.kind === request.choice.precondition.kind);
    if (record === null || selected === undefined || reviewDecisionKey(selected) !== request.decisionKey) {
      refuseExtraPass("The extra-pass decision reference is missing, stale, superseded, withdrawn, or outside this target's reach.");
    }
    const choice = record.value.choice;
    if (choice.kind !== "extra-pass" || choice.precondition.kind !== request.choice.precondition.kind
      || choice.passCount !== request.choice.passCount || (choice.precondition.kind === "additional"
        && request.choice.precondition.kind === "additional" && choice.precondition.precedingProducerId !== request.choice.precondition.precedingProducerId)) {
      refuseExtraPass("The extra-pass decision reference does not match the supplied grant values.");
    }
  }
}

async function recordExtraPassDecision(input: NativeExtraPassInput, choice: ExtraPassChoice, decisions: readonly ReviewDecision[]): Promise<ReviewDecision> {
  if (input.actor === undefined || input.now === undefined || input.subject.headSha === null || input.subject.subjectDigest === null) {
    throw new Error("Resolve the active identity and exact review subject before recording its extra pass.");
  }
  const value = ReviewDecisionSchema.parse({ schemaVersion: 1, subject: input.subject, lane: input.lane,
    choice,
    decidedBy: input.actor, decidedAt: input.now, basis: null });
  const key = reviewDecisionKey(value);
  if (withdrawnExtraPassKeys(decisions).has(key)) refuseExtraPass("This extra-pass decision was withdrawn.");
  const prior = await input.facts.decisions.read(key);
  if (prior !== null && !liveExtraPasses(decisions, input).some(value => reviewDecisionKey(value) === key)) {
    refuseExtraPass("The stored extra-pass decision is superseded or outside this target's reach; restore current live authority and retry.");
  }
  return prior?.value ?? (await input.facts.decisions.create(value)).value;
}

/** Resolve the active identity only when this invocation supplies a new ordinary extra-pass choice. */
export async function resolveNativeInvocationExtraPassJudgment(
  invocation: ReviewInvocationInput,
  facts: NativeExtraPassInput["facts"],
  input: Omit<NativeExtraPassInput, "facts" | "actor" | "now">,
): Promise<NativeExtraPassResolution> {
  const change = await heldPassCheckout(invocation, input);
  const bound = { ...input, facts, launchedOnly: change !== undefined };
  const hold = change === undefined ? undefined : await resolveInvocationHold(change, bound);
  if (hold === undefined) {
    const requests = requestedExtraPasses(bound);
    const actor = requests.some(request => request.decisionKey === undefined) ? await invocationIdentity(invocation) : undefined;
    return resolveNativeExtraPassJudgment({ ...bound, actor: actor ?? undefined, now: new Date().toISOString() });
  }
  const { additionalPassAuthorization, ...judgment } = input.judgment ?? {};
  void additionalPassAuthorization;
  const other = await resolveNativeExtraPassJudgment({ ...bound, judgment, additionalPassAuthorization: undefined,
    actor: input.ceilingOverride !== undefined || judgment.ceilingOverride !== undefined ? (await invocationIdentity(invocation)) ?? undefined : undefined,
    now: new Date().toISOString() });
  if (hold.outstanding === undefined) return other;
  const { value } = hold.outstanding;
  return { judgment: { ...other.judgment, additionalPassAuthorization: {
    headSha: input.policyTarget.headSha, basis: value.choice.basis, completedPasses: input.completedPasses,
    nextPass: input.nextLogicalPass ?? input.completedPasses + 1, decisionKey: reviewDecisionKey(value),
  } } };
}

function invocationIdentity(invocation: ReviewInvocationInput) {
  return invocation.reads?.identity() ?? resolveIdentity({ exec: (command, args, options) => invocation.exec(command, args, { ...options, cwd: invocation.cwd }) });
}

function holdRequest(input: NativeExtraPassInput) {
  const full = input.additionalPassAuthorization;
  const targetless = input.judgment?.additionalPassAuthorization;
  const value = full ?? targetless;
  if (value === undefined) return undefined;
  const basis = additionalPassBasis(value);
  const headSha = full?.target.headSha ?? targetless?.headSha;
  if (full !== undefined && (full.lane !== input.lane
    || full.target.repository.toLowerCase() !== input.policyTarget.repository.toLowerCase()
    || full.target.pullRequest !== input.policyTarget.pullRequest)) {
    refuseExtraPass("The additional pass names a different lane or change request.");
  }
  if (full !== undefined && targetless !== undefined && (!sameAdditionalPassBasis(basis, additionalPassBasis(targetless))
    || headSha !== targetless.headSha || full.completedPasses !== targetless.completedPasses || full.nextPass !== targetless.nextPass)) {
    refuseExtraPass("Full and targetless additional pass values disagree.");
  }
  if (basis === undefined || headSha === undefined) refuseExtraPass("Supply the additional pass basis and head.");
  return { basis, headSha, legacy: value.basis === undefined, completedPasses: value.completedPasses, nextPass: value.nextPass,
    key: consistentReviewDecisionReference(full, targetless) };
}

type HoldRequest = NonNullable<ReturnType<typeof holdRequest>>;

async function heldPassCheckout(invocation: ReviewInvocationInput, input: Omit<NativeExtraPassInput, "facts">): Promise<HoldCheckout | undefined> {
  const { workItem: owner, store } = invocation;
  const { lineage } = input.subject;
  const additional = input.additionalPassAuthorization ?? input.judgment?.additionalPassAuthorization;
  const ceiling = input.ceilingOverride ?? input.judgment?.ceilingOverride;
  if (lineage.kind === "candidate" && additional === undefined && ceiling?.conditionalPassAuthorizationId === undefined) return undefined;
  if (owner?.type !== "work-item" || owner.uid === undefined || store === undefined
    || !store.capabilities.stateOffBranch || lineage.kind === "delivery-member" || input.lane !== "standard") return undefined;
  const vehicle = lineage.kind === "head-bound" && lineage.vehicleKind === "errand" ? "errand" : "singleton";
  const change: HoldCheckout = { ...invocation, store, owner, ownerUid: owner.uid, repositoryId: input.repositoryId, vehicle };
  return await usesLaunchedReviewAuthority(change, lineage) ? change : undefined;
}

async function resolveInvocationHold(change: HoldCheckout, input: NativeExtraPassInput) {
  const request = holdRequest(input);
  if (request === undefined && !(await readExtraPassDecisions(input)).some(value => value.choice.kind === "held-additional-pass")) {
    return undefined;
  }
  if (await input.facts.readProjectId() !== change.repositoryId) refuseExtraPass("Restore the selected review project's identity.");
  if (request === undefined) {
    const state = await readHeldPassState(change, input.facts.decisions);
    return state.outstanding === undefined ? undefined : state;
  }
  if (request.key !== undefined) {
    const record = await input.facts.decisions.read(request.key);
    if (record?.value.choice.kind !== "held-additional-pass") return undefined;
    const state = await readHeldPassState(change, input.facts.decisions);
    if (state.latest?.reference.key !== request.key || !sameAdditionalPassBasis(record.value.choice.basis, request.basis)) {
      refuseExtraPass("The reference does not name the Owner's latest held pass for this change.");
    }
    return state;
  }
  return withHoldLock(change, () => recordInvocationHeldPass(change, input, request));
}

type HoldCheckout = ReviewInvocationInput & Required<Pick<ReviewInvocationInput, "store">> & {
  owner: NonNullable<ReviewInvocationInput["workItem"]>; ownerUid: string; repositoryId: string; vehicle: "singleton" | "errand";
};

async function recordInvocationHeldPass(change: HoldCheckout, input: NativeExtraPassInput, request: HoldRequest) {
  const { outstanding, latest } = await readHeldPassState(change, input.facts.decisions);
  if (outstanding !== undefined || (latest !== undefined && sameAdditionalPassBasis(latest.value.choice.basis, request.basis))) {
    return { outstanding, latest };
  }
  const { headSha, basis } = request;
  const standingBasis = await readHeldPassBasis(change);
  if (request.legacy && latest === undefined && standingBasis === undefined) return undefined;
  if (input.subject.headSha !== headSha || input.policyTarget.headSha !== headSha || request.completedPasses !== input.completedPasses
    || request.nextPass !== (input.nextLogicalPass ?? input.completedPasses + 1)) {
    refuseAdditionalPassBinding(input);
  }
  if (!sameAdditionalPassBasis(basis, standingBasis)) {
    refuseExtraPass("The additional pass does not follow the latest standing producer or accepted stop for this change.");
  }
  return createHeldPass(change, input.facts, { basis, latest, headSha, completedPasses: input.completedPasses, actor: await observeHoldAuthor(change, headSha) });
}

type HeldPassState = Awaited<ReturnType<typeof readHeldPassState>>;

async function createHeldPass(change: HoldCheckout, facts: NativeExtraPassInput["facts"], choice: { basis: HeldAdditionalPassBasis;
  latest: HeldPassState["latest"]; headSha: string; completedPasses: number; actor: string }): Promise<HeldPassState> {
  const { owner, repositoryId, vehicle } = change;
  const { basis, latest, headSha, completedPasses, actor } = choice;
  const recorded = await facts.decisions.create(ReviewDecisionSchema.parse({ schemaVersion: 1, lane: "standard",
    subject: { lineage: { kind: "head-bound", vehicleKind: vehicle, vehicleIdentity: change.ownerUid, headSha },
      headSha, subjectDigest: null },
    choice: { kind: "held-additional-pass", owner, repositoryId, vehicle, generation: (latest?.value.choice.generation ?? 0) + 1,
      completedPasses, basis },
    decidedBy: actor, decidedAt: new Date().toISOString(), basis: null }));
  const state = await readHeldPassState(change, facts.decisions);
  if (state.latest?.reference.key !== recorded.reference.key) refuseExtraPass("The additional pass changed while recording the choice.");
  return state;
}

/**
 * the record of a complete pass the Owner takes in a look's own ask, which holds it for the change.
 *
 * the look the ask answers is what the choice follows, a hosted completion that gave no starting point included. An answer
 * given again keeps the pass it took, held or already spent.
 *
 * @returns nothing for a change that holds no pass, as a stack member's
 */
export async function answeredPassHold(invocation: ReviewInvocationInput, input: NativeExtraPassInput & { actor: string }, producerId: string):
Promise<(() => Promise<void>) | undefined> {
  const basis = { kind: "producer" as const, producerId };
  const { completedPasses, subject: { headSha }, facts, actor } = input;
  if (headSha === null) return undefined;
  const change = await answeredPassCheckout(invocation, input, basis);
  if (change === undefined) return undefined;
  await refuseStoppedChoice(change, input, basis);
  return () => withHoldLock(change, async () => {
    const taken = (await readExtraPassDecisions(input)).some(({ choice }) => choice.kind === "held-additional-pass"
      && sameAdditionalPassBasis(choice.basis, basis));
    const { outstanding, latest } = await readHeldPassState(change, facts.decisions);
    if (!taken && outstanding === undefined) await createHeldPass(change, facts, { basis, latest, headSha, completedPasses, actor });
  });
}

/** refuse a pass taken again after a stop ended it, since the store holds one choice for each look and would drop this one */
async function refuseStoppedChoice(change: HoldCheckout, input: NativeExtraPassInput, basis: HeldAdditionalPassBasis): Promise<void> {
  const { latest } = await readHeldPassState(change, input.facts.decisions);
  if (latest === undefined || !sameAdditionalPassBasis(latest.value.choice.basis, basis)
    || !hasNamedStop(latest.value.choice, latest.reference.key, await readExtraPassDecisions(input))) return;
  throw Object.assign(new Error("The complete review taken with these findings was ended by a stop, so this answer cannot take it again. "
    + "Send the approval without conditionalNextPassAuthorization and any ceilingOverride. Once its fixes are recorded, choose the review with the "
    + "stop as its basis: additionalPassAuthorization in arc review resolve, or for a design unit in arc review pre-publication, or "
    + "arc review status --additional-pass once the pull request is open."), { code: "invalid-input" });
}

/** the checkout that holds a pass taken after this look, where its change can hold one */
function answeredPassCheckout(invocation: ReviewInvocationInput, input: Omit<NativeExtraPassInput, "facts">, basis: HeldAdditionalPassBasis) {
  const { policyTarget, completedPasses, nextLogicalPass } = input;
  return heldPassCheckout(invocation, { ...input, additionalPassAuthorization: { target: policyTarget, lane: "standard", basis,
    completedPasses, nextPass: nextLogicalPass ?? completedPasses + 1 } });
}

/** whether the look's change can hold a pass its answer takes, which a stack member cannot */
export async function holdsAnsweredPass(invocation: ReviewInvocationInput, { repositoryId, producerId, target, admission }: ReviewResult,
  policyTarget: NativeExtraPassInput["policyTarget"], pass: { exhaustedPassCount: number; nextPass: number }): Promise<boolean> {
  return await answeredPassCheckout(invocation, { repositoryId, lane: "standard", policyTarget,
    subject: { lineage: admission.lineage, headSha: target.headSha, subjectDigest: target.targetId },
    completedPasses: pass.exhaustedPassCount, nextLogicalPass: pass.nextPass }, { kind: "producer", producerId }) !== undefined;
}

function withHoldLock<T>(change: HoldCheckout, record: () => Promise<T>): Promise<T> {
  return withRepositoryReviewOperationLock(change.exec, change.cwd, `review-held-pass/${change.ownerUid}`, 10_000, record, change.reads);
}

async function observeHoldAuthor(change: HoldCheckout, headSha: string): Promise<string> {
  const live = await readLocalReviewLiveContext(change);
  const owner = corroborateLocalReviewOwner(change.owner, live);
  if (owner === undefined || !sameOwner(owner, change.owner)) {
    refuseExtraPass("The checkout no longer selects the Owner's work-item generation.");
  }
  const { authorIdentity } = await resolveLocalReviewVehicle({}, { readLiveContext: () => Promise.resolve(live.context) });
  if ((await readReviewLaunchHead(change)).headSha !== headSha) {
    refuseExtraPass("The checkout moved while observing the additional pass.");
  }
  return authorIdentity;
}

async function readHeldPassBasis(change: HoldCheckout): Promise<HeldAdditionalPassBasis | undefined> {
  const stop = await readAcceptedStop(change);
  const read = await readLatestReviewStartingPointEvidence({ ...change, outcomes: createReviewOutcomePort(change.store, change.owner) }, stop);
  if (read.kind === "unavailable") refuseExtraPass(`The earlier review could not be recovered. ${read.detail}`);
  if (read.startingPoint !== null) return { kind: "producer", producerId: read.outcome.attemptId };
  return stop === undefined ? undefined : { kind: "accepted-stop", decisionKey: reviewDecisionKey(stop.value) };
}

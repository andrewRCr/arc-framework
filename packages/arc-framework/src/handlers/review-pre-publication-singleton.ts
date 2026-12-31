/** compose native singleton pre-publication from review closure and head-bound policy */
import type { ReviewInvocationContext, ReviewInvocationInput } from "../scripts/review-gate/runtime/invocation.js";
import { createReviewCompositionContext } from "../scripts/review-gate/runtime/composition-context.js";
import { readSingletonLandingClosure } from "../scripts/review-gate/runtime/review-closure.js";
import { observeReviewBaseTip } from "../scripts/review-gate/hosts/local/repository-target.js";
import { readConfigSettings } from "../lib/config/status-reader.js";
import { readSingletonPublicationReadiness } from "../scripts/review-gate/runtime/readiness-binding.js";
import { singletonPublicationLineage } from "../scripts/review-gate/runtime/singleton-publication.js";
import { createPrePublicationCompositionDependencies } from "../scripts/review-gate/policy/pre-publication-composition.js";
import { PrePublicationLaneJudgmentsSchema, prePublicationRoutingInput } from "../scripts/review-gate/policy/pre-publication-request.js";
import { resolveReviewRouting } from "../scripts/review-gate/policy/routing.js";
import { routingInputDiagnostics } from "../scripts/review-gate/policy/routing-reason-facts.js";
import { bindLaneExtraPassJudgment } from "../scripts/review-gate/policy/pre-publication-lane-judgments.js";
import { projectStandardReviewObligation } from "../scripts/review-gate/policy/standard-review-projection.js";
import type { StandardReviewObligationProjection } from "../scripts/review-gate/policy/standard-review-projection-schema.js";
import { projectReviewPolicyAttempt, type ReviewResolveEnvelope, StandardReviewPolicyCommandRequestSchema } from "../scripts/review-gate/policy/review-policy-driver.js";
import { createSingletonStandardReviewReservation } from "../scripts/review-gate/policy/integration-boundary-locus.js";
import { selectReviewSources, sourceAwaitingPullRequest } from "../scripts/review-gate/policy/review-source-eligibility.js";
import { readCreditedPassTerms, readOwedCompletePass } from "../scripts/review-gate/runtime/owed-complete-pass.js";
import type { OwnerIdentity } from "../lib/store/identity.js";
import { readLifecycleMetaFields, readWorkUnit } from "../lib/store/lifecycle-write.js";
import { unwrapReviewRecordResult } from "../lib/store/kinds/review/access-shared.js";
import { readStoredSubmissionBoundaryVersioned } from "../lib/store/kinds/review/integration-boundary/access.js";
import { SingletonPublicationBoundarySchema, type SingletonPublicationBoundary } from "../lib/store/kinds/review/integration-boundary/singleton.js";
import { readNamedVerificationTask, projectVerificationTask } from "../lib/work-unit/verification-task.js";
import { readReviewLaunchHead } from "../scripts/review-gate/runtime/review-launch-source.js";
import { readLandingReads } from "../scripts/review-gate/runtime/landing-reads.js";
import { admitReturnedCriteria, criteriaFindingsRemedy, criteriaFixReadRemedy, criteriaReturnRemedy, publicationCriteriaAct,
  withoutReturnedRead } from "./review-pre-publication-criteria.js";
import { launchStep, localReadStep, pendingReviewStep, readUnitLaunches, type UnitLaunches } from "./review-pre-publication-step.js";
import { closureStopOffer } from "../scripts/review-gate/review-resolve-continuations.js";
import { recordReturnedRead } from "./publication-criteria-act.js";
import { readHeldAdditionalPass } from "../lib/store/kinds/review/decision/held-additional-pass.js";
import { additionalPassBasis } from "../scripts/review-gate/policy/review-additional-pass.js";
import { isPassChoiceStored } from "../scripts/review-gate/runtime/approved-held-pass.js";
import { criteriaRecordRemedy } from "../scripts/review-gate/core/criteria-record-remedy.js";
import type { ReturnedCriteriaResult } from "../scripts/review-gate/core/adversarial-record-schema.js";
import { selectWorkBranchLink, workBranchName } from "../lib/store/lifecycle-branch.js";
import type { ReviewPrePublicationJudgment } from "./review-pre-publication-replay.js";
import { persistSingletonPrePublication } from "./review-pre-publication-persistence.js";
import { spineRemedy } from "../scripts/integration/spine-refusal.js";
import { changeRequestOpenContinuation } from "../scripts/review-gate/change-request.js";
import { GitObjectIdSchema } from "../scripts/review-gate/core/gate-contract-v2-schema.js";
import type { ReviewClosure } from "../scripts/review-gate/review-closure-schema.js";
import { handComposedReviewStopError } from "../scripts/review-gate/policy/review-terminus.js";
import type { z } from "zod";
type StandardReviewPolicyCommandRequest = z.infer<typeof StandardReviewPolicyCommandRequestSchema>;
import { prePublicationPendingReviewRefusal, prePublicationRoutingMismatchRemedy } from "../scripts/review-gate/core/pre-publication-remedy.js";
import { PendingLaneReviewError, refusePendingLaneReview } from "../scripts/review-gate/policy/pre-publication-lane-preparation.js";
import { ReviewProducerPolicyMismatchError } from "../scripts/review-gate/policy/review-policy-evidence.js";
import { SlugSchema } from "../lib/kernel/schema/slug.js";
import { reviewContinuation, type ReviewContinuation } from "../scripts/review-gate/core/review-continuation.js";
import { encodePrePublicationReplay } from "../scripts/review-gate/policy/pre-publication-replay.js";

type SingletonPrePublicationInput = ReviewInvocationInput & ReviewInvocationContext & {
  owner: OwnerIdentity;
  ownerUid: string;
  judgment: ReviewPrePublicationJudgment;
  /** a clean criteria read's result the caller returns to this ask, which the approval of publication records */
  returnedCriteria?: ReturnedCriteriaResult;
  resolvePolicy(request: z.infer<typeof StandardReviewPolicyCommandRequestSchema>, lineage: ReturnType<typeof singletonPublicationLineage>,
    closure?: ReviewClosure): Promise<ReviewResolveEnvelope>;
};

type SingletonPrePublicationResult = { status: "ok" | "refused"; envelope: object };

type CriteriaBlocker = { launchId: string; remedy: string };

/** the commands a refusal names from the call it answers, which it holds and the closure does not */
interface CallRemedies {
  /** how an unfinished criteria read's result reaches the landing */
  criteria(blocker: CriteriaBlocker): ReviewContinuation;
  /** the response that carries the criteria read's findings, where that read alone has them */
  findings?(blocker: CriteriaBlocker): ReviewContinuation;
  /** the local code read a blocker names, complete where the Owner holds a whole pass */
  localRead(remedy: string, complete: boolean): ReviewContinuation;
  /** the walk that brings the design unit's marks current */
  criteriaWalk(remedy: string): ReviewContinuation;
  /** the launch at a published head whose owed read only the pull request can run */
  pullRequestRead(): ReviewContinuation;
  /** the call again, with its judgments */
  reentry(): ReviewContinuation;
}

/** the remedy an open closure's first obligation takes, with what the refusal keeps beside it */
function closureRemedies(message: string, workUnit: string, closure: ReviewClosure, call: CallRemedies) {
  const [blocker] = closure.blockers;
  if (blocker?.kind === "criteria-read-unfinished") {
    const findingsRemedy = call.findings?.(blocker);
    return { remedy: call.criteria(blocker), ...(findingsRemedy === undefined ? {} : { findingsRemedy }) };
  }
  if (blocker?.kind === "criteria-fix-read-owed") return { remedy: criteriaFixReadRemedy(blocker) };
  if (blocker?.kind === "criteria-launch-required") return { remedy: call.criteriaWalk(blocker.remedy), retry: call.reentry() };
  const stop = closureStopOffer(closure);
  if (stop !== undefined) return { remedy: stop, retry: call.reentry() };
  if (blocker !== undefined && "laterRead" in blocker && blocker.laterRead?.kind === "local") {
    return { remedy: call.localRead(blocker.remedy, blocker.kind === "additional-pass-owed"), retry: call.reentry() };
  }
  if (blocker !== undefined && "laterRead" in blocker && blocker.laterRead?.kind === "hosted") {
    return { remedy: call.pullRequestRead(), retry: call.reentry() };
  }
  return { remedy: spineRemedy(message, blocker?.remedy ?? "Supply current review facts and retry pre-publication",
    ["arc", "review", "pre-publication", workUnit]) };
}

/** a refusal; one over an open closure names the command its first obligation takes from the call's own remedies */
function refusal(workUnit: string, message: string, open?: { closure: ReviewClosure; call: CallRemedies }) {
  const blocked = open !== undefined && open.closure.blockers.length > 0;
  return { status: "refused" as const, envelope: { schemaVersion: 1, mode: "review-pre-publication", diagnostics: [],
    error: { code: blocked ? "review-closure-open" : "invalid-input", message },
    ...(open === undefined ? { remedy: spineRemedy(message, "Supply current review facts and retry pre-publication",
      ["arc", "review", "pre-publication", workUnit]) }
      : { ...closureRemedies(message, workUnit, open.closure, open.call), closure: open.closure }) } };
}

/**
 * the remedies of one call: an unfinished criteria read's result returned to this call again, its judgments carried as
 * a replay token, until publication is claimed, and recorded after that
 */
function callRemedies(input: Pick<SingletonPrePublicationInput, "judgment" | "owner">, saved: SingletonPublicationBoundary | null,
  { closure, launches }: { closure: ReviewClosure; launches: UnitLaunches }): CallRemedies {
  const { judgment, owner } = input;
  const judged = judgment.selfReview !== undefined || judgment.changeSet !== undefined || judgment.lanes !== undefined;
  // encoded only where a remedy names it, since a judgment the token cannot carry is refused with its own correction
  const argv = () => judged ? resumeCommand(owner.name, judgment, false).split(" ") : ["arc", "review", "pre-publication", owner.name];
  const claimed = saved?.locus === "publication-claimed";
  // a code read still open or with findings of its own answers the criteria read in its own response
  const codeOpen = closure.blockers.some(blocker => blocker.kind === "code-read-pending" || blocker.kind === "findings-undisposed");
  return {
    criteria: blocker => claimed ? criteriaRecordRemedy(owner.name, blocker) : criteriaReturnRemedy(argv(), blocker),
    ...(claimed || codeOpen ? {} : { findings: blocker => criteriaFindingsRemedy(blocker, launches.readsLocally) }),
    criteriaWalk: remedy => launchStep(remedy, { judgment, launches }, { purpose: "criteria-walk" }),
    localRead: (remedy, complete) => localReadStep(remedy, { judgment, launches, closure }, complete),
    pullRequestRead: () => launchStep("The read this head owes runs on the pull request, and starts from a launch here, "
      + "which takes a fix round's reference where the session holds one.", { judgment, launches }),
    reentry: () => reviewContinuation({ invariant: "The obligation this refusal reports first has its result.",
      correction: "Then re-enter pre-publication", argv: argv() }),
  };
}

/**
 * run the singleton pre-publication procedure and persist its exact continuation.
 *
 * a refusal says so where it left the call's choice of another complete pass unsaved.
 */
export async function reviewSingletonPrePublication(input: SingletonPrePublicationInput): Promise<SingletonPrePublicationResult> {
  let result: SingletonPrePublicationResult;
  try { result = await settleSingletonPrePublication(input); }
  catch (error) {
    // the refusal thrown is what the call has to report, so a store that cannot be read for the choice adds nothing to it
    if (error instanceof Error && await leavesChoiceUnsaved(input).catch(() => false)) error.message += UNSAVED_CHOICE;
    throw error;
  }
  const { error } = result.envelope as { error?: { code: string; message: string } };
  if (error === undefined || !await leavesChoiceUnsaved(input)) return result;
  return { ...result, envelope: { ...result.envelope, error: { ...error, message: error.message + UNSAVED_CHOICE } } };
}

/** what a refusal adds where the call's choice of another complete pass was not stored */
const UNSAVED_CHOICE = " The complete review chosen in this call was not saved. Choose it again once this is resolved, at the head the "
  + "change has then.";

/** read whether the call carried a choice of another complete pass that the store does not hold */
async function leavesChoiceUnsaved({ store, owner, judgment, projectId }: SingletonPrePublicationInput): Promise<boolean> {
  const choice = PrePublicationLaneJudgmentsSchema.parse(judgment.lanes ?? {}).standard?.additionalPassAuthorization;
  return choice !== undefined && !await isPassChoiceStored({ store, owner, repositoryId: await projectId() }, additionalPassBasis(choice));
}

async function settleSingletonPrePublication(input: SingletonPrePublicationInput): Promise<SingletonPrePublicationResult> {
  const observation = await openSingletonPrePublication(input);
  if (observation.status !== "observed") return observation;
  const { repositoryId, headSha, snapshot, published, readReadiness } = observation;
  const { owner, store, cwd, exec } = input;
  const workUnit = owner.name;
  const dependencies = createPrePublicationCompositionDependencies(input);
  const progress = await readReadiness();
  if (progress.status !== "complete") return refusal(workUnit, progress.condition);
  const saved = snapshot.boundary?.schemaVersion === 3 ? snapshot.boundary : null;
  const carriesReadiness = saved !== null && saved.locus !== "review-pending" && saved.headSha === headSha
    && saved.readinessBinding === progress.digest;
  const baseRef = (await readConfigSettings(cwd)).settings["branch.base"].trim();
  // a published unit has the pull request a read can run on, whether or not this head has reached it
  const closureInput = { cwd, exec, store, reads: input.reads, owner, workUnit, repositoryId, act: "publish" as const, expectedHeadSha: headSha,
    readObservedBaseTip: observeReviewBaseTip({ cwd, exec, baseRef }),
    hasPullRequest: published,
    hostedReservationHead: saved?.reservation?.target.kind === "pinned-head" ? saved.headSha : undefined };
  const returned = await admitReturnedCriteria(input, await readSingletonLandingClosure(closureInput));
  if (returned.status === "refused") return returned;
  const { closure } = returned;
  const blocker = closure.blockers[0];
  const launches = await readUnitLaunches(input, { repositoryId, headSha, published, closure });
  const open = { closure, call: callRemedies(input, saved, { closure, launches }) };
  if (blocker !== undefined && carriesReadiness) return refusal(workUnit, blocker.remedy, open);
  const choosesPass = choosesAdditionalPass(input.judgment, headSha, closure);
  if (carriesReadiness && !choosesPass && !launches.owed) {
    return replaySingletonPrePublication(input, observation, saved, progress.digest, closure);
  }
  if (blocksSingletonPolicy(blocker, closure)) return refusal(workUnit, blocker.remedy, open);
  const resolution = await composeSingletonReview(input, { headSha, published, closure, dependencies,
    reuseAuthorCheck: saved?.headSha === headSha && saved.locus !== "review-pending",
    claimed: claimedReservation(published, saved) });
  if (resolution.status === "refused") return resolution;
  const held = await holdChosenPass(input, { choosesPass, repositoryId, headSha, unrecorded: returned.unrecorded });
  if (held !== undefined) return held;
  const result = await finishSingletonPrePublication(input, observation, { resolution, closure, saved, readiness: progress.digest, closureInput,
    launches, returnedFixesOf: returned.fixesOf });
  const { diagnostics } = resolution;
  return diagnostics.length === 0 ? result : { ...result, envelope: { ...result.envelope, diagnostics } };
}

/** what a claimed publication reserved for its pull request, while the unit stays published */
function claimedReservation(published: boolean, saved: SingletonPublicationBoundary | null): SingletonPublicationBoundary["reservation"] {
  return published && saved?.locus === "publication-claimed" ? saved.reservation : null;
}

/** whether this call answers the publication ask with another complete pass at this head, which nothing else blocks */
function choosesAdditionalPass(judgment: ReviewPrePublicationJudgment, headSha: string, closure: ReviewClosure): boolean {
  const choice = PrePublicationLaneJudgmentsSchema.parse(judgment.lanes ?? {}).standard?.additionalPassAuthorization;
  return choice?.headSha === headSha && closure.blockers.every(blocker => blocker.kind === "additional-pass-owed");
}

/**
 * once resolving the policy has stored the Owner's choice, record the criteria read this ask showed under that same
 * answer, then read readiness and closure again.
 *
 * the re-read finds the choice in the store, so it leaves out the spent authorization. with no pass held at this head
 * the choice was already spent, and undefined leaves the call to its ordinary result.
 */
async function holdChosenPass(input: SingletonPrePublicationInput, basis: { choosesPass: boolean; repositoryId: string; headSha: string;
  unrecorded?: ReturnedCriteriaResult }): Promise<SingletonPrePublicationResult | undefined> {
  if (!basis.choosesPass) return undefined;
  const { owner, store, judgment } = input;
  const held = await readHeldAdditionalPass({ store, owner, repositoryId: basis.repositoryId });
  if (held?.value.subject.headSha !== basis.headSha) return undefined;
  const { decidedBy, decidedAt } = held.value;
  if (basis.unrecorded !== undefined && decidedBy !== null && decidedAt !== null) {
    const act = { ...basis.unrecorded, approval: { approvedBy: decidedBy, approvedAt: decidedAt } };
    try { await recordReturnedRead({ ...input, workItem: owner }, owner.name, act); }
    catch (error) {
      if (!(error instanceof Error) || !("remedy" in error)) throw error;
      return refusal(owner.name, error.message);
    }
  }
  const { additionalPassAuthorization, ...standard } = PrePublicationLaneJudgmentsSchema.parse(judgment.lanes ?? {}).standard ?? {};
  void additionalPassAuthorization;
  return settleSingletonPrePublication({ ...input, returnedCriteria: undefined, judgment: { ...judgment, lanes: { standard } } });
}

type SingletonPrePublicationObservation = Extract<Awaited<ReturnType<typeof openSingletonPrePublication>>, { status: "observed" }>;

async function replaySingletonPrePublication(input: SingletonPrePublicationInput, observation: SingletonPrePublicationObservation,
  saved: SingletonPublicationBoundary, digest: `sha256:${string}`, closure: ReviewClosure) {
  const { lock, headSha, snapshot, readReadiness } = observation;
  const { cwd, store, owner } = input;
  const stable = await lock(async () => {
    const latest = await readReadiness();
    const boundary = await readStoredSubmissionBoundaryVersioned(cwd, owner.name, { store, owner });
    return (await readReviewLaunchHead(input)).headSha === headSha && boundary.version === snapshot.version
      && latest.status === "complete" && latest.digest === digest;
  });
  return stable ? readyResult(saved, closure, input, observation)
    : refusal(owner.name, "Review progress moved during pre-publication.");
}

async function finishSingletonPrePublication(input: SingletonPrePublicationInput, observation: SingletonPrePublicationObservation,
  result: { resolution: Extract<Awaited<ReturnType<typeof composeSingletonReview>>, { status: "composed" }>;
    closure: ReviewClosure; saved: SingletonPublicationBoundary | null; readiness: `sha256:${string}`;
    closureInput: Parameters<typeof readSingletonLandingClosure>[0]; launches: UnitLaunches; returnedFixesOf?: number }) {
  const { ownerUid, judgment, owner } = input;
  const { branch, headSha, published, snapshot, lock, readReadiness } = observation;
  const { resolution, closure, saved, readiness, closureInput, launches } = result;
  const workUnit = owner.name;
  const blocker = closure.blockers[0];
  const { policy, selfReviewPending, reservation } = resolution;
  if (blocker !== undefined && blocker.kind !== "criteria-launch-required" && policy?.state !== "ready" && policy?.state !== "approval-required" && policy?.state !== "blocked") {
    return refusal(workUnit, blocker.remedy, { closure, call: callRemedies(input, saved, { closure, launches }) });
  }
  const pending = selfReviewPending || blocker !== undefined || !resolution.ready || launches.owed;
  const projectedClosure = closure.comparison?.kind === "none" && policy?.state === "ready" && policy.nextAction === "local-prepare"
    ? withoutReturnedRead(await readSingletonLandingClosure({ ...closureInput, expectsCodeRead: true }), input.returnedCriteria,
      result.returnedFixesOf) : closure;
  const boundary = projectSingletonBoundary({ workUnit, ownerUid, headSha, branch, pending, published, selfReviewPending,
    judgment, readiness, reservation });
  // the author's own review comes before any read, and no command runs it
  const step = !pending || selfReviewPending ? undefined
    : pendingReviewStep({ policy, closure: projectedClosure, judgment, launches }) ?? grantedReentry(workUnit, judgment, policy);
  const open = { status: "ok" as const, envelope: { ...boundary, policy, closure: projectedClosure,
    ...(step === undefined ? {} : { continuation: step }) } };
  if (pending && saved !== null && saved.locus !== "review-pending") return open;
  const stored = await persistSingletonPrePublication({ ...input, boundary, readReadiness, lock,
    expectedVersion: snapshot.version, readCoordinates: () => readReviewLaunchHead(input), branch });
  if (!stored) return await settleRecordedGrant(input) ?? refusal(workUnit, "The head or review progress moved during pre-publication.");
  return pending ? open : readyResult(boundary, closure, input, observation);
}

/** a limit approval this call has just stored moves the progress it read first, so the call settles again on the stored one */
async function settleRecordedGrant(input: SingletonPrePublicationInput): Promise<SingletonPrePublicationResult | undefined> {
  const { ceilingOverride, ...standard } = PrePublicationLaneJudgmentsSchema.parse(input.judgment.lanes ?? {}).standard ?? {};
  return ceilingOverride === undefined ? undefined
    : settleSingletonPrePublication({ ...input, judgment: { ...input.judgment, lanes: { standard } } });
}

async function openSingletonPrePublication(input: SingletonPrePublicationInput) {
  const { owner, store, cwd } = input;
  const workUnit = owner.name;
  const context = createReviewCompositionContext(input);
  const [repositoryId, coordinates, snapshot, primary] = await Promise.all([
    input.projectId(), readReviewLaunchHead(input), readStoredSubmissionBoundaryVersioned(cwd, workUnit, { store, owner }),
    readWorkUnit(store, workUnit, owner).then(result => unwrapReviewRecordResult(store, result)),
  ]);
  const { branch, headSha } = coordinates;
  const meta = unwrapReviewRecordResult(store, readLifecycleMetaFields(primary));
  const linked = selectWorkBranchLink(primary, { repository: repositoryId });
  if (linked.kind !== "linked" || workBranchName(linked.link.ref) !== branch) {
    return refusal(workUnit, "Pre-publication requires the design unit's linked branch.");
  }
  if (meta.state !== "Active" && meta.state !== "Integrating" && meta.state !== "Shipped") {
    return refusal(workUnit, "Pre-publication requires an Active, Integrating, or Shipped design unit.");
  }
  const published = meta.state !== "Active";
  const inFlight = context.family.ports.inFlight;
  const readReadiness = () => readSingletonPublicationReadiness({ store, workItem: owner, repositoryId, inFlight });

  const lock = inFlight.withReviewAdmissionLock;
  if (lock === undefined) throw new Error("The design unit's review admission lock is unavailable.");
  return { status: "observed" as const, repositoryId, branch, headSha, snapshot, published, readReadiness, lock };
}

function blocksSingletonPolicy(blocker: ReviewClosure["blockers"][number] | undefined, closure: ReviewClosure):
blocker is ReviewClosure["blockers"][number] {
  if (blocker === undefined || ["code-read-pending", "additional-pass-owed", "code-fix-read-owed"].includes(blocker.kind)) return false;
  if (blocker.kind === "criteria-launch-required") return blocker.launchId !== undefined;
  return blocker.kind !== "code-read-owed" || closure.acceptedStop?.kind !== "holds";
}

async function readyResult(boundary: SingletonPublicationBoundary, closure: ReviewClosure, input: SingletonPrePublicationInput,
  { branch, repositoryId }: Pick<SingletonPrePublicationObservation, "branch" | "repositoryId">) {
  const [verificationTask, landingReads] = await Promise.all([
    projectVerificationTask(() => readNamedVerificationTask(input.store, boundary.workUnit, input.owner)),
    readLandingReads({ store: input.store, owner: input.owner, repositoryId, closure, checkout: input,
      headSha: boundary.headSha, returnedCriteriaLaunch: input.returnedCriteria?.launchId }),
  ]);
  const returned = landingReads?.criteria?.state === "returned" ? input.returnedCriteria : undefined;
  const continuation = boundary.locus === "publication-claimed" ? changeRequestOpenContinuation(
    "The design unit is published at this head.", { headRef: branch, headSha: boundary.headSha, sources: boundary.reservation?.sources })
    : returned === undefined ? undefined : publicationCriteriaAct(boundary.workUnit, returned);
  return { status: "ok" as const, envelope: { ...boundary, policy: null, closure, verificationTask, landingReads,
    ...(continuation === undefined ? {} : { continuation }) } };
}

async function composeSingletonReview(input: SingletonPrePublicationInput, basis: {
  headSha: string; published: boolean; reuseAuthorCheck: boolean; closure: ReviewClosure; dependencies: ReturnType<typeof createPrePublicationCompositionDependencies>;
  claimed: SingletonPublicationBoundary["reservation"];
}) {
  const { judgment, owner, ownerUid } = input;
  const lanes = PrePublicationLaneJudgmentsSchema.parse(judgment.lanes ?? {}).standard;
  if (lanes?.terminus !== undefined) throw handComposedReviewStopError();
  const { headSha, published, closure, dependencies } = basis;
  const lineage = singletonPublicationLineage(ownerUid, headSha);
  const [assurance, target, progress] = await Promise.all([
    dependencies.readAssurance(owner.name), dependencies.resolveTarget(headSha),
    dependencies.readLaneProgress("standard", headSha, [], lineage),
  ]);
  if (assurance.status === "refused") return refusal(owner.name, assurance.reason);
  if (target.status === "refused") return refusal(owner.name, target.reason);
  try { await refusePendingLaneReview(progress, dependencies); }
  catch (error) {
    if (error instanceof PendingLaneReviewError) return { status: "refused" as const,
      envelope: prePublicationPendingReviewRefusal(error.pending, owner.name) };
    throw error;
  }
  // before publication the lane's own policy holds the unit at a pass its terms still ask for
  const lastProducerId = progress.status === "recorded" ? progress.attempts.at(-1)?.attemptId : undefined;
  const { owedPass, terms } = await readPublishedPass(published, { ...input, closure, headSha, lastProducerId });
  const approvedTerms = basis.claimed?.obligation ?? terms;
  const composed = await resolveSingletonPrePublicationPolicy(input, { assurance, target: target.target, progress, lineage,
    published, reuseAuthorCheck: basis.reuseAuthorCheck, lanes, closure, approvedTerms });
  if (composed.status === "refused") return composed;
  const { selfReviewPending, standardReview, diagnostics } = composed;
  const bar = closure.codeBar;
  const passed = bar !== undefined && bar.critical + bar.major === 0 && closure.blockers.length === 0
    && lanes?.additionalPassAuthorization === undefined && lanes?.ceilingOverride === undefined;
  const policy = passed ? null : composed.policy;
  const owed = closure.owedOnPullRequest?.sources
    ?? (owedPass === undefined ? undefined : pullRequestPassSources(basis.claimed?.sources ?? owedPass.sources, lanes));
  const reservation = owed?.[0] === undefined ? null : createSingletonStandardReviewReservation({
    ownerUid, headSha, repository: target.target.repository, sourceId: owed[0], sources: owed, obligation: standardReview,
  });
  const ready = passed || policy?.state === "pass-complete" || policy?.state === "no-op" || policy?.state === "owner-accepted"
    || (reservation !== null && (policy?.state === "awaiting-change-request" || owedPass !== undefined))
    || (published && judgment.changeSet === undefined
      && (reservation !== null || (closure.comparison?.kind === "carries" && owedPass === undefined)));
  return { status: "composed" as const, policy, ready, selfReviewPending, reservation, diagnostics };
}

/** once the unit is published, the terms its credited pass ran under and the complete pass those terms still owe */
async function readPublishedPass(published: boolean, input: Parameters<typeof readOwedCompletePass>[0] & { lastProducerId?: string }) {
  return published ? { owedPass: await readOwedCompletePass(input), terms: await readCreditedPassTerms(input) }
    : { owedPass: undefined, terms: undefined };
}

/** the sources the next complete pass keeps in order where its first runs on the pull request, which the push then precedes */
function pullRequestPassSources(sources: readonly string[], lanes: z.infer<typeof PrePublicationLaneJudgmentsSchema>["standard"]):
readonly string[] | undefined {
  const selected = selectReviewSources({ sources, ...(lanes?.invocation === undefined ? {} : { invocation: lanes.invocation }) }).sources;
  return sourceAwaitingPullRequest({ sources: selected, lane: "standard", scope: lanes?.scopeMode ?? "whole-target", pullRequest: null }) === undefined
    ? undefined : selected;
}

async function resolveSingletonPrePublicationPolicy(input: SingletonPrePublicationInput, basis: {
  assurance: Extract<Awaited<ReturnType<ReturnType<typeof createPrePublicationCompositionDependencies>["readAssurance"]>>, { status: "resolved" }>;
  target: StandardReviewPolicyCommandRequest["target"]; progress: Awaited<ReturnType<ReturnType<typeof createPrePublicationCompositionDependencies>["readLaneProgress"]>>;
  lineage: ReturnType<typeof singletonPublicationLineage>; published: boolean; reuseAuthorCheck: boolean;
  lanes: z.infer<typeof PrePublicationLaneJudgmentsSchema>["standard"]; closure: ReviewClosure;
  approvedTerms?: StandardReviewObligationProjection;
}) {
  const { judgment, owner } = input;
  const { assurance, target, progress, lineage, published, lanes } = basis;
  const routing = resolveReviewRouting(prePublicationRoutingInput(judgment.changeSet, assurance.assurance, assurance.activity));
  // a claimed publication re-entered without a new judgment keeps the terms its approval reserved, or its credited pass ran under
  const approvedTerms = judgment.changeSet === undefined ? basis.approvedTerms : undefined;
  const diagnostics = approvedTerms === undefined ? routingInputDiagnostics(routing.diagnostics) : [];
  const attempts = progress.status === "recorded" ? progress.attempts : [];
  const last = attempts.at(-1);
  const lastPass = attempts.filter(attempt => attempt.logicalPass === last?.logicalPass);
  const selfReviewPending = !published && !basis.reuseAuthorCheck && judgment.selfReview !== "settled" && assurance.activity.selfReview;
  const standardReview = approvedTerms ?? projectStandardReviewObligation(routing.decision);
  const request = StandardReviewPolicyCommandRequestSchema.parse({
    schemaVersion: 1, lane: "standard", frontlineActive: false, target, standardReview,
    completedPasses: progress.status === "recorded" ? progress.completedPasses : 0,
    attempts: lastPass.map(projectReviewPolicyAttempt), invocation: lanes?.invocation,
    ...bindLaneExtraPassJudgment(lanes, target, "standard"),
    ...(lanes?.scopeMode === undefined ? {} : { scopeSelection: { mode: lanes.scopeMode, target } }),
  });
  let policy: ReviewResolveEnvelope | null;
  try { policy = selfReviewPending ? null : await input.resolvePolicy(request, lineage, basis.closure); }
  catch (error) {
    if (!(error instanceof ReviewProducerPolicyMismatchError)) throw error;
    const failed = refusal(owner.name, error.message);
    return { ...failed, envelope: { ...failed.envelope, diagnostics, remedy: prePublicationRoutingMismatchRemedy(SlugSchema.parse(owner.name),
      { producerReview: error.producerReview, requestReview: error.requestReview }) } };
  }
  return { status: "resolved" as const, policy, selfReviewPending, standardReview, diagnostics };
}

/** the re-entry that replays a call's self-review, change-set and lane judgments */
function resumeCommand(workUnit: string, judgment: ReviewPrePublicationJudgment, selfReviewPending: boolean): string {
  const token = encodePrePublicationReplay({ ...(selfReviewPending || judgment.selfReview === "settled" ? { selfReview: "settled" } : {}),
    ...(judgment.changeSet === undefined ? {} : { changeSet: judgment.changeSet }),
    ...(judgment.lanes === undefined ? {} : { lanes: judgment.lanes }) }, 2);
  return `arc review pre-publication ${workUnit} --resume ${token}`;
}

/** at the pass ceiling, the re-entry that carries the one-pass grant the Owner approves, since the call as made only asks again */
function grantedReentry(workUnit: string, judgment: ReviewPrePublicationJudgment, policy: ReviewResolveEnvelope | null):
ReviewContinuation | undefined {
  if (policy?.state !== "approval-required") return undefined;
  const { exhaustedPassCount, nextPass } = policy.payload.consequence;
  const lanes = PrePublicationLaneJudgmentsSchema.parse(judgment.lanes ?? {});
  const granted = { ...judgment, lanes: { ...lanes, standard: { ...lanes.standard, ceilingOverride: { exhaustedPassCount, nextPass } } } };
  return reviewContinuation({ invariant: "The lane's pass ceiling is reached; one more pass needs the Owner's approval.",
    correction: "With the Owner's approval, re-enter with the one-pass grant", argv: resumeCommand(workUnit, granted, false).split(" ") });
}

function projectSingletonBoundary(input: {
  workUnit: string; ownerUid: string; headSha: string; branch: string; pending: boolean; published: boolean;
  selfReviewPending: boolean; judgment: ReviewPrePublicationJudgment; readiness: `sha256:${string}`;
  reservation: SingletonPublicationBoundary["reservation"];
}): SingletonPublicationBoundary {
  const { workUnit, ownerUid, headSha, readiness, pending, published, selfReviewPending, judgment } = input;
  const common = { schemaVersion: 3, mode: "integration-boundary", workUnit, ownerUid, headSha: GitObjectIdSchema.parse(headSha) };
  if (pending) {
    return SingletonPublicationBoundarySchema.parse({ ...common, locus: "review-pending", readinessBinding: null,
      reservation: null, nextAction: { kind: "continue-review", command: resumeCommand(workUnit, judgment, selfReviewPending),
        interactionText: selfReviewPending ? "Run the author self-review, then re-enter." : "Complete the review, then re-enter." } });
  }
  const nextAction = published
    ? { kind: "continue-publication", command: `arc review pre-publication ${workUnit}`, interactionText: "Continue integration on the approved head." }
    : { kind: "publish", command: `arc publish ${workUnit}`, interactionText: "Publish the design unit." };
  return SingletonPublicationBoundarySchema.parse({ ...common, locus: published ? "publication-claimed" : "publication-ready",
    readinessBinding: readiness, reservation: input.reservation, nextAction });
}

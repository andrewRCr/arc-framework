/** bind one fresh local admission to its launch before publishing the attempt */
import { cancelledLocalOutcome, finishLocalCancellation, readLocalCancellation } from "../../../lib/store/kinds/review/decision/local-cancellation.js";
import { localReviewRetryActorContract } from "../core/conditional-retry-contract.js";
import { randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { sameOwner, type OwnerIdentity } from "../../../lib/store/identity.js";
import type { Store } from "../../../lib/store/contract.js";
import type { CanonicalDigest } from "../../../lib/kernel/index.js";
import { activeReviewLaunches, createReviewLaunch, listRepositoryReviewLaunches, reviewLaunchRequestIds } from "../../../lib/store/kinds/review/launch/access.js";
import { reviewAttemptLaunchRequestId, reviewLaunchRequestId, reviewOutcomeLaunchRequestId } from "../../../lib/store/kinds/review/launch/request-id.js";
import type { ReviewLaunch, ReviewLaunchCodeRead } from "../../../lib/store/kinds/review/launch/schema.js";
import type { OrderedLocalRead } from "../../../lib/git/review-read-input.js";
import { createLocalReviewAdmission, type LocalReviewAdmission, type LocalReviewAdmissionInput } from "../core/local-operation.js";
import type { ReviewLaunchRequest } from "../core/review-launch-command-schema.js";
import { allocateFreshReviewPass, pendingReviewPassBlocker, pendingReviewPassRemedy, type ReviewPassClaim } from "../core/review-pass-allocation.js";
import { recordReviewLaunch } from "./review-launch-command.js";
import { readPriorLaunchMarks } from "./review-launch-marks.js";
import { resolveReviewInvocation, type ReviewInvocationInput } from "./invocation.js";
import type { ReviewTarget } from "../core/gate-contract-v2-schema.js";
import type { LaneProgressState, LocalReviewState } from "../core/operation-state-schema.js";
import type { LocalReviewAuthority } from "../core/local-review-authority.js";
import type { LocalPrepareDependencies, LocalPrepareRequest } from "./local-prepare.js";
import { LocalPrepareCommandError, LocalPrepareInputError } from "./local-prepare-error.js";
import { readReviewLaunchHead, readReviewLaunchSource } from "./review-launch-source.js";
import { readHeldAdditionalPass } from "../../../lib/store/kinds/review/decision/held-additional-pass.js";
import { reviewDecisionKey } from "../../../lib/store/kinds/review/decision/key.js";
import type { ReviewLaunchDesign } from "../core/review-launch-design.js";
import { readBoundLaunchDesign } from "./review-launch-design.js";
import { fixRoundApproval, parseReviewFixRound } from "../core/review-fix-round.js";
import type { LaneSubjectLineage } from "../core/lane-admission.js";
import { hasHeadBoundLaterReads } from "../policy/review-source-eligibility.js";
import { readConfigSettings } from "../../../lib/config/status-reader.js";
import { createReviewOutcomePort } from "../../../lib/store/kinds/review/outcome/access.js";
import type { ReviewOutcome } from "../../../lib/store/kinds/review/outcome/schema.js";
import { createReviewCompositionContext } from "./composition-context.js";
import { cancelledPassApproval, freshApprovalRoute, type CancelledPassApproval } from "./cancelled-pass-approval.js";

/** what can follow the cancelled read of a held pass: one retry on the approved terms, or a fresh approval's review */
export interface CancelledHeldRetry {
  retryOfLaunchId?: string;
  /** the approval allows one retry, and it was cancelled too */
  retried?: true;
  freshApproval?: { additionalPassAuthorization: CancelledPassApproval };
}

/** locate the cancelled dispatch's held pass launch, including after cancellation prunes the live operation */
export async function readCancelledHeldRetry(input: ReviewInvocationInput, operationId: string): Promise<CancelledHeldRetry | undefined> {
  const { workItem: owner, store, reads } = resolveReviewInvocation(input);
  const live = reads?.live ?? store;
  if (!live.capabilities.stateOffBranch || owner === undefined) return undefined;
  try {
    const outcome = (await createReviewOutcomePort(live, owner).read(operationId))?.value;
    if (outcome === undefined) return {};
    if (outcome.lineage.kind === "delivery-member") return undefined;
    const { repositoryId } = outcome.target;
    const requestId = reviewOutcomeLaunchRequestId(outcome);
    if (requestId === null) return undefined;
    const launch = findLocalRequestLaunch(await listRepositoryReviewLaunches(live, owner, repositoryId), requestId);
    if (launch !== undefined && launch.codeRead.heldPass === undefined) return undefined;
    const held = await readHeldAdditionalPass({ store: live, owner, repositoryId });
    // a pass since reviewed or replaced leaves its cancelled read nothing to retry
    if (held === undefined || (launch !== undefined && reviewDecisionKey(held.value) !== launch.codeRead.heldPass)) return undefined;
    return launch === undefined ? {} : {
      retryOfLaunchId: launch.id, ...await readFreshApproval({ ...input, store: live, owner }, outcome),
    };
  } catch {
    // the cancel is already recorded; an unreadable launch leaves the caller to identify the replacement
    return {};
  }
}

/** read the terms a fresh approval takes now, and whether the approval's one retry was also cancelled */
async function readFreshApproval(input: ReviewInvocationInput & { store: Store; owner: OwnerIdentity }, outcome: ReviewOutcome):
Promise<Pick<CancelledHeldRetry, "retried" | "freshApproval">> {
  const facts = createReviewCompositionContext(input).family.ports.inFlight.nativeFacts;
  const progress = await facts?.readLaunchedPassProgress?.();
  const listing = await facts?.outcomes.list();
  if (facts === undefined || listing?.status !== "complete") return {};
  const others = listing.records.map(({ value }) => value).filter(value => value.lane === outcome.lane
    && value.logicalPass === outcome.logicalPass && value.retryGeneration !== outcome.retryGeneration);
  const cancelled = await Promise.all(others.map(value => cancelledLocalOutcome(facts.decisions, value)));
  const { headSha } = await readReviewLaunchHead(input);
  return { ...cancelled.includes(true) && { retried: true },
    freshApproval: { additionalPassAuthorization: cancelledPassApproval(headSha, outcome.attemptId, progress) } };
}

type LocalCodeRead = Extract<ReviewLaunchCodeRead, { kind: "local" }>;
function findLocalRequestLaunch(launches: readonly ReviewLaunch[], requestId: string):
(ReviewLaunch & { codeRead: LocalCodeRead }) | undefined {
  return activeReviewLaunches(launches).reverse().find((launch): launch is ReviewLaunch & { codeRead: LocalCodeRead } =>
    launch.codeRead?.kind === "local" && launch.codeRead.requestId === requestId);
}

type LaunchContext = ReviewInvocationInput & { store: Store; workItem: OwnerIdentity; projectId: () => Promise<string> };

/** a stored local launch selected for the next authorized preparation */
export interface LocalLaunchReplay {
  headSha: string;
  codeRead: LocalCodeRead;
}

/** launch authority backed by a single exact owner's history */
export interface LocalLaunchAdmissionPort {
  requiresLaunch(lineage: LaneSubjectLineage, localCodeReaderUnavailable?: true): Promise<boolean>;
  readClaims(): Promise<readonly ReviewPassClaim[]>;
  read(id: string): Promise<LocalLaunchReplay>;
  findRead?(requestId: string): Promise<LocalCodeRead | undefined>;
  requestIds(): Promise<ReadonlySet<string>>;
  /** the design text a design unit's launch bound for this request, refusing one that moved since */
  readDesign?(requestId: string, relaunch: (launchId: string) => string): Promise<ReviewLaunchDesign | undefined>;
  publish(request: ReviewLaunchRequest | undefined, admission: LocalReviewAdmission, baseTipSha: string,
    supersedes?: string, orderedRead?: OrderedLocalRead): Promise<void>;
}

async function publishCodeOnlyLaunch(input: LaunchContext, target: ReviewTarget, codeRead: LocalCodeRead,
  previous: ReviewLaunch | undefined): Promise<void> {
  const { branch, headSha } = await readReviewLaunchHead(input);
  const { basis, observed } = await readReviewLaunchSource(input, branch);
  if (headSha !== target.headSha || !sameOwner(basis.owner, input.workItem)
    || basis.owner.type !== "work-item" || basis.owner.uid === undefined) {
    throw new LocalPrepareCommandError("the checkout or review owner changed; retry local prepare at the current head");
  }
  const recordedAt = new Date(Math.max(Date.now(), previous === undefined ? 0 : Date.parse(previous.recordedAt) + 1)).toISOString();
  const header = { schemaVersion: 1 as const, id: randomUUID(), repositoryId: target.repositoryId, recordedAt, codeRead };
  const prior = basis.kind === "singleton" ? await readPriorLaunchMarks(input.store, basis, target.repositoryId) : undefined;
  const moved = prior !== undefined && prior.binding.singleton.headSha !== headSha;
  await createReviewLaunch(input.store, basis.owner, basis.kind === "errand"
    ? { ...header, binding: { kind: "errand", headSha } }
    : { ...header, binding: { kind: "singleton", singleton: { headSha, workUnit: basis.owner.name, uid: basis.owner.uid } },
      artifacts: basis.artifacts, criteria: prior?.criteria ?? [], ...(moved ? { criteriaMarking: "re-mark-after-read" } : {}) }, observed);
}

/** whether a launch holds the answers a fix round carries, for the approval the round names */
function replaysFixRound(launch: ReviewLaunch, fixRound: string): boolean {
  if (!("postPublicationFixes" in launch)) return false;
  const round = parseReviewFixRound(fixRound);
  return isDeepStrictEqual(launch.postPublicationFixes, round.answers)
    && (launch.fixRoundApproval === undefined || isDeepStrictEqual(launch.fixRoundApproval, fixRoundApproval(round)));
}

/** open the launch writer and readers over the same invocation as the local operation */
export function createLocalLaunchAdmissionPort(input: LaunchContext,
  readClaims: () => Promise<readonly ReviewPassClaim[]>): LocalLaunchAdmissionPort {
  const readLaunches = async () => listRepositoryReviewLaunches(input.store, input.workItem, await input.projectId());
  const findLaunch = async (requestId: string) => findLocalRequestLaunch(await readLaunches(), requestId);
  return {
    readClaims,
    requiresLaunch: async (lineage, localCodeReaderUnavailable) => localCodeReaderUnavailable !== true
      && hasHeadBoundLaterReads(lineage, input.store.capabilities.stateOffBranch,
        lineage.kind === "head-bound" && lineage.vehicleKind === "errand"
          && (await readConfigSettings(input.cwd)).settings["branch.protection"] === "full") === true,
    read: async id => {
      const launches = await readLaunches();
      if (launches.some(launch => launch.supersedes === id)) {
        throw new LocalPrepareCommandError("the local request was superseded; use the new launch to retry preparation");
      }
      const launch = launches.find(value => value.id === id);
      if (launch?.codeRead?.kind !== "local") {
        throw new LocalPrepareCommandError("the launch must name a local request of this review owner");
      }
      return { headSha: launch.binding.kind === "singleton" ? launch.binding.singleton.headSha : launch.binding.headSha,
        codeRead: launch.codeRead };
    },
    findRead: async requestId => (await findLaunch(requestId))?.codeRead,
    requestIds: async () => reviewLaunchRequestIds(await readLaunches()),
    readDesign: async (requestId, relaunch) => {
      const launch = await findLaunch(requestId);
      return launch === undefined || !("artifacts" in launch) ? undefined
        : readBoundLaunchDesign(input.store, input.workItem, launch.artifacts.design, relaunch(launch.id));
    },
    publish: async (request, admission, baseTipSha, supersedes, orderedRead) => {
      const { logicalPass, retryGeneration, target } = admission;
      const requestId = localLaunchRequestId(admission);
      const launches = await readLaunches();
      const matching = activeReviewLaunches(launches).find(launch => launch.codeRead?.requestId === requestId && launch.id !== supersedes);
      const held = matching === undefined && admission.coverageAdmission.requestedCoverage === "complete"
        ? await readHeldAdditionalPass({ store: input.store, owner: input.workItem, repositoryId: target.repositoryId }) : undefined;
      const heldPass = matching?.codeRead?.heldPass ?? (held === undefined ? undefined : reviewDecisionKey(held.value));
      const codeRead = { kind: "local" as const, requestId, baseTipSha, logicalPass, retryGeneration,
        orderedRead: orderedRead ?? null, ...(heldPass === undefined ? {} : { heldPass }) };
      if (matching !== undefined) {
        // a fix round's launch is derived from the round alone, so the same round at the same request is its replay
        const replay = request === undefined || (request.fixRound !== undefined && replaysFixRound(matching, request.fixRound));
        if (replay && isDeepStrictEqual(matching.codeRead, codeRead)) return;
        throw new LocalPrepareCommandError(`launch ${matching.id} already names this request; prepare using its exact launch ID`);
      }
      if (request !== undefined) await recordReviewLaunch(request, input, { target, supersedes, codeRead });
      else await publishCodeOnlyLaunch(input, target, codeRead, launches.at(-1));
    },
  };
}

/** recover the admitted read for a pending or ended local attempt */
export async function readLocalAttemptLaunch(input: { request: LocalPrepareRequest; dependencies: Pick<LocalPrepareDependencies, "launches"> },
  attempt: LaneProgressState["attempts"][number]): Promise<LocalCodeRead | undefined> {
  if (input.request.launchReplay !== undefined) return input.request.launchReplay.codeRead;
  const requestId = reviewAttemptLaunchRequestId(attempt);
  return requestId === null ? undefined : input.dependencies.launches?.findRead?.(requestId);
}

/** the design the attempt's launch bound, as text for the code read's brief; nothing for a read no design unit launched */
export async function readLocalReviewerDesign(launches: LocalLaunchAdmissionPort | undefined, state: LocalReviewState):
Promise<{ design?: ReviewLaunchDesign }> {
  const requestId = reviewLaunchRequestId({ kind: "local", operationId: state.operationId,
    evaluatorRequestId: state.request.requestId, logicalPass: state.logicalPass, retryGeneration: state.retryGeneration });
  const relaunch = (launchId: string) => `cancel review operation ${state.operationId} with arc review local cancel -, `
    + `then size the changeset and prepare its replacement with a new launch naming retryOfLaunchId ${launchId}, `
    + "which binds the design as it stands.";
  const design = await launches?.readDesign?.(requestId, relaunch);
  return design === undefined ? {} : { design };
}

/** derive the launch request ID from an already resolved local admission */
export function localLaunchRequestId(admission: LocalReviewAdmission): CanonicalDigest {
  const { operationId, carrier, logicalPass, retryGeneration } = admission;
  return reviewLaunchRequestId({ kind: "local", operationId,
    evaluatorRequestId: carrier.request.requestId, logicalPass, retryGeneration });
}

/** resolve a caller's exact launch before looking for replayable execution */
export async function bindLocalLaunchReplay(request: LocalPrepareRequest,
  launches: LocalLaunchAdmissionPort | undefined): Promise<LocalPrepareRequest> {
  if (request.launchId === undefined) return request;
  if (launches === undefined) throw new LocalPrepareCommandError("launch re-entry requires stored review state");
  return { ...request, launchReplay: await launches.read(request.launchId) };
}

async function readRetryOfLaunch(request: LocalPrepareRequest, launches: LocalLaunchAdmissionPort, owner: LaneProgressState | null,
  facts: LocalPrepareDependencies["operationStore"]["nativeFacts"], approvalAfter: ApprovalAfterCancel) {
  if (request.retryOfLaunchId === undefined) return undefined;
  const { codeRead } = await launches.read(request.retryOfLaunchId);
  if (codeRead.heldPass !== undefined && codeRead.heldPass !== request.policyJudgment?.additionalPassAuthorization?.decisionKey) {
    throw new LocalPrepareInputError("the additional pass this launch was for has since been reviewed, replaced or stopped; "
      + "run arc review resolve - at this head for what the change still owes");
  }
  const attempt = owner?.attempts.filter(attempt => attempt.logicalPass === codeRead.logicalPass).at(-1);
  if (attempt === undefined || reviewAttemptLaunchRequestId(attempt) !== codeRead.requestId
    || (attempt.outcome !== "stale-target" && attempt.outcome !== "terminal-failure")) {
    throw new LocalPrepareCommandError("retry must name the last failed local request in its logical pass");
  }
  const outcome = await facts?.outcomes.read(attempt.attemptId);
  const local = outcome?.value.local;
  const isCancelled = outcome !== undefined && outcome !== null && await cancelledLocalOutcome(facts?.decisions, outcome.value);
  if (isCancelled && await hasPriorCancelledGeneration(facts, owner, attempt)) {
    if (codeRead.heldPass !== undefined) {
      throw await spentHeldRetry(attempt.attemptId, approvalAfter);
    }
    const replacement = attempt.admittedBy === undefined ? "the one replacement" : "the approval's one replacement";
    throw new LocalPrepareInputError(`${replacement} was also cancelled; take an Owner-accepted stop at this head with `
      + "arc review stop, or move to a new head (the next fix commit or a base merge), obtain a fresh approval with "
      + "arc review respond and launch a fresh review");
  }
  return { attempt, codeRead, local: isCancelled ? local : undefined };
}

/** the terms a fresh approval takes after one cancelled read of a held pass */
type ApprovalAfterCancel = (operationId: string) => Promise<CancelledPassApproval>;

/** refuse a second retry under one approval, naming what can still follow */
async function spentHeldRetry(operationId: string, approvalAfter: ApprovalAfterCancel): Promise<LocalPrepareInputError> {
  return new LocalPrepareInputError(`the approval's one replacement was also cancelled. ${freshApprovalRoute(await approvalAfter(operationId))}, `
    + "or take an Owner-accepted stop at this head with arc review stop");
}

/** how new terms reach a held pass whose read was cancelled; nothing for a read that holds none */
async function newTermsRoute(heldPass: string | undefined, operationId: string, approvalAfter: ApprovalAfterCancel): Promise<string | undefined> {
  return heldPass === undefined ? undefined : `. ${freshApprovalRoute(await approvalAfter(operationId))}`;
}

function retryableLocalEnding(attempt: LaneProgressState["attempts"][number]): boolean {
  return attempt.local !== undefined && (attempt.outcome === "terminal-failure" || attempt.outcome === "stale-target");
}

async function hasPriorCancelledGeneration(facts: LocalPrepareDependencies["operationStore"]["nativeFacts"],
  owner: LaneProgressState | null, current: LaneProgressState["attempts"][number]): Promise<boolean> {
  if (facts === undefined || owner === null) return false;
  for (const attempt of owner.attempts) {
    if (attempt.logicalPass !== current.logicalPass || attempt.retryGeneration >= current.retryGeneration
      || !retryableLocalEnding(attempt)) continue;
    const stored = await facts.outcomes.read(attempt.attemptId);
    if (stored !== null && await cancelledLocalOutcome(facts.decisions, stored.value)) return true;
  }
  return false;
}

function retryTermsMatch(admission: LocalReviewAdmission, previous: NonNullable<Awaited<ReturnType<typeof readRetryOfLaunch>>>["local"]) {
  if (previous === undefined) return true;
  return isDeepStrictEqual(previous.vehicle, admission.authority.vehicle)
    && isDeepStrictEqual(localReviewRetryActorContract(previous), localReviewRetryActorContract({
      request: admission.carrier.request, attestation: admission.carrier.attestation,
      attestationRuntimeKind: admission.authority.attestationRuntimeKind, policyBindingDigest: admission.policyBindingDigest,
    }));
}

async function requireCancelledApprovalRetry(request: LocalPrepareRequest, launches: LocalLaunchAdmissionPort,
  owner: LaneProgressState | null, facts: LocalPrepareDependencies["operationStore"]["nativeFacts"],
  retry: Awaited<ReturnType<typeof readRetryOfLaunch>>, approvalAfter: ApprovalAfterCancel): Promise<void> {
  const conditional = request.policyJudgment?.ceilingOverride?.conditionalPassAuthorizationId;
  const held = request.policyJudgment?.additionalPassAuthorization?.decisionKey;
  if (facts === undefined || (conditional === undefined && held === undefined)) return;
  for (const attempt of [...owner?.attempts ?? []].reverse()) {
    if (!retryableLocalEnding(attempt)) continue;
    const requestId = reviewAttemptLaunchRequestId(attempt);
    const read = held === undefined || requestId === null ? undefined : await launches.findRead?.(requestId);
    const sameApproval = (conditional !== undefined && attempt.admittedBy === conditional)
      || (held !== undefined && held === read?.heldPass);
    if (!sameApproval) continue;
    const outcome = await facts.outcomes.read(attempt.attemptId);
    if (outcome === null || !await cancelledLocalOutcome(facts.decisions, outcome.value)) return;
    if (retry?.attempt.logicalPass === attempt.logicalPass) return;
    throw await cancelledReadRefusal(read?.heldPass, attempt.attemptId, () => hasPriorCancelledGeneration(facts, owner, attempt), approvalAfter);
  }
}

/** refuse a new read under an approval whose last read was cancelled, naming its one retry only while that is unused */
async function cancelledReadRefusal(heldPass: string | undefined, operationId: string, isRetrySpent: () => Promise<boolean>,
  approvalAfter: ApprovalAfterCancel): Promise<LocalPrepareInputError> {
  if (heldPass !== undefined && await isRetrySpent()) return spentHeldRetry(operationId, approvalAfter);
  return new LocalPrepareInputError("this approval's local dispatch was cancelled; name its last launch in retryOfLaunchId and retry the "
    + `original terms${await newTermsRoute(heldPass, operationId, approvalAfter) ?? ", or obtain a fresh approval for a new review"}`);
}

function readReusableLocalIntent(replay: LocalLaunchReplay | undefined, target: ReviewTarget, baseTipSha: string,
  claims: readonly ReviewPassClaim[]) {
  if (replay?.headSha !== target.headSha || replay.codeRead.baseTipSha !== baseTipSha) return undefined;
  const { logicalPass, retryGeneration } = replay.codeRead;
  return claims.some(claim => claim.lineage.kind !== "delivery-member"
    && claim.logicalPass === logicalPass && claim.retryGeneration >= retryGeneration) ? undefined : replay.codeRead;
}

/** select launched progress and check the observation before reusing unadmitted intent */
export async function localLaunchProgress(input: {
  request: LocalPrepareRequest;
  dependencies: Pick<LocalPrepareDependencies, "launches" | "readBaseTip" | "operationStore">;
  target: ReviewTarget;
  authority: LocalReviewAuthority;
  lineage: LaneSubjectLineage;
}, owner: LaneProgressState | null, ordered: boolean) {
  const { launch: request, launchReplay } = input.request;
  const heldComplete = input.request.policyJudgment?.additionalPassAuthorization?.basis !== undefined
    && input.request.coverageAdmission?.requestedCoverage !== "incremental";
  const { launches, readBaseTip } = input.dependencies;
  if (request === undefined && launchReplay === undefined && !ordered && !heldComplete) {
    if (await launches?.requiresLaunch(input.lineage, input.request.localCodeReaderUnavailable)) {
      throw new LocalPrepareInputError("A fresh local review requires a launch. Run arc review changeset resolve "
        + "with forLaunch set to true, then run arc review local prepare with that sizing in the launch.");
    }
    return { owner, allocation: undefined };
  }
  if (launches === undefined || readBaseTip === undefined || input.authority.vehicle.kind === "delivery-member") {
    throw new LocalPrepareCommandError("a launched read requires the stored review owner and its observed target");
  }
  const claims = await launches.readClaims();
  const blocker = pendingReviewPassBlocker(claims);
  if (blocker !== undefined) {
    const store = input.dependencies.operationStore;
    const { state } = await store.readOperation(blocker.pendingOperationId);
    if (state?.kind === "local-review" && await readLocalCancellation(store.nativeFacts?.decisions, state)) {
      throw new LocalPrepareCommandError(finishLocalCancellation(state.operationId));
    }
    throw new LocalPrepareCommandError(pendingReviewPassRemedy(blocker));
  }
  const { target } = input;
  const baseTipSha = await readBaseTip(target.baseRef);
  const reused = readReusableLocalIntent(launchReplay, target, baseTipSha, claims);
  if (reused === undefined && request === undefined && launchReplay !== undefined) {
    throw new LocalPrepareCommandError("the unadmitted launch's head or base tip changed, or another request holds its pass; size the observed change set and launch it again");
  }
  const facts = input.dependencies.operationStore.nativeFacts;
  const approvalAfter: ApprovalAfterCancel = async operationId =>
    cancelledPassApproval(target.headSha, operationId, await facts?.readLaunchedPassProgress?.());
  const retry = await readRetryOfLaunch(input.request, launches, owner, facts, approvalAfter);
  if (reused === undefined) await requireCancelledApprovalRetry(input.request, launches, owner, facts, retry, approvalAfter);
  const allocation = reused ?? (retry === undefined ? allocateFreshReviewPass(claims)
    : { logicalPass: retry.attempt.logicalPass, retryGeneration: retry.attempt.retryGeneration + 1 });
  const launched = await launches.requestIds();
  const attempts = owner?.attempts.filter(attempt => launched.has(reviewAttemptLaunchRequestId(attempt) ?? "")) ?? [];
  const completedPasses = new Set(attempts.filter(attempt => attempt.terminalProducer).map(attempt => attempt.logicalPass)).size;
  const counts = await facts?.readLaunchedPassProgress?.();
  return { allocation, counts, retry: retry?.attempt, owner: owner === null ? null : { ...owner, attempts, completedPasses },
    publish: async (admission: LocalReviewAdmissionInput, orderedRead?: OrderedLocalRead) => {
      const resolved = createLocalReviewAdmission(admission);
      if (retry !== undefined && (!retryTermsMatch(resolved, retry.local) || localLaunchRequestId(createLocalReviewAdmission({
        ...admission, retryGeneration: retry.attempt.retryGeneration,
      })) !== retry.codeRead.requestId)) {
        throw new LocalPrepareInputError("the replacement changes the failed review's terms; retry the original terms"
          + (await newTermsRoute(retry.local && retry.codeRead.heldPass, retry.attempt.attemptId, approvalAfter) ?? " or launch a fresh review"));
      }
      if (reused !== undefined) {
        if (localLaunchRequestId(resolved) !== reused.requestId || !isDeepStrictEqual(orderedRead ?? null, reused.orderedRead)) {
          throw new LocalPrepareCommandError("the requested local review does not match the launch; retry its original review terms");
        }
        return;
      }
      if (retry?.local !== undefined && retry.attempt.admittedBy !== input.request.policyJudgment?.ceilingOverride?.conditionalPassAuthorizationId) {
        throw new LocalPrepareInputError("the replacement uses a different approved-fix decision; retry using the original approval "
          + "or launch a fresh review with the new approval");
      }
      await launches.publish(request, resolved, baseTipSha, input.request.launchId, orderedRead);
    } };
}

/** Read-only checkout composition for lineage facts and rejected findings. */
import type { LaunchedReviewLook } from "../core/review-pass-allocation.js";
import type { RawGitExec } from "../../../lib/git/exec.js";
import { resolveReviewInvocation, type ReviewInvocationInput } from "./invocation.js";
import { createReviewCompositionContext } from "./composition-context.js";
import type { ApprovedDispositionRecordReader, ReviewInFlightPort } from "../core/ports.js";
import { readConfigSettings } from "../../../lib/config/status-reader.js";
import { RepositoryGitCommonStatePublisher } from "../../../lib/git-common-state.js";
import { createRawGitExec } from "../../../lib/io-context.js";
import { createLocalReviewCandidateReader } from "./local-review-candidate-reader.js";
import { readStoredSubmissionBoundary } from "../../../lib/store/kinds/review/integration-boundary/access.js";
import { spineRemedy, SpineRemedySchema, type SpineRemedy } from "../../integration/spine-refusal.js";
import { createReviewTarget } from "../core/gate-contract-v2.js";
import type { LaneProgressState } from "../core/operation-state-schema.js";
import type { LaneSubjectLineage } from "../core/lane-admission.js";
import { readLocalReviewLiveContext, type ResolvedLocalReviewLiveContext } from "../hosts/local/live-context.js";
import { readRepositoryIdentity } from "../hosts/local/git-common-state.js";
import { deriveLocalReviewTarget, deriveLocalReviewTargetFacts, readLocalReviewBaseTip } from "../hosts/local/repository-target.js";
import { LocalReviewAuthorityError } from "../hosts/local/review-authority.js";
import { createReadOnlyRepositoryReviewResultReader } from "../hosts/local/review-result-reader-composition.js";
import { countCompleteLogicalPasses, readLaneResponsePerformance } from "../lane-progress.js";
import { deriveReviewNextPassContext } from "../policy/review-next-pass.js";
import type { ReviewNextPassContext } from "../policy/review-next-pass-schema.js";
import { parseReviewSourceIds } from "../policy/lane-policy-config.js";
import { readLanePolicy } from "./review-run.js";
import { projectReviewLaneRead, type ReviewLaneReadRequest, type ReviewLaneReadEnvelope } from "../lane-read.js";
import { createLocalReviewSubjectResolver } from "./local-review-subject.js";
import { resolveLocalPolicyTarget, createLocalContributionConfirmation } from "./local-correction-context.js";
import { readReviewLaneHistory } from "./lane-history.js";
import { readLocalDeltaAdmissionSurface } from "./local-reserved-obligation.js";
import { ReviewVehicleUnresolvedError } from "../../../lib/store/kinds/review/errors.js";
import { nativeRefusalReport } from "../../../lib/store/native-refusal.js";
import { FrontlineReviewWorkError } from "../../../lib/store/kinds/review/stored-frontline.js";
import { completeFrontlineReviewVehicle } from "../../../lib/store/review-refusal-vehicle.js";
import { reviewFailureSpineRemedy } from "./project-identity-remedy.js";
import { hasHeadBoundLaterReads, type selectReviewSources } from "../policy/review-source-eligibility.js";

type LaneReadBoundary = ReviewInvocationInput & { rawGit?: RawGitExec };
type LaneNextContext = { launchedLooks?: readonly LaunchedReviewLook[]; nextPassContext: ReviewNextPassContext; policyTarget?: Parameters<typeof selectReviewSources>[0]["target"] };

async function readNextContext(input: LaneReadBoundary & {
  candidateReader: ReturnType<typeof createLocalReviewCandidateReader>;
  target: ReturnType<typeof createReviewTarget>; lineage: LaneSubjectLineage; progress: readonly LaneProgressState[];
  workUnitId?: string; sources: readonly string[]; operationStore: ReviewInFlightPort;
  dispositionStore: ApprovedDispositionRecordReader; publisher: RepositoryGitCommonStatePublisher;
  readObservedBaseTip: () => Promise<string>;
  fullErrand: boolean;
}): Promise<LaneNextContext> {
  const headBoundLaterReads = hasHeadBoundLaterReads(input.lineage, input.store?.capabilities.stateOffBranch === true, input.fullErrand);
  const launched = headBoundLaterReads
    ? await input.operationStore.nativeFacts?.readLaunchedPassProgress?.() : undefined;
  const launchedLooks = headBoundLaterReads ? launched?.looks ?? [] : undefined;
  const completePasses = headBoundLaterReads ? launched?.completePasses ?? 0
    : input.progress.reduce((count, owner) => count + countCompleteLogicalPasses(owner.attempts), 0);
  const attempts = input.progress.flatMap(owner => owner.attempts);
  const terminal = launchedLooks === undefined ? attempts.filter(attempt => attempt.terminalProducer).at(-1)
    : attempts.find(attempt => attempt.attemptId === launchedLooks.at(-1)?.producerId);
  if (terminal === undefined) return { launchedLooks,
    nextPassContext: { completePasses, convergence: "none", responseDue: false, incremental: null } };
  const resultReader = createReadOnlyRepositoryReviewResultReader(input.publisher, input.target.repositoryId, input);
  const predecessor = await resultReader.readResult(terminal.attemptId);
  const { obligation, reasons, rubricVersion, rubricDigest, retrigger, count } = predecessor.requirement;
  const boundary = input.workUnitId === undefined ? null : await readStoredSubmissionBoundary(input.cwd, input.workUnitId,
    { store: input.store, exec: input.exec, owner: input.workItem });
  const standardReview = boundary?.reservation?.obligation ?? { obligation, reasons, rubricVersion, rubricDigest, retrigger, count };
  const candidate = input.lineage.kind === "candidate" && input.workUnitId !== undefined
    ? await input.candidateReader.read(input.workUnitId) : null;
  const policyTarget = input.lineage.kind === "delivery-member" ? { repository: "local", pullRequest: null }
    : await resolveLocalPolicyTarget(input, input.target.repositoryId, input.target, input.target.baseRef);
  const context = { input, dispositionStore: input.dispositionStore, operationStore: input.operationStore };
  const confirm = createLocalContributionConfirmation({ context, repositoryId: input.target.repositoryId,
    baseRef: input.target.baseRef, policyTarget, candidate, readObservedBaseTip: input.readObservedBaseTip });
  const nextPassContext = await deriveReviewNextPassContext({ predecessor, completePasses,
    headBoundLaterReads, predecessorLogicalPass: launched?.terminal,
    completedPasses: launched?.completedPasses ?? input.progress.reduce((sum, owner) => sum + owner.completedPasses, 0), currentTarget: input.target, currentLineage: input.lineage,
    standardReview, resultReader, dispositionStore: input.dispositionStore, rangeProof: input,
    readResponsePerformance: result => readLaneResponsePerformance(input.operationStore, result),
    confirmApplicability: (before, current) => confirm(before, current.target, current.admission.lineage, current),
    confirmCurrentApplicability: before => confirm(before, input.target, input.lineage),
    candidateProof: { candidate, ...input, baseRef: input.target.baseRef, observeTarget: observedBaseTipSha =>
      deriveLocalReviewTarget({ ...input, repositoryId: input.target.repositoryId, baseRef: input.target.baseRef, observedBaseTipSha }) },
    deltaAdmission: { sources: input.sources, surface: await readLocalDeltaAdmissionSurface({ ...input,
      pullRequest: policyTarget.pullRequest }) } });
  return { launchedLooks, nextPassContext, policyTarget: { ...policyTarget, headSha: input.target.headSha } };
}

async function readResolvedLane(request: ReviewLaneReadRequest, input: LaneReadBoundary): Promise<ReviewLaneReadEnvelope> {
  let live: Promise<ResolvedLocalReviewLiveContext> | undefined;
  const readLive = () => live ??= readLocalReviewLiveContext(input);
  if (input.store?.capabilities.stateOffBranch === true && input.workItem === undefined) {
    const selected = await readLive();
    if (selected.workItem !== undefined) input.workItem = selected.workItem;
  }
  const candidateReader = createLocalReviewCandidateReader(input);
  const resolver = createLocalReviewSubjectResolver({ ...input, readLive, readOnly: true, candidateReader });
  const { vehicle, member } = await resolver.resolveVehicle(request.memberHeadObjectId);
  const workUnitId = vehicle.kind === "work-unit" ? vehicle.identity : member?.workUnitId;
  const settings = (await readConfigSettings(input.cwd)).settings;
  const baseRef = settings["branch.base"];
  const readObservedBaseTip = () => readLocalReviewBaseTip({ ...input, baseRef });
  const coordinates = await deriveLocalReviewTargetFacts({ ...input, baseRef,
    ...(member === null ? { observedBaseTipSha: await readObservedBaseTip() }
      : { memberCoordinates: { headSha: member.head, diffBaseSha: member.base } }) });
  const lineage = await resolver.resolveLineage(vehicle, coordinates.headSha, undefined, member ?? undefined);
  const { publisher, family } = createReviewCompositionContext(input);
  const repositoryId = await readRepositoryIdentity(publisher, input);
  const operationStore = family.ports.inFlight;
  const dispositionStore = family.ports.dispositions;
  const history = repositoryId === null ? { progress: [], inheritedLineages: [], dispositions: [] }
    : await readReviewLaneHistory({ resolveSupersessionAncestors: resolver.resolveSupersessionAncestors,
      store: operationStore, dispositionStore, repositoryId, headSha: coordinates.headSha, lineage, workUnitId });
  const target = repositoryId === null ? null : createReviewTarget({ schemaVersion: 2,
    semanticsVersion: "review-gate/v2", repositoryId, ...coordinates });
  const sources = parseReviewSourceIds(settings["review.standard_sources"]);
  const next = target === null ? { nextPassContext: { completePasses: 0, convergence: "none" as const, responseDue: false, incremental: null } }
    : await readNextContext({ ...input, ...history, target, lineage, workUnitId, candidateReader,
      sources, operationStore, dispositionStore, publisher, readObservedBaseTip, fullErrand: settings["branch.protection"] === "full" });
  return projectReviewLaneRead({ ...history, ...next, lineage, target: coordinates, sources,
    localCodeReaderUnavailable: request.localCodeReaderUnavailable,
    ceiling: (await readLanePolicy(input, { lane: "standard", settings })).maxPasses, exec: input.reads?.rawExec(input.rawGit) ?? input.rawGit ?? createRawGitExec(input.cwd) });
}

const LANE_READ_RETRY = ["arc", "review", "lane", "read", "-"] as const;

function refusedLaneRead(code: string, detail: string, remedy: SpineRemedy): ReviewLaneReadEnvelope {
  return { schemaVersion: 1, mode: "review-lane-read", state: "refused", nextAction: "stop", diagnostics: [],
    payload: { code, detail, remedy } };
}

// A native typed refusal reports under its own code, carrying its condition and remedy. A missing vehicle keeps its
// reason as the code and the lane read's own correction, which names this checkout.
function nativeLaneReadRefusal(error: unknown, request: ReviewLaneReadRequest): ReviewLaneReadEnvelope | null {
  const report = error instanceof ReviewVehicleUnresolvedError ? null : nativeRefusalReport(error);
  return report === null ? null : refusedLaneRead(report.code, report.condition,
    reviewFailureSpineRemedy(report.condition, report.remedy, LANE_READ_RETRY, request));
}

/** Read the authenticated checkout subject without publishing any review state. */
export async function readReviewLane(request: ReviewLaneReadRequest, input: LaneReadBoundary): Promise<ReviewLaneReadEnvelope> {
  let selected = input;
  try {
    selected = { ...input, ...resolveReviewInvocation(input) };
    return await readResolvedLane(request, selected);
  }
  catch (error) {
    if (error instanceof FrontlineReviewWorkError) {
      await completeFrontlineReviewVehicle(error, selected.store, selected.workItem);
      return refusedLaneRead("lane-read-unavailable", error.message, SpineRemedySchema.parse({
        invariant: error.message, text: error.remedy.text, argv: [...LANE_READ_RETRY], stdin: request,
      }));
    }
    const typed = nativeLaneReadRefusal(error, request);
    if (typed !== null) return typed;
    const code = error instanceof LocalReviewAuthorityError ? error.reason
      : error instanceof Error && "reason" in error && typeof error.reason === "string" ? error.reason : "lane-read-unavailable";
    const detail = error instanceof Error ? error.message : String(error);
    const correction = request.memberHeadObjectId === undefined
      ? `Use the checkout for the intended Errand claim or Candidate (current checkout: ${input.cwd}), then retry`
      : `Use the owning design-unit checkout (${input.cwd}) and a bound delivery member head;`
        + ` requested ${request.memberHeadObjectId}. Retry`;
    return refusedLaneRead(code, detail, spineRemedy(detail, correction, LANE_READ_RETRY, request));
  }
}

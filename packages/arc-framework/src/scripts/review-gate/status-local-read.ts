/** compose review status before the checkout head has an exact pull request */
import { workUnitPathTreatmentContext } from "../../lib/base-drift/current-adapters.js";
import { resolveChangeRequestLifecycleConfiguration } from "../../lib/errand/change-request-lifecycle.js";
import { isErrandBranchType } from "../../lib/errand/branch-type.js";
import { resolveSoleMergeBase } from "../../lib/git/base-overlap.js";
import { resolveIdentity } from "../../lib/git/identity.js";
import type { RawGitExec } from "../../lib/git/exec.js";
import { compareReviewToHead } from "../../lib/git/review-comparison.js";
import { sameOwner, type OwnerIdentity } from "../../lib/store/identity.js";
import { readStoredSubmissionBoundaryVersioned } from "../../lib/store/kinds/review/integration-boundary/access.js";
import { readLatestReviewStartingPointEvidence } from "../../lib/store/kinds/review/launch/starting-point.js";
import type { LocalChangeRequestResolutionPort, LocalHeadAdvance } from "./change-request.js";
import type { ReviewSubjectResolution } from "./core/review-subject.js";
import { readLocalReviewBaseTip } from "./hosts/local/repository-target.js";
import { readRepositoryIdentity } from "./hosts/local/git-common-state.js";
import { createReviewCompositionContext } from "./runtime/composition-context.js";
import type { ReviewInvocationInput } from "./runtime/invocation.js";
import { refuseOlderSingletonBoundary } from "./runtime/singleton-publication.js";
import { resolveNamedReviewWorkUnitInvocation } from "./runtime/review-work-unit.js";
import { selectErrandStatus } from "./status-errand.js";
import type { ErrandStatusSelection } from "./status-errand-selection.js";
import type { ReviewStatusObservation } from "./status.js";
import { projectAcceptedStopStatus, readAcceptedStopComparison } from "./runtime/accepted-stop-policy.js";
import { readConfigSettings } from "../../lib/config/status-reader.js";
import { resolveConfiguredLanePolicy } from "./policy/lane-policy-config.js";
import { runnableReviewSources, selectLaterReviewSource, sourceAwaitingPullRequest, type LaterReviewSource }
  from "./policy/review-source-eligibility.js";
import { projectStatusClosure, readStatusClosure } from "./status-singleton.js";
import type { ReviewClosure } from "./review-closure-schema.js";
import { readOwedCompletePass, type OwedCompletePass } from "./runtime/owed-complete-pass.js";
import { projectLaterReviewStatus } from "./status-driver-refusal.js";
import { boundObligationLevel, type BoundObligationLevel } from "./status-obligation-level.js";

type LocalStatusInput = ReviewInvocationInput & {
  readonly advance: LocalHeadAdvance;
  readonly subject: ReviewSubjectResolution;
  readonly baseRef: string;
  readonly remote: string;
  readonly repository: string;
  readonly port: LocalChangeRequestResolutionPort;
  readonly rawExec?: RawGitExec;
  readonly localCodeReaderUnavailable?: true;
};

type LocalStatusOwner = { readonly workItem?: OwnerIdentity; readonly workUnitId?: string;
  /** the level the publication boundary's reserved terms set, where it holds a reservation */
  readonly reservedLevel?: BoundObligationLevel; readonly reservedSources?: readonly string[] };

async function readErrandOwner(input: LocalStatusInput, selection: Extract<ErrandStatusSelection, { kind: "matched" }>):
Promise<LocalStatusOwner> {
  const { record, workItem } = selection;
  if (record.state === "awaiting-merge") {
    const { candidate, target } = input.advance;
    const retained = record.changeRequest;
    const exec: typeof input.exec = (command, args, options) => input.exec(command, args, { ...options, cwd: input.cwd });
    const configured = await resolveChangeRequestLifecycleConfiguration(exec, input.baseRef, input.remote);
    if (candidate === null || configured === null || retained.baseRef !== input.baseRef
      || retained.hostRef.toLowerCase() !== configured.hostRef.toLowerCase()
      || !await input.port.isAncestor(retained.headSha, target.headSha)) {
      throw new Error("The retained Errand request does not match this branch, base and head history. Restore the matching request and reconcile its head before retrying.");
    }
  }
  return { workItem };
}

/** select the Errand claim before reading status evidence under its owner */
export async function readLocalStatusErrand(input: LocalStatusInput): Promise<Exclude<ErrandStatusSelection, { kind: "blocked" }>> {
  const { target } = input.advance;
  if (!isErrandBranchType(target.headRef.split("/", 1)[0] ?? "")) return { kind: "none" };
  const exec: typeof input.exec = (command, args, options) => input.exec(command, args, { ...options, cwd: input.cwd });
  const identity = await (input.reads?.identity() ?? resolveIdentity({ exec }));
  const selection = identity === null ? { kind: "none" as const } : await selectErrandStatus(input, identity, exec, target);
  if (selection.kind === "blocked") throw new Error(selection.detail);
  if (selection.kind === "matched" && input.workItem !== undefined
    && (selection.workItem === undefined || !sameOwner(input.workItem, selection.workItem))) {
    throw new Error("The selected Errand belongs to another claim generation. Re-enter from the owning checkout, then retry.");
  }
  return selection;
}

async function readLocalStatusOwner(input: LocalStatusInput, errand?: Awaited<ReturnType<typeof readLocalStatusErrand>>): Promise<LocalStatusOwner> {
  const selection = errand ?? await readLocalStatusErrand(input);
  if (selection.kind === "matched") return readErrandOwner(input, selection);
  const { subject } = input;
  if (subject.status !== "resolved" || subject.member !== null) {
    throw new Error("The local branch has no matching singleton or ordinary Errand owner. Resolve its claim and retry from the owning checkout.");
  }
  const invocation = await resolveNamedReviewWorkUnitInvocation({ ...input,
    workItem: subject.workItem ?? input.workItem }, subject.workUnitId);
  if (input.workItem !== undefined && (invocation.workItem === undefined || !sameOwner(input.workItem, invocation.workItem))) {
    throw new Error("The selected design unit belongs to another generation. Re-enter from the owning checkout, then retry.");
  }
  const { boundary } = await readStoredSubmissionBoundaryVersioned(input.cwd, subject.workUnitId, { ...invocation, owner: invocation.workItem });
  if (invocation.workItem === undefined && boundary === null) {
    throw new Error("The local branch has no verified design-unit owner. Restore its publication boundary or retry from the owning checkout.");
  }
  if (invocation.workItem !== undefined) {
    await refuseOlderSingletonBoundary(invocation, subject.workUnitId, input.baseRef, boundary);
  }
  if (boundary?.locus === "delivery-status-required" || boundary?.reservation?.target.kind === "delivery") {
    throw new Error("Delivery status requires its exact published target. Use the work unit's delivery status route.");
  }
  const reservedLevel = boundObligationLevel(boundary?.reservation?.obligation.obligation);
  return { workItem: invocation.workItem, workUnitId: subject.workUnitId, reservedLevel, reservedSources: boundary?.reservation?.sources };
}

const localRead = { state: "review-required",
  detail: "The current checkout head needs a local review. Prepare it locally with arc review local prepare -." } as const;
const OWED_LOCAL_PASS = "The last complete review and its fixes' reads found something critical or major, so publication waits for another "
  + "complete review or an Owner-accepted stop. Past the review limit, that review needs the Owner's approval first.";
const CHOSEN_REVIEW = "The additional review the Owner chose runs on the pull request. ";
const reviewOff = { state: "settled", detail: "Standard review is off." } as const;

type LocalObligation = { readonly routedObligation: ReviewStatusObservation["routedObligation"];
  readonly obligationLevel?: BoundObligationLevel };

/** the local read's obligation with the level of the terms it read: the standing read's, else the boundary's */
async function localReviewObligation(input: LocalStatusInput, owner: LocalStatusOwner, baseTipSha: string):
Promise<LocalObligation> {
  let level = owner.reservedLevel;
  const routedObligation = await readLocalObligation(input, owner, baseTipSha, standing => { level = standing ?? level; });
  return { routedObligation, ...(level === undefined ? {} : { obligationLevel: level }) };
}

async function readLocalObligation(input: LocalStatusInput, owner: LocalStatusOwner, baseTipSha: string,
  bindStanding: (level: BoundObligationLevel | undefined) => void): Promise<ReviewStatusObservation["routedObligation"]> {
  if (owner.workItem === undefined) return readUnstartedLocalObligation(input, owner);
  const context = createReviewCompositionContext({ ...input, workItem: owner.workItem });
  if (context.family.mode !== "stored") return readUnstartedLocalObligation(input, owner);
  const repositoryId = await readRepositoryIdentity(context.publisher, context);
  if (repositoryId === null) throw new Error("The review repository identity is unavailable. Restore it, then retry status.");
  const coordinates = { ...input, store: context.store, repositoryId, owner: owner.workItem,
    headSha: input.advance.target.headSha, baseTipSha, hasPullRequest: input.advance.candidate !== null };
  const stopComparison = await readAcceptedStopComparison(coordinates);
  const accepted = await projectAcceptedStopStatus(coordinates, stopComparison);
  if (accepted !== undefined && accepted.state !== "settled") return accepted;
  const closure = await readStatusClosure({ ...coordinates, stopComparison, ownerAccepted: accepted !== undefined });
  const [blocker] = closure.blockers;
  // the first local prepare or publication launch can supply the initial walk
  const firstWalk = blocker?.kind === "criteria-launch-required" && blocker.launchId === undefined;
  if (accepted !== undefined || (blocker !== undefined && !firstWalk)) {
    return projectStatusClosure(blocker, accepted ?? localRead, "ahead");
  }
  const standing = await readLatestReviewStartingPointEvidence({ ...coordinates, outcomes: context.family.ports.outcomes });
  if (standing.kind === "unavailable") throw new Error(`${standing.detail} Restore the reviewed commits and retry status.`);
  if (standing.startingPoint === null) {
    const first = await readUnstartedLocalObligation(input, owner, closure.owedOnPullRequest?.sources);
    return first.state === "settled" ? projectStatusClosure(blocker, first, "ahead") : first;
  }
  bindStanding(boundObligationLevel(standing.outcome.requirement?.obligation));
  const owedPass = blocker !== undefined || owner.workUnitId === undefined || coordinates.hasPullRequest ? undefined
    : await readOwedCompletePass({ ...coordinates, closure });
  return compareLocalStanding(input, owner, { baseTipSha, startingPoint: standing.startingPoint, blocker, owedPass,
    onPullRequest: closure.owedOnPullRequest });
}

/** what an earlier review leaves to read at the head it was compared with */
interface LocalStanding {
  baseTipSha: string; startingPoint: Parameters<typeof compareReviewToHead>[0]["startingPoint"];
  blocker: ReviewClosure["blockers"][number] | undefined; owedPass: OwedCompletePass | undefined;
  onPullRequest: ReviewClosure["owedOnPullRequest"];
}

/** the reading of a head the standing review carries to, which can still wait for another review */
function carriedObligation(input: LocalStatusInput, { blocker, owedPass, onPullRequest }: LocalStanding): LocalObligation["routedObligation"] {
  // a design unit's publication waits for the complete pass its terms still owe wherever a local reader can take it
  if (owedPass !== undefined && selectLaterReviewSource({ sources: owedPass.sources, hasPullRequest: true,
    localCodeReaderUnavailable: input.localCodeReaderUnavailable }).kind === "local") return { state: "review-required", detail: OWED_LOCAL_PASS };
  const reader = onPullRequest === undefined ? undefined : selectLaterReviewSource({ sources: onPullRequest.sources, hasPullRequest: true,
    localCodeReaderUnavailable: true });
  if (blocker === undefined && onPullRequest !== undefined && reader?.kind === "hosted") {
    return awaitsPublication(input, reader, "decisionKey" in onPullRequest ? CHOSEN_REVIEW : "");
  }
  return projectStatusClosure(blocker, { state: "settled", detail: "The standing review carries to the current checkout head." }, "ahead");
}

async function compareLocalStanding(input: LocalStatusInput, owner: LocalStatusOwner, standing: LocalStanding):
Promise<LocalObligation["routedObligation"]> {
  const { baseTipSha, startingPoint, blocker } = standing;
  const comparison = await compareReviewToHead({ ...input, baseTipSha, currentHeadSha: input.advance.target.headSha,
    startingPoint,
    treatmentContext: owner.workUnitId === undefined ? {} : workUnitPathTreatmentContext(owner.workUnitId),
  });
  if (comparison.kind === "could-not-run") throw new Error(`${comparison.detail} ${comparison.recovery.remedy}`);
  if (comparison.kind === "reconcile-first") throw new Error(`${comparison.detail} ${comparison.remedy}`);
  if (comparison.kind === "carries") return carriedObligation(input, standing);
  const { settings } = await readConfigSettings(input.cwd);
  if (owner.workUnitId === undefined && settings["branch.protection"] !== "full") return localRead;
  const { sources } = resolveConfiguredLanePolicy({ lane: "standard", settings });
  if (sources.length === 0) return projectStatusClosure(blocker, reviewOff, "ahead");
  const { target, candidate } = input.advance;
  const reader = selectLaterReviewSource({ sources, hasPullRequest: true, localCodeReaderUnavailable: input.localCodeReaderUnavailable });
  if (candidate === null && reader.kind === "hosted") return awaitsPublication(input, reader);
  // the pull request identifies a possible reader, while the local head still needs publication
  return projectLaterReviewStatus({ sources, target: { ...target, pullRequest: candidate?.number ?? null },
    localCodeReaderUnavailable: input.localCodeReaderUnavailable, laterRead: "difference", route: { kind: "target", target } });
}

async function readUnstartedLocalObligation(input: LocalStatusInput, owner: LocalStatusOwner,
  owedSources?: readonly string[]): Promise<LocalObligation["routedObligation"]> {
  const { settings } = await readConfigSettings(input.cwd);
  const sources = owedSources ?? owner.reservedSources ?? resolveConfiguredLanePolicy({ lane: "standard", settings }).sources;
  if (sources.length === 0) return reviewOff;
  // with the pull request open, a head ahead of it is read before its push wherever a local reader can run
  const firstHosted = owedSources === undefined && input.advance.candidate === null ? sourceAwaitingPullRequest({
    sources: runnableReviewSources(sources, input.localCodeReaderUnavailable), lane: "standard", scope: "whole-target", pullRequest: null,
  }) : undefined;
  const reader = selectLaterReviewSource({ sources: firstHosted === undefined ? sources : [firstHosted], hasPullRequest: true,
    localCodeReaderUnavailable: input.localCodeReaderUnavailable });
  if (reader.kind === "local") return localRead;
  if (reader.kind === "accepted-stop") {
    return { state: "blocked", detail: "No configured reviewer can run. Restore a reader or obtain an Owner-accepted stop with arc review stop." };
  }
  return awaitsPublication(input, reader);
}

/** a read only a pull-request reviewer can take, which publication makes possible */
function awaitsPublication(input: LocalStatusInput, reader: Extract<LaterReviewSource, { kind: "hosted" }>, lead = "") {
  const { candidate, target } = input.advance;
  const pullRequest = candidate === null ? "an open pull request" : `pull request #${candidate.number}`;
  return { state: "blocked" as const, laterRead: reader,
    detail: `${lead}${target.headRef} must be published to ${pullRequest} before requesting ${reader.sources.join(" or ")} with arc review hosted request.` };
}

/** read the branch's owner and observed base before exposing a local-only review obligation */
export async function readAheadReviewStatus(input: LocalStatusInput,
  errand?: Awaited<ReturnType<typeof readLocalStatusErrand>>): Promise<ReviewStatusObservation> {
  const { target, candidate, ancestorSha } = input.advance;
  if (target.repository.toLowerCase() !== input.repository.toLowerCase()) {
    throw new Error(`The target repository ${input.repository} differs from the observed repository ${target.repository}. Retry with the matching repository.`);
  }
  if (candidate !== null && candidate.baseRefName !== input.baseRef) {
    throw new Error(`The pull request targets ${candidate.baseRefName}. Restore the configured base ${input.baseRef}, then retry.`);
  }
  const owner = await readLocalStatusOwner(input, errand);
  const currentBaseOid = await readLocalReviewBaseTip(input);
  const exec: typeof input.exec = (command, args, options) => input.exec(command, args,
    { ...options, cwd: input.cwd, objectAccess: "local-only" });
  const mergeBase = await resolveSoleMergeBase({ exec, leftRevision: currentBaseOid, rightRevision: target.headSha });
  if (mergeBase.status !== "resolved") {
    throw new Error(`The local head and observed base need one merge base (${mergeBase.status}). Fetch and reconcile the base before retrying.`);
  }
  const { routedObligation, obligationLevel } = await localReviewObligation(input, owner, currentBaseOid);
  const localHead = (await exec("git", ["rev-parse", "--verify", `refs/heads/${target.headRef}^{commit}`])).stdout.trim();
  if (localHead !== target.headSha) throw new Error("The local branch moved during the read. Recompose status for its new head.");
  return {
    actualHeadSha: ancestorSha ?? target.headSha,
    localRead: { headSha: target.headSha, required: routedObligation.state !== "settled"
      && (!("laterRead" in routedObligation) || routedObligation.laterRead?.kind === "local") },
    requiredChecks: "unavailable",
    routedObligation,
    ...(obligationLevel === undefined ? {} : { obligationLevel }),
    currentBaseOid,
    baseContained: mergeBase.mergeBase === currentBaseOid,
    ...(owner.workUnitId === undefined ? {} : { workUnitId: owner.workUnitId }),
  };
}

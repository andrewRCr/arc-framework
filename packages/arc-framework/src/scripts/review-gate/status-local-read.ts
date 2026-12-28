/** compose local-only status for an observed checkout advance */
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
import { selectLaterReviewSource } from "./policy/review-source-eligibility.js";
import { projectStatusClosure, readStatusClosure } from "./status-singleton.js";
import type { Store } from "../../lib/store/contract.js";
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
  if (input.workItem !== undefined && (workItem === undefined || !sameOwner(input.workItem, workItem))) {
    throw new Error("The selected Errand belongs to another claim generation. Re-enter from the owning checkout, then retry.");
  }
  if (record.state === "awaiting-merge") {
    const { candidate, target } = input.advance;
    const retained = record.changeRequest;
    const configured = await resolveChangeRequestLifecycleConfiguration(input.exec, input.baseRef, input.remote);
    if (candidate === null || configured === null || retained.baseRef !== input.baseRef
      || retained.hostRef.toLowerCase() !== configured.hostRef.toLowerCase()
      || !await input.port.isAncestor(retained.headSha, target.headSha)) {
      throw new Error("The retained Errand request does not match this branch, base and head history. Restore the matching request and reconcile its head before retrying.");
    }
  }
  return { workItem };
}

async function readLocalStatusOwner(input: LocalStatusInput): Promise<LocalStatusOwner> {
  const { target } = input.advance;
  if (isErrandBranchType(target.headRef.split("/", 1)[0] ?? "")) {
    const exec: typeof input.exec = (command, args, options) => input.exec(command, args, { ...options, cwd: input.cwd });
    const identity = await (input.reads?.identity() ?? resolveIdentity({ exec }));
    const selection = identity === null ? { kind: "none" as const } : await selectErrandStatus(input, identity, exec, target);
    if (selection.kind === "blocked") throw new Error(selection.detail);
    if (selection.kind === "matched") return readErrandOwner({ ...input, exec }, selection);
  }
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

const localRead = { state: "review-required", detail: "The current checkout head can be reviewed locally before its push." } as const;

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
  if (owner.workItem === undefined) return localRead;
  const context = createReviewCompositionContext({ ...input, workItem: owner.workItem });
  if (context.family.mode !== "stored") return localRead;
  const repositoryId = await readRepositoryIdentity(context.publisher, context);
  if (repositoryId === null) throw new Error("The review repository identity is unavailable. Restore it, then retry status.");
  const coordinates = { ...input, store: context.store, repositoryId, owner: owner.workItem,
    headSha: input.advance.target.headSha, baseTipSha };
  const stopComparison = await readAcceptedStopComparison(coordinates);
  const accepted = await projectAcceptedStopStatus(coordinates, stopComparison);
  if (accepted?.state === "settled") {
    const closure = await readStatusClosure({ ...coordinates, stopComparison, ownerAccepted: true });
    return projectStatusClosure(closure.blockers[0], accepted, "ahead");
  }
  if (accepted !== undefined) return accepted;
  const standing = await readLatestReviewStartingPointEvidence({ ...coordinates, outcomes: context.family.ports.outcomes });
  if (standing.kind === "unavailable") throw new Error(`${standing.detail} Restore the reviewed commits and retry status.`);
  if (standing.startingPoint === null) return readUnstartedLocalObligation(coordinates, owner);
  bindStanding(boundObligationLevel(standing.outcome.requirement?.obligation));
  const comparison = await compareReviewToHead({ ...input, baseTipSha, currentHeadSha: input.advance.target.headSha,
    startingPoint: standing.startingPoint,
    treatmentContext: owner.workUnitId === undefined ? {} : workUnitPathTreatmentContext(owner.workUnitId),
  });
  if (comparison.kind === "could-not-run") throw new Error(`${comparison.detail} ${comparison.recovery.remedy}`);
  if (comparison.kind === "reconcile-first") throw new Error(`${comparison.detail} ${comparison.remedy}`);
  if (comparison.kind === "carries") {
    const closure = await readStatusClosure(coordinates);
    return projectStatusClosure(closure.blockers[0],
      { state: "settled", detail: "The standing review carries to the current checkout head." }, "ahead");
  }
  const { settings } = await readConfigSettings(input.cwd);
  if (owner.workUnitId === undefined && settings["branch.protection"] !== "full") return localRead;
  const { sources } = resolveConfiguredLanePolicy({ lane: "standard", settings });
  if (sources.length === 0) return readReviewOffStatus(coordinates);
  const { target, candidate } = input.advance;
  // the pull request identifies a possible reader, while the local head still needs publication
  return projectLaterReviewStatus({ sources, target: { ...target, pullRequest: candidate?.number ?? null },
    localCodeReaderUnavailable: input.localCodeReaderUnavailable, laterRead: "difference", route: { kind: "target", target } });
}

type LocalReviewCoordinates = LocalStatusInput & {
  store: Store; owner: OwnerIdentity; repositoryId: string; headSha: string; baseTipSha: string;
};

async function readUnstartedLocalObligation(input: LocalReviewCoordinates, owner: LocalStatusOwner): Promise<LocalObligation["routedObligation"]> {
  const { settings } = await readConfigSettings(input.cwd);
  const sources = owner.reservedSources ?? resolveConfiguredLanePolicy({ lane: "standard", settings }).sources;
  if (sources.length === 0) return readReviewOffStatus(input);
  const reader = selectLaterReviewSource({ sources, hasPullRequest: true,
    localCodeReaderUnavailable: input.localCodeReaderUnavailable });
  if (reader.kind === "local") return localRead;
  if (reader.kind === "accepted-stop") {
    return { state: "blocked", detail: "No configured reviewer can run. Restore a reader or obtain an Owner-accepted stop with arc review stop." };
  }
  const { candidate, target } = input.advance;
  const pullRequest = candidate === null ? "an open pull request" : `pull request #${candidate.number}`;
  return { state: "blocked", laterRead: reader,
    detail: `${target.headRef} must be published to ${pullRequest} before requesting ${reader.sources.join(" or ")} with arc review hosted request.` };
}

async function readReviewOffStatus(input: LocalReviewCoordinates): Promise<LocalObligation["routedObligation"]> {
  const settled = { state: "settled", detail: "Standard review is off." } as const;
  const closure = await readStatusClosure({ ...input, compareForSelection: true });
  return projectStatusClosure(closure.blockers[0], settled, "ahead");
}

/** read the branch's owner and observed base before exposing a local-only review obligation */
export async function readAheadReviewStatus(input: LocalStatusInput): Promise<ReviewStatusObservation> {
  const { target, candidate, ancestorSha } = input.advance;
  if (target.repository.toLowerCase() !== input.repository.toLowerCase()) {
    throw new Error(`The target repository ${input.repository} differs from the observed repository ${target.repository}. Retry with the matching repository.`);
  }
  if (candidate !== null && candidate.baseRefName !== input.baseRef) {
    throw new Error(`The pull request targets ${candidate.baseRefName}. Restore the configured base ${input.baseRef}, then retry.`);
  }
  const owner = await readLocalStatusOwner(input);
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
    actualHeadSha: ancestorSha,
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

/** Production composition for exact-target review status. */
import { readStoredDeliveryReviewMemberTermini } from "./runtime/native-member-terminus.js";
import { rethrowNativeRefusal } from "../../lib/store/native-refusal.js";


import type { ReviewStatusRoute } from "./status-route.js";
import { projectReviewStatusPublicationRefusal, readReviewStatusCandidateRefusal } from "./status-candidate-refusal.js";
import { readConfigSettings } from "../../lib/config/status-reader.js";
import { workUnitPathTreatmentContext } from "../../lib/base-drift/current-adapters.js";
import type { DeliveryHostPort } from "../../lib/delivery/host.js";
import {
  BaseMovementObservationSchema,
  classifyPathTreatment,
  type BaseMovementObservation,
  type EvidenceOverlapObservation,
} from "../../lib/evidence-applicability/index.js";
import { analyzeRevisionOverlap, type RevisionOverlapResult } from "../../lib/git/base-overlap.js";
import { getCurrentBranch, type GitExec, type RawGitExec } from "../../lib/git/exec.js";
import { observeGitMergeFeasibility } from "../../lib/git/merge-feasibility.js";
import { isGitProcessError } from "../../lib/git/process-error.js";
import { isGitObjectId } from "../../lib/git/object-id.js";
import { createRawGitExec, readGitBlobEntries } from "../../lib/io-context.js";
import { SlugSchema } from "../../lib/kernel/schema/slug.js";
import { RecordVersionSchema } from "../../lib/store/identity.js";
import { resolveReviewInvocation, type ReviewInvocationInput, type ReviewInvocationOptions } from "./runtime/invocation.js";
import { resolveNamedReviewWorkUnitInvocation } from "./runtime/review-work-unit.js";
import { createReviewCompositionContext } from "./runtime/composition-context.js";
import { readCandidateRecordVersioned } from "../../lib/store/kinds/review/candidate/access.js";
import {
  projectGitCandidateEffectiveTarget,
  readGitCandidateTargetBase,
} from "../../lib/work-unit/git-candidate-effective-target.js";
import {
  CandidateSubjectUncollectableError,
} from "../../lib/work-unit/git-candidate-subject.js";
import {
  readStoredSubmissionBoundaryVersioned,
} from "../../lib/store/kinds/review/integration-boundary/access.js";
import { validateDeliveryPublicReviewContinuation } from
  "../../lib/delivery/public-review-continuation.js";
import { validateDeliveryActiveOperation } from "../../lib/delivery/operation.js";
import {
  projectGitDeliveryTerminalCoordinateAdvance,
  projectGitDeliveryTerminalRecordAdvance,
} from
  "../../lib/delivery/public-review-continuation-git.js";
import { sameDeliveryReviewMemberIdentity } from "../../lib/delivery/review-vehicle.js";
import {
  resolveAcceptableDeliveryBaseRefs,
  type DeliveryDischargeTargetLookup,
  type DeliveryMemberLookup,
  type DeliveryTerminalRecordLookup,
} from "./core/delivery-member-lookup.js";
import { resolveReviewSubject } from "./core/review-subject.js";
import { readDeliveryReviewTargets } from "./hosts/local/repository-target.js";
import { readErrandRoutedObligation } from "./status-errand.js";
import { optionalReviewStatusJudgment, type ReviewStatusPolicyJudgment } from "./status-judgment.js";
import { deliveryHeadRef, selectDeliveryReviewStatusTarget } from "./status-delivery-target.js";
import { composeNativeDeliveryStatusGrants } from "./runtime/native-delivery-status-grants.js";
import { composeNativePublishedStatusGrants } from "./runtime/native-published-status-grants.js";
import { readDeliveryStatusPassFailure, resolveDeliveryStatusAdmission } from "./status-delivery-admission.js";
import {
  createHostedReservationDischargeReader,
  resolveHostedReservationTargets,
} from "./policy/hosted-reservation-discharge.js";
import {
  resolveChangeRequest,
  resolveLocalChangeRequest,
  type ChangeRequestCandidate,
  type ChangeRequestResolveInput,
  type ChangeRequestTargetRef,
  type LocalChangeRequestResolutionPort,
} from "./change-request.js";
import { readAheadReviewStatus, readLocalStatusErrand } from "./status-local-read.js";
import { createGhChangeRequestResolutionPort } from "./hosts/github/change-request.js";
import { GhDeliveryHostPort } from "../delivery/hosts/github.js";
import { aggregateChecks } from "./checks-await.js";
import { createGhRequiredChecksPort } from "./hosts/github/checks-await.js";
import { observePublishedHead } from "./hosts/github/published-check-observation.js";
import { readHostReview } from "./host-review.js";
import { createGhHostReviewPort } from "./hosts/github/host-review.js";
import { RepositoryDeliveryMemberLookup } from "./hosts/local/delivery-member-lookup.js";
import { resolveRepositoryIdentity } from "./hosts/local/git-common-state.js";
import { createRepositoryReviewResultReader } from
  "./hosts/local/review-result-reader-composition.js";
import { hostedGhRunner } from "./hosted/gh-process.js";
import type { HostedReviewCoverage } from "./hosted/request.js";
import { resolveConfiguredLanePolicy } from "./policy/lane-policy-config.js";
import {
  projectHostedReservationPolicyProgress,
} from "./policy/hosted-reservation-admission.js";
import { selectReviewCoverageChoice } from "./policy/review-coverage-selection.js";
import { composePublishedSingletonReview, readHeadBoundSingletonStatus, readOlderSingletonStatus, readSingletonAcceptedStopStatus } from "./status-singleton.js";
import { readSingletonPublicationOwner, requireCurrentReviewPublication } from "./runtime/singleton-publication.js";
import { readSingletonStatusPassFailure } from "./status-pass-failure.js";
import { readUnreservedObligation, type UnreservedReviewObligation } from "./status-unreserved-obligation.js";
import { boundObligationLevel, captureObligationLevel, type BoundObligationLevel, type ObligationLevelBind }
  from "./status-obligation-level.js";
import {
  bindDeliveryReviewTerminusOffer,
  composeDeliveryReviewObligation,
  isDeliveryReviewMemberDischargedByOwnerTerminus,
  blockedStatusRead, resolveReviewStatus, observeLocalReviewStatus,
  type DeliveryReviewOwnerTerminusAdvance,
  type ReviewStatusObservation,
  type ReviewStatusPort,
  type ReviewStatusResult,
  type ReviewStatusTargetInput,
  type RoutedReviewObligation,
} from "./status.js";

/**
 * Carry one overlap analysis across into the observation the review status records.
 *
 * The crossing is stated arm by arm: an arm added to the analysis is a decision here rather than a value
 * landing on whichever branch it resembles, which matters because the arms that establish nothing carry no
 * paths and an empty path list is the strongest accept downstream.
 *
 * @param overlap - The analysis as the Git boundary returned it.
 * @returns The observation arm that analysis establishes.
 */
function normalizeBaseOverlapObservation(overlap: RevisionOverlapResult): EvidenceOverlapObservation {
  switch (overlap.status) {
    case "available":
      return overlap.overlap;
    case "ambiguous":
    case "unrelated":
      return { status: overlap.status };
    case "unavailable":
      return {
        status: "unavailable",
        reason: overlap.reason === "merge-base-failed"
          ? "merge-base-failed"
          : overlap.reason === "left-diff-failed"
            ? "branch-diff-failed"
            : overlap.reason === "right-diff-failed"
              ? "base-diff-failed"
              : "classification-failed",
      };
  }
}

/**
 * Observe where the current base stands against the exact reviewed head.
 *
 * Whether the two merge cleanly is read only when they overlap on reviewable paths, the one shape where that
 * decides whether review carries; every other shape is decided by the overlap alone.
 *
 * @param input - Repository, Git boundaries, exact reviewed head, change request, and resolved review subject.
 * @returns The current base, whether the head contains it, and the movement between them.
 */
export async function readBasePosition(input: {
  cwd: string;
  exec: GitExec;
  rawExec: RawGitExec;
  headSha: string;
  repository: string;
  changeRequest: number;
  subject: Awaited<ReturnType<typeof resolveReviewSubject>>;
  remote?: string;
}): Promise<Pick<
  ReviewStatusObservation,
  "currentBaseOid" | "baseContained" | "baseMovement" | "baseMovementDetail"
>> {
  const { settings } = await readConfigSettings(input.cwd);
  const base = settings["branch.base"];
  const remote = input.remote ?? "origin";
  await input.exec("git", ["fetch", remote, base], { cwd: input.cwd });
  const currentBaseOid = (await input.exec(
    "git",
    ["rev-parse", "--verify", `refs/remotes/${remote}/${base}`],
    { cwd: input.cwd, objectAccess: "local-only" },
  )).stdout.trim();
  if (!isGitObjectId(currentBaseOid)) throw new Error("invalid base object ID");
  const unavailableMovement = (
    reason: Extract<EvidenceOverlapObservation, { status: "unavailable" }>["reason"],
    detail: string,
  ) => ({
    currentBaseOid,
    baseContained: false,
    baseMovement: BaseMovementObservationSchema.parse({
      coordinates: {
        repository: input.repository,
        changeRequest: input.changeRequest,
        base: currentBaseOid,
        head: input.headSha,
      },
      overlap: { status: "unavailable", reason },
    }),
    baseMovementDetail: detail,
  });
  try {
    await ensureCandidateHeadAvailable(input);
  } catch {
    return unavailableMovement(
      "branch-diff-failed",
      `The exact reviewed head ${input.headSha} could not be resolved locally or fetched.`,
    );
  }
  let baseContained: boolean;
  try {
    await input.exec("git", ["merge-base", "--is-ancestor", currentBaseOid, input.headSha], {
      cwd: input.cwd,
      objectAccess: "local-only",
    });
    baseContained = true;
  } catch (error) {
    if (isGitProcessError(error) && error.kind === "nonzero-exit" && error.exitCode === 1) {
      baseContained = false;
    } else {
      return unavailableMovement(
        "merge-base-failed",
        "Containment between the observed base and exact reviewed head could not be established.",
      );
    }
  }
  const treatmentContext = input.subject.status === "resolved"
    ? workUnitPathTreatmentContext(input.subject.workUnitId)
    : {};
  const overlap = await analyzeRevisionOverlap({
    exec: input.exec,
    leftRevision: input.headSha,
    rightRevision: currentBaseOid,
    treatmentContext,
  });
  const overlapping = overlap.status === "available" && overlap.overlap.substantivePaths.length > 0;
  return {
    currentBaseOid,
    baseContained,
    baseMovement: BaseMovementObservationSchema.parse({
      coordinates: {
        repository: input.repository,
        changeRequest: input.changeRequest,
        base: currentBaseOid,
        head: input.headSha,
      },
      overlap: normalizeBaseOverlapObservation(overlap),
      ...(overlapping
        ? {
            merge: await observeGitMergeFeasibility({
              exec: input.rawExec,
              base: currentBaseOid,
              head: input.headSha,
              classify: (path) => classifyPathTreatment(path, treatmentContext),
            }),
          }
        : {}),
    }),
    ...(overlap.status === "available" ? {} : { baseMovementDetail: overlap.detail }),
  };
}

/**
 * Materialize an exact Candidate head only when the local object database does not already contain it.
 *
 * @param input - Repository, Git boundary, and exact Candidate head required by local projection.
 * @returns After the exact commit is available locally.
 */
export async function ensureCandidateHeadAvailable(input: {
  cwd: string;
  exec: GitExec;
  headSha: string;
  remote?: string;
}): Promise<void> {
  const resolveExactHead = async (): Promise<string> => (
    await input.exec("git", ["rev-parse", "--verify", `${input.headSha}^{commit}`], {
      cwd: input.cwd,
      objectAccess: "local-only",
    })
  ).stdout.trim();

  try {
    const resolved = await resolveExactHead();
    if (resolved !== input.headSha) throw new Error("the local Candidate head resolved to a different commit");
    return;
  } catch (error) {
    if (!isGitProcessError(error) || error.kind !== "nonzero-exit") throw error;
  }

  await input.exec("git", ["fetch", input.remote ?? "origin", input.headSha], { cwd: input.cwd });
  const fetched = await resolveExactHead();
  if (fetched !== input.headSha) throw new Error("the fetched Candidate head resolved to a different commit");
}

/**
 * Project the effective target, reporting a subject the branch and its base leave uncollectable as this
 * reader's own blocked statement.
 *
 * The projection raises that condition rather than returning it, so without this the one repository fact
 * the operator could act on would leave the reader as an unexplained failure.
 */
async function projectEffectiveTargetOrUncollectable(
  input: Parameters<typeof projectGitCandidateEffectiveTarget>[0],
): Promise<
  | { readonly ok: true; readonly effective: Awaited<ReturnType<typeof projectGitCandidateEffectiveTarget>> }
  | { readonly ok: false; readonly detail: string }
> {
  try {
    return { ok: true, effective: await projectGitCandidateEffectiveTarget(input) };
  } catch (error) {
    if (!(error instanceof CandidateSubjectUncollectableError)) throw error;
    return { ok: false, detail: error.message };
  }
}

/**
 * Reduce the routed review obligation for one exact target from the repository's own evidence.
 *
 * @param cwd - The repository root holding the boundary, Candidate record, and lane progress.
 * @param exec - The Git boundary the Candidate span and durable state are read through.
 * @param target - The exact change-request target the obligation is reported for.
 * @returns The obligation state and the evidence sentence naming what decided it.
 */
export async function readRoutedObligation(
  cwd: string,
  exec: GitExec,
  target: ChangeRequestTargetRef,
  pullRequest: number,
  memberLookup: DeliveryMemberLookup & DeliveryDischargeTargetLookup & DeliveryTerminalRecordLookup
    = new RepositoryDeliveryMemberLookup({ cwd, exec }),
  currentBaseRevision?: string,
  judgment?: ReviewStatusPolicyJudgment,
  host: Pick<DeliveryHostPort, "readRequest"> = new GhDeliveryHostPort(hostedGhRunner),
  options: ReviewInvocationOptions & {
    readonly statusRoute?: ReviewStatusRoute;
    readonly baseMovement?: BaseMovementObservation | null;
    readonly remote?: string;
    readonly changeRequestCandidate?: Pick<ChangeRequestCandidate, "baseRefName" | "url">
      & Partial<Pick<ChangeRequestCandidate, "headRefOid">>;
    readonly preparedNativeLanding?: {
      readonly planId: string;
      readonly operationId: string;
    };
    readonly captureTerminalAdvance?: (
      advance: { readonly stateHead: string; readonly currentHead: string },
    ) => void;
    /** receives the level the review terms this route read set, where they owe review */
    readonly bindObligationLevel?: ObligationLevelBind;
    readonly rawExec?: RawGitExec;
  } = {},
): Promise<RoutedReviewObligation | UnreservedReviewObligation> {
  let invocation = resolveReviewInvocation({ ...options, cwd, exec });
  const rawExec = options.rawExec ?? createRawGitExec(cwd);
  const errand = await readErrandRoutedObligation({
    ...invocation,
    cwd,
    exec,
    rawExec,
    target,
    pullRequest,
    ...(judgment?.sourceId === undefined ? {} : { sourceId: judgment.sourceId }),
    ...(judgment?.localCodeReaderUnavailable === true ? { localCodeReaderUnavailable: true as const } : {}),
    ...(judgment?.ceilingOverride === undefined ? {}
      : { ceilingOverride: judgment.ceilingOverride }),
    ...(judgment?.additionalPassAuthorization === undefined ? {}
      : { additionalPassAuthorization: judgment.additionalPassAuthorization }),
    ...(currentBaseRevision === undefined ? {} : { currentBaseOid: currentBaseRevision }),
    ...(options.baseMovement === undefined ? {} : { baseMovement: options.baseMovement }),
    ...(options.remote === undefined ? {} : { remote: options.remote }),
    ...(options.changeRequestCandidate === undefined
      ? {}
      : { changeRequestCandidate: options.changeRequestCandidate }),
    ...(options.bindObligationLevel === undefined ? {} : { bindObligationLevel: options.bindObligationLevel }),
  });
  if (errand !== null) return errand;
  const subject = await resolveReviewSubject({
    ...invocation, cwd,
    headRef: target.headRef,
    headSha: target.headSha,
    memberLookup,
  });
  if (subject.status === "unavailable") {
    return { state: "blocked", detail: "The delivery member's owning design unit is unavailable." };
  }
  if (subject.status === "unbound") {
    return { state: "blocked", detail: "The target branch does not identify a design unit." };
  }
  const workUnit = subject.workUnitId;
  const selected = await resolveNamedReviewWorkUnitInvocation({ ...invocation, cwd, exec,
    workItem: invocation.workItem ?? subject.workItem }, workUnit);
  invocation = selected;
  const reviewRecordStore = invocation.store;
  try {
    const boundary = (await readStoredSubmissionBoundaryVersioned(cwd, workUnit, { store: reviewRecordStore, owner: invocation.workItem })).boundary;
    if (boundary === null) throw new Error("The publication boundary is unavailable.");
    options.bindObligationLevel?.(boundObligationLevel(boundary.reservation?.obligation.obligation));
    const settings = (await readConfigSettings(cwd)).settings;
    const baseBranch = settings["branch.base"];
    const runtime = { ...invocation, cwd, exec };
    const singletonOwner = subject.member === null ? await readSingletonPublicationOwner(runtime, workUnit, baseBranch) : null;
    if (singletonOwner !== null) {
      if (boundary.schemaVersion === 3) return await readHeadBoundSingletonStatus({ ...runtime, boundary,
        target: { repository: target.repository, pullRequest, headSha: target.headSha }, judgment, baseTipSha: currentBaseRevision,
        statusRoute: options.statusRoute ?? { kind: "target", target } });
      return await readOlderSingletonStatus({ ...runtime, owner: singletonOwner, headSha: target.headSha,
        baseRef: baseBranch, baseTipSha: currentBaseRevision });
    }
    if (boundary.schemaVersion === 3) return { state: "blocked", detail: "The delivery publication boundary is unavailable." };
    const versionedRecord = await readCandidateRecordVersioned(cwd, workUnit, { store: reviewRecordStore, owner: invocation.workItem });
    if (versionedRecord.record === null || versionedRecord.version === null) {
      return { state: "blocked", detail: "The managed Candidate record behind the reservation is unavailable." };
    }
    const record = versionedRecord.record;
    const candidateRefusalInput = { ...invocation, cwd, name: workUnit, baseBranch, exec, rawExec,
      record, recordVersion: versionedRecord.version };
    const candidateHead = subject.member?.candidateHead ?? target.headSha;
    const correctiveContinuation = "deliveryContinuation" in boundary
      ? boundary.deliveryContinuation
      : undefined;
    let effective: Awaited<ReturnType<typeof projectGitCandidateEffectiveTarget>>;
    let singletonDiffBase: string | undefined;
    let terminalAdvance: { readonly stateHead: string; readonly currentHead: string } | undefined;
    let preparedTerminal: { readonly deliverableId: string; readonly stateHead: string } | undefined;
    if (correctiveContinuation !== undefined) {
      const delivery = await memberLookup.resolveTerminalRecords(workUnit);
      if (delivery.status !== "resolved") {
        return { state: "blocked", detail: "The public delivery continuation is unavailable." };
      }
      const preparedScope = options.preparedNativeLanding;
      let continuationState = delivery.state;
      let continuationStateRevision = delivery.stateRevision;
      let preparedTerminalHead: string | undefined;
      if (preparedScope !== undefined) {
        const active = validateDeliveryActiveOperation({
          revision: delivery.stateRevision,
          value: delivery.state,
        });
        if (delivery.plan.planId !== preparedScope.planId
          || active.status !== "valid"
          || active.operation.operationId !== preparedScope.operationId
          || active.operation.kind !== "land"
          || active.operation.mode !== "native"
          || active.operation.native?.phase !== "prepared"
          || active.operation.effectIdentity !== null) {
          return { state: "blocked", detail: "The prepared native landing review scope is not current." };
        }
        continuationState = { ...active.state, activeOperation: null };
        continuationStateRevision = active.operation.stateRevision;
        const terminal = continuationState.members.at(-1);
        preparedTerminalHead = terminal?.coordinates?.head;
        if (terminal === undefined || preparedTerminalHead === undefined
          || active.operation.affectedDeliverableIds.includes(terminal.deliverableId)) {
          return { state: "blocked", detail: "The prepared native landing has no terminal Candidate coordinate." };
        }
        preparedTerminal = { deliverableId: terminal.deliverableId, stateHead: preparedTerminalHead };
      }
      // A target recording more than one base blocks the obligation in this reader's own words, beside the
      // conditions above. A base that cannot be read at all still raises past this point.
      let historicalTarget: { readonly revision: string; readonly currentBase: string } | undefined;
      if (preparedTerminalHead !== undefined) {
        const historicalBase = await readGitCandidateTargetBase({
          cwd,
          revision: preparedTerminalHead,
          baseBranch,
          ...(currentBaseRevision === undefined ? {} : { baseRevision: currentBaseRevision }),
          exec,
        });
        if (historicalBase.status !== "resolved") {
          return { state: "blocked", detail: historicalBase.detail };
        }
        historicalTarget = { revision: preparedTerminalHead, currentBase: historicalBase.base };
      }
      const projectedHistorical = await projectEffectiveTargetOrUncollectable({
        cwd,
        name: workUnit,
        baseBranch,
        ...(historicalTarget === undefined && currentBaseRevision !== undefined
          ? { baseRevision: currentBaseRevision }
          : {}),
        record,
        exec,
        rawExec,
        ...(historicalTarget === undefined ? {} : { target: historicalTarget }),
      });
      if (!projectedHistorical.ok) return { state: "blocked", detail: projectedHistorical.detail };
      effective = projectedHistorical.effective;
      if (effective.state !== "current") {
        return await readReviewStatusCandidateRefusal(candidateRefusalInput, effective, target.headSha);
      }
      const terminalCoordinates = continuationState.members.at(-1)?.coordinates ?? undefined;
      const terminalCoordinateAdvance = await projectGitDeliveryTerminalCoordinateAdvance({
        stateOffBranch: reviewRecordStore.capabilities.stateOffBranch,
        cwd,
        exec,
        candidate: effective,
        workUnitId: workUnit,
        baseBranch,
        ...(terminalCoordinates === undefined ? {} : { terminalCoordinates }),
      });
      if (validateDeliveryPublicReviewContinuation({
          continuation: correctiveContinuation,
          plan: delivery.plan,
          state: continuationState,
          stateRevision: continuationStateRevision,
          ...(terminalCoordinateAdvance === undefined ? {} : { terminalCoordinateAdvance }),
        }).status !== "current") {
        return { state: "blocked", detail: "The public delivery continuation is not current." };
      }
      if (terminalCoordinates !== undefined
        && terminalCoordinateAdvance !== undefined
        && terminalCoordinates.head !== effective.recognizedTarget.revision) {
        terminalAdvance = {
          stateHead: terminalCoordinates.head,
          currentHead: effective.recognizedTarget.revision,
        };
        options.captureTerminalAdvance?.(terminalAdvance);
      }
    } else {
      await ensureCandidateHeadAvailable({
        cwd,
        exec,
        headSha: candidateHead,
        ...(options.remote === undefined ? {} : { remote: options.remote }),
      });
      const targetBase = await readGitCandidateTargetBase({
        cwd,
        revision: candidateHead,
        baseBranch,
        baseRevision: currentBaseRevision,
        exec,
      });
      if (targetBase.status !== "resolved") {
        return { state: "blocked", detail: targetBase.detail };
      }
      singletonDiffBase = targetBase.base;
      const projectedCurrent = await projectEffectiveTargetOrUncollectable({
        cwd,
        name: workUnit,
        baseBranch,
        record,
        exec,
        rawExec,
        target: { revision: candidateHead, currentBase: targetBase.base, observedMergeBase: true },
        readEntries: invocation.reads === undefined ? undefined
          : (root, ref, paths) => readGitBlobEntries(root, ref, paths, { objectAccess: "local-only" }, rawExec),
      });
      if (!projectedCurrent.ok) return { state: "blocked", detail: projectedCurrent.detail };
      effective = projectedCurrent.effective;
    }
    if (effective.state !== "current") {
      return await readReviewStatusCandidateRefusal(candidateRefusalInput, effective, target.headSha);
    }
    if (correctiveContinuation === undefined && effective.recognizedTarget.revision !== candidateHead) {
      return { state: "blocked", detail: "The owning design-unit Candidate recognized a different review head." };
    }
    const candidateSubjectDigest = effective.recognizedTarget.subject.subjectDigest;
    const publicationRefusal = projectReviewStatusPublicationRefusal(boundary, effective, invocation);
    if (publicationRefusal !== null) return publicationRefusal;
    // A carried reservation is not itself an unsettled obligation — nothing clears it, so reading it
    // that way reports every hosted-first work unit as forever mid-review. What settles it is the
    // reserved source's own verdict on the lane.
    const { reservation } = boundary;
    const accepted = subject.member === null && reservation?.target.kind !== "delivery"
      && judgment?.additionalPassAuthorization === undefined
      ? await readSingletonAcceptedStopStatus({ ...invocation, cwd, exec, headSha: target.headSha, baseTipSha: currentBaseRevision })
      : undefined;
    if (accepted !== undefined) return accepted;
    if (reservation === null) {
      const grants = await composeNativePublishedStatusGrants({ ...invocation, cwd, exec, record, candidateSubjectDigest,
        baseRevision: singletonDiffBase, member: subject.member,
        target: { repository: target.repository, pullRequest, headSha: target.headSha }, judgment });
      return grants?.additionalPassAuthorization?.basis === undefined ? readUnreservedObligation(boundary)
        : { state: "review-required", detail: "The Owner's complete pass is still owed. Resolve the review lane to continue." };
    }
    const dischargeReader = (observedDeliveryTargets?: Awaited<ReturnType<typeof readDeliveryReviewTargets>>) =>
      createHostedReservationDischargeReader({ ...invocation, cwd, exec, rawExec, remote: options.remote,
        observedBaseTipSha: currentBaseRevision, delivery: memberLookup, host, observedDeliveryTargets });
    if (reservation.target.kind === "delivery") {
      const resolution = await resolveHostedReservationTargets({
        workUnitId: workUnit,
        reservation,
        singleton: {
          repository: target.repository,
          pullRequest,
          headSha: target.headSha,
          baseRevision: record.attestation.baseRevision,
        },
        delivery: memberLookup,
        host,
        ...(terminalAdvance === undefined ? {} : { terminalAdvance }),
        ...(preparedTerminal === undefined ? {} : { preparedTerminal }),
      });
      if (resolution.status !== "resolved" || resolution.kind !== "delivery") {
        return { state: "blocked", detail: "The retained delivery-member review targets are unavailable." };
      }
      const deliveryTargets = resolution.targets.flatMap((memberTarget) => (
        memberTarget.vehicle === undefined
          || memberTarget.position === undefined
          || memberTarget.memberCount === undefined
          || memberTarget.chunkKey === undefined
          || memberTarget.title === undefined
          ? []
          : [{
              ...memberTarget,
              vehicle: memberTarget.vehicle,
              position: memberTarget.position,
              memberCount: memberTarget.memberCount,
              chunkKey: memberTarget.chunkKey,
              title: memberTarget.title,
            }]
      ));
      if (deliveryTargets.length !== resolution.targets.length) {
        return { state: "blocked", detail: "The retained delivery-member review selectors are unavailable." };
      }
      const terminalTarget = deliveryTargets.at(-1);
      const ownerTerminusAdvances: DeliveryReviewOwnerTerminusAdvance[] = terminalTarget === undefined
        || terminalTarget.position !== terminalTarget.memberCount
        ? []
        : (await Promise.all(boundary.deliveryReviewTermini.map(async (record) => {
            if (!sameDeliveryReviewMemberIdentity(record.vehicle, terminalTarget.vehicle)
              || record.vehicle.head === terminalTarget.vehicle.head) return [];
            const proof = await projectGitDeliveryTerminalRecordAdvance({
              stateOffBranch: reviewRecordStore.capabilities.stateOffBranch,
              cwd,
              exec,
              workUnitId: workUnit,
              baseBranch,
              priorHead: record.vehicle.head,
              currentHead: terminalTarget.vehicle.head,
            });
            return proof === undefined
              ? []
              : [{
                  priorVehicle: record.vehicle,
                  currentVehicle: terminalTarget.vehicle,
                  proof,
                }];
          }))).flat();
      const { publisher, family } = createReviewCompositionContext({ ...invocation, cwd, exec });
      const repositoryId = await resolveRepositoryIdentity(publisher, undefined, invocation);
      const observedDeliveryTargets = await readDeliveryReviewTargets({ cwd, exec, repositoryId, baseRef: baseBranch,
        members: deliveryTargets.map(member => ({ headSha: member.headSha, diffBaseSha: member.baseRevision })) });
      const readDischarge = dischargeReader(observedDeliveryTargets);
      const discharges = await Promise.all(deliveryTargets.map((memberTarget) => readDischarge({
        reservation,
        baseRevision: memberTarget.baseRevision,
        approvedHead: memberTarget.headSha,
        changeRequest: {
          repository: memberTarget.repository,
          pullRequest: memberTarget.pullRequest,
        },
        vehicle: memberTarget.vehicle,
        candidate: record,
      })));
      const store = family.ports.inFlight;
      const dispositionStore = family.ports.dispositions;
      const resultReader = createRepositoryReviewResultReader(publisher, invocation);
      const snapshot = await store.readOperationSnapshot();
      const policy = resolveConfiguredLanePolicy({
        lane: "standard",
        settings,
      });
      const progress = deliveryTargets.map((memberTarget) => projectHostedReservationPolicyProgress({
        snapshot,
        repositoryId,
        target: {
          repository: memberTarget.repository,
          pullRequest: memberTarget.pullRequest,
          headSha: memberTarget.headSha,
        },
        vehicle: memberTarget.vehicle,
      }));
      const unavailableProgress = progress.find((memberProgress) => memberProgress.status === "unavailable");
      if (unavailableProgress?.status === "unavailable") {
        return { state: "blocked", detail: unavailableProgress.detail };
      }
      let composedDischarges: Parameters<typeof composeDeliveryReviewObligation>[0]["discharges"] = discharges.map(
        (discharge, index) => {
          const memberProgress = progress[index];
          if (memberProgress === undefined || memberProgress.status !== "complete") {
            throw new Error("delivery-member review progress is unavailable");
          }
          return {
            ...discharge,
            completedPasses: memberProgress.completedPasses,
            completePasses: memberProgress.completePasses,
            passCeiling: policy.maxPasses,
            attemptHistory: memberProgress.attemptHistory,
          };
        },
      );
      const ownerTermini = await readStoredDeliveryReviewMemberTermini(boundary, store);
      const findOutstandingIndex = () => composedDischarges.findIndex((discharge, index) => {
        const memberTarget = deliveryTargets[index];
        return !discharge.discharged && (memberTarget === undefined
          || !isDeliveryReviewMemberDischargedByOwnerTerminus({
            target: memberTarget,
            discharge,
            ownerTermini,
            ownerTerminusAdvances,
          }));
      });
      const nativeGrants = await composeNativeDeliveryStatusGrants({ ...invocation, cwd, exec,
        operationStore: store, repositoryId, targets: deliveryTargets, discharges, composedDischarges,
        firstOutstandingIndex: findOutstandingIndex(), queriedTarget: { repository: target.repository, pullRequest, headSha: target.headSha },
        reservation, record, judgment, readDischarge });
      judgment = nativeGrants.judgment;
      composedDischarges = nativeGrants.composedDischarges;
      const firstOutstandingIndex = findOutstandingIndex();
      const firstTarget = deliveryTargets[firstOutstandingIndex];
      const currentReviewTarget = observedDeliveryTargets[firstOutstandingIndex];
      const statusRoute = options.statusRoute ?? { kind: "target", target } as const;
      const passFailure = await readDeliveryStatusPassFailure({ cwd, exec, store, repositoryId, route: statusRoute, target: firstTarget });
      const rawFirstOutstanding = discharges[firstOutstandingIndex];
      let firstOutstanding: Parameters<typeof composeDeliveryReviewObligation>[0]["discharges"][number] | undefined =
        composedDischarges[firstOutstandingIndex];
      const coverageSelection = firstOutstanding?.coverageSelectionAction === undefined
        ? null
        : selectReviewCoverageChoice(firstOutstanding.coverageSelectionAction, {
            sourceId: judgment?.sourceId,
            coverage: judgment?.coverage,
          });
      const selectedCoverage = coverageSelection?.state === "selected" ? coverageSelection.choice : null;
      if (firstOutstanding !== undefined && selectedCoverage !== null) {
        firstOutstanding = {
          ...firstOutstanding,
          coverageSelectionAction: undefined,
          nextSource: selectedCoverage.sourceId,
          requestCoverage: selectedCoverage.coverage,
        };
        const selectedDischarge = firstOutstanding;
        composedDischarges = composedDischarges.map((discharge, index) => (
          index === firstOutstandingIndex ? selectedDischarge : discharge
        ));
      }
      const forcedSourceWithOffer = judgment?.sourceId !== undefined && judgment.sourceId !== "delegated-agent"
        && firstOutstanding?.coverageSelectionAction !== undefined;
      if (passFailure === null && firstOutstanding !== undefined && firstTarget !== undefined && coverageSelection?.state !== "refused"
        && (firstOutstanding.coverageSelectionAction === undefined || forcedSourceWithOffer)
        && (firstOutstanding.nextSource !== null || forcedSourceWithOffer)) {
        if (currentReviewTarget === undefined) throw new Error("The selected delivery-member target was not observed.");
        const admission = await resolveDeliveryStatusAdmission({ ...invocation, rawExec, settings,
          repositoryId, reservation, record, snapshot, maxPasses: policy.maxPasses, firstTarget, firstOutstanding,
          rawFirstOutstanding, selectedCoverage, judgment, resultReader, dispositionStore, store, readDischarge, currentReviewTarget });
        if (admission.status === "blocked") return admission.obligation;
        composedDischarges = composedDischarges.map((discharge, index) =>
          index === firstOutstandingIndex ? admission.discharge : discharge);
      }
      return composeDeliveryReviewObligation({
        statusRoute, passFailure,
        targets: deliveryTargets,
        discharges: composedDischarges,
        ...(judgment?.coverage === undefined ? {} : { requestCoverage: judgment.coverage }),
        ...(judgment?.sourceId === undefined
          ? {}
          : { requestInvocation: { mode: "force" as const, sourceId: judgment.sourceId } }),
        applicabilityContext: {
          workUnitId: workUnit,
          expectedRecordVersion: RecordVersionSchema.parse(versionedRecord.version),
          candidateId: record.attestation.candidateId,
        },
        ownerTermini,
        ownerTerminusAdvances,
      });
    }
    if (singletonDiffBase === undefined) {
      return { state: "blocked", detail: "The singleton Candidate diff base is unavailable." };
    }
    const singleton = {
      ...invocation,
      statusRoute: options.statusRoute ?? { kind: "target" as const, target },
      cwd, exec, settings, reservation, record, workUnit, candidateSubjectDigest,
      recordVersion: RecordVersionSchema.parse(versionedRecord.version),
      baseRevision: singletonDiffBase,
      target: { repository: target.repository, pullRequest, headSha: target.headSha },
      ...(judgment === undefined ? {} : { judgment }),
      readDischarge: dischargeReader(),
    };
    return await readSingletonStatusPassFailure({ ...singleton, baseTipSha: currentBaseRevision })
      ?? await composePublishedSingletonReview(singleton);
  } catch (error) {
    rethrowNativeRefusal(error);
    return blockedStatusRead(error, { ...judgment, target });
  }
}

async function readStatusHostChecks(cwd: string, target: ChangeRequestTargetRef, pullRequest: number,
  subject: Awaited<ReturnType<typeof resolveReviewSubject>>, knownMember: boolean): Promise<
    Pick<ReviewStatusObservation, "actualHeadSha" | "requiredChecks" | "requiredChecksDetail" | "hostReview">
  > {
  if (knownMember || (subject.status === "resolved" && subject.member !== null)) {
    const port = createGhRequiredChecksPort(hostedGhRunner);
    const signal = new AbortController().signal;
    const actualHeadSha = await port.readHead(target.repository, pullRequest, signal);
    const requiredChecks = aggregateChecks(await port.readRequiredChecks(target.repository, pullRequest, signal));
    const hostReview = await readHostReview(createGhHostReviewPort(hostedGhRunner), target.repository, pullRequest, signal);
    return { actualHeadSha, requiredChecks, hostReview };
  }
  const { checks, hostReview } = await observePublishedHead({
    target: { repository: target.repository, pullRequest, headSha: target.headSha },
    runner: hostedGhRunner, readSettings: async () => (await readConfigSettings(cwd)).settings,
    delivery: false,
  });
  return {
    hostReview,
    actualHeadSha: checks.state === "stale-target" ? checks.actualHeadSha : target.headSha,
    requiredChecks: checks.state === "stale-target" || checks.state === "target-mismatch" ? "unavailable" : checks.state,
    ...("detail" in checks && checks.detail !== undefined ? { requiredChecksDetail: checks.detail } : {}),
  };
}

async function readStatusRequest(input: ChangeRequestResolveInput, port: LocalChangeRequestResolutionPort, exact: boolean):
Promise<Awaited<ReturnType<typeof resolveLocalChangeRequest>>> {
  if (!exact) return resolveLocalChangeRequest(input, port);
  const refs = await port.readHeadRef(input.headRef);
  const resolution = await resolveChangeRequest(input, { ...port, readHeadRef: () => Promise.resolve(refs) });
  return { refs, resolution };
}

function sameStatusTarget(left: ChangeRequestTargetRef, right: ChangeRequestTargetRef): boolean {
  return left.repository.toLowerCase() === right.repository.toLowerCase()
    && left.headRef === right.headRef && left.headSha === right.headSha;
}

/** an observation whose route is blocked, with no base or checks read for it */
function blockedObservation(actualHeadSha: string, cause: unknown, call: Parameters<typeof blockedStatusRead>[1]): ReviewStatusObservation {
  return { actualHeadSha, requiredChecks: "unavailable", routedObligation: blockedStatusRead(cause, call),
    currentBaseOid: null, baseContained: false, baseMovement: null };
}

/** Bind GitHub, publication-boundary, and Git base reads to the status reducer. */
export function createReviewStatusPort(
  options: ReviewInvocationInput & {
    rawExec?: RawGitExec;
    remote?: string;
    sourceId?: string;
    preparedNativeLanding?: {
      readonly planId: string;
      readonly operationId: string;
    };
  },
  precomputed?: {
    readonly target: ChangeRequestTargetRef;
    readonly pullRequest: number;
    readonly routedObligation: ReviewStatusObservation["routedObligation"];
    readonly obligationLevel?: BoundObligationLevel;
    readonly deliveryLookupHeadSha: string;
  },
): ReviewStatusPort {
  const input = { ...options, ...resolveReviewInvocation(options) };
  const rawExec = input.reads?.rawExec(input.rawExec) ?? input.rawExec ?? createRawGitExec(input.cwd);
  const reviewRecordStore = input.store;
  return {
    observe: async (target, ceilingOverride, coverage, sourceId, additionalPassAuthorization, localCodeReaderUnavailable) => {
      const call = { target, ceilingOverride, additionalPassAuthorization, coverage, sourceId, localCodeReaderUnavailable };
      try {
        const remote = input.remote ?? "origin";
        const port = createGhChangeRequestResolutionPort(input.exec, input.cwd, remote);
        const memberLookup = new RepositoryDeliveryMemberLookup(input);
        const baseRef = (await readConfigSettings(input.cwd)).settings["branch.base"];
        const matchesPrecomputedTarget = precomputed !== undefined && sameStatusTarget(precomputed.target, target);
        const parameters = { headRef: target.headRef, headSha: target.headSha, baseRef,
          acceptableBaseRefs: await resolveAcceptableDeliveryBaseRefs(
            memberLookup, matchesPrecomputedTarget ? precomputed.deliveryLookupHeadSha : target.headSha),
        };
        const { advance, detail, refs, resolution } = await readStatusRequest(parameters, port, matchesPrecomputedTarget);
        const actualHeadSha = refs?.remote ?? refs?.local ?? target.headSha;
        const subject = await resolveReviewSubject({
          ...input,
          headRef: target.headRef,
          headSha: matchesPrecomputedTarget ? precomputed.deliveryLookupHeadSha : target.headSha,
          memberLookup,
        });
        if (detail !== undefined) throw new Error(detail);
        const judgment = optionalReviewStatusJudgment({ ceilingOverride, additionalPassAuthorization, coverage, sourceId, localCodeReaderUnavailable });
        if (advance !== undefined && (advance.ancestorSha !== null
          || await getCurrentBranch((command, args, options) => input.exec(command, args, { ...options, cwd: input.cwd })) === target.headRef)) {
          const local = { ...input, advance, subject, baseRef, remote, port, rawExec, localCodeReaderUnavailable, repository: target.repository };
          return await observeLocalReviewStatus(input, subject, advance, judgment,
            errand => readAheadReviewStatus(local, errand), () => readLocalStatusErrand(local));
        }
        if (
          resolution.state !== "open"
          || resolution.targetRef.repository.toLowerCase() !== target.repository.toLowerCase()
        ) {
          return blockedObservation(actualHeadSha, `The exact target has no reusable open change request (${resolution.state}).`, call);
        }
        const base = await readBasePosition({
          cwd: input.cwd,
          exec: input.exec,
          rawExec,
          headSha: target.headSha,
          repository: target.repository,
          changeRequest: resolution.candidate.number,
          subject,
          remote,
        });
        const level = captureObligationLevel(matchesPrecomputedTarget ? precomputed.obligationLevel : undefined);
        const routedObligation = matchesPrecomputedTarget
          ? resolution.candidate.number === precomputed.pullRequest
            ? precomputed.routedObligation
            : {
                state: "blocked" as const,
                detail: "The selected delivery member's open change request does not match its retained binding.",
              }
          : await readRoutedObligation(
              input.cwd,
              input.exec,
              target,
              resolution.candidate.number,
              memberLookup,
              base.currentBaseOid ?? undefined,
              judgment,
              undefined,
              {
                ...input,
                store: reviewRecordStore,
                remote,
                rawExec,
                baseMovement: base.baseMovement,
                changeRequestCandidate: resolution.candidate,
                ...(input.preparedNativeLanding === undefined
                  ? {}
                  : { preparedNativeLanding: input.preparedNativeLanding }),
                bindObligationLevel: level.bind,
              },
            );
        const checks = await readStatusHostChecks(input.cwd, target, resolution.candidate.number, subject, matchesPrecomputedTarget);
        return {
          ...checks,
          routedObligation,
          ...level.member(),
          ...base,
          ...observedWorkUnit(subject),
        };
      } catch (error) {
        rethrowNativeRefusal(error);
        return blockedObservation(target.headSha, error, call);
      }
    },
  };
}

export { selectDeliveryReviewStatusTarget } from "./status-delivery-target.js";

/** A work-unit cursor was used where no delivery status action exists. */
/** the design unit a resolved subject names, and whether the target is that unit's own branch */
function observedWorkUnit(subject: Awaited<ReturnType<typeof resolveReviewSubject>>):
Pick<ReviewStatusObservation, "workUnitId" | "singletonWorkUnitId"> {
  if (subject.status !== "resolved") return {};
  return { workUnitId: subject.workUnitId, ...(subject.member === null ? { singletonWorkUnitId: subject.workUnitId } : {}) };
}

export class ReviewStatusWrongRouteError extends Error {
  constructor(workUnitId: string) {
    super(`Design unit '${workUnitId}' has no delivery status action. Use --target for singleton review.`);
    this.name = "ReviewStatusWrongRouteError";
  }
}

/** Resolve live stacked-delivery status without reconstructing a member target. */
export async function resolveReviewStatusForWorkUnit(options: ReviewInvocationInput & {
  readonly workUnitId: string;
  readonly ceilingOverride?: ReviewStatusTargetInput["ceilingOverride"];
  readonly additionalPassAuthorization?: ReviewStatusTargetInput["additionalPassAuthorization"];
  readonly coverage?: HostedReviewCoverage;
  readonly sourceId?: string;
  readonly remote?: string;
}): Promise<ReviewStatusResult> {
  const workUnitId = SlugSchema.parse(options.workUnitId);
  const input = { ...options, ...await resolveNamedReviewWorkUnitInvocation(options, workUnitId) };
  await requireCurrentReviewPublication(input);
  const reviewRecordStore = input.store;
  const { boundary, version } = await readStoredSubmissionBoundaryVersioned(input.cwd, workUnitId, { store: reviewRecordStore, owner: input.workItem });
  if (boundary === null) throw new Error("The publication boundary is unavailable.");
  if (boundary.locus !== "delivery-status-required") {
    throw new ReviewStatusWrongRouteError(workUnitId);
  }
  if (boundary.nextAction.workUnitId !== workUnitId
    || boundary.reservation.target.kind !== "delivery"
    || boundary.reservation.target.workUnitId !== workUnitId
    || boundary.candidateSubjectDigest === null
    || version === null) {
    throw new Error("The design unit's delivery status action does not match its current boundary.");
  }
  const memberLookup = new RepositoryDeliveryMemberLookup(input);
  const delivery = await memberLookup.resolveTerminalRecords(workUnitId);
  if (delivery.status !== "resolved"
    || delivery.plan.planId !== boundary.reservation.target.planId
    || delivery.state.planId !== delivery.plan.planId) {
    throw new Error("The design unit's current delivery plan and state are unavailable.");
  }
  const terminalPlanMember = delivery.plan.members.at(-1);
  const terminalStateMember = delivery.state.members.at(-1);
  const terminalHeadRef = deliveryHeadRef(terminalStateMember?.ref ?? null);
  const terminalPullRequest = Number(terminalStateMember?.changeRequest?.changeRequestId);
  if (terminalPlanMember === undefined
    || terminalStateMember === undefined
    || terminalPlanMember.deliverableId !== terminalStateMember.deliverableId
    || terminalStateMember.coordinates === null
    || terminalHeadRef === null
    || !Number.isSafeInteger(terminalPullRequest)
    || terminalPullRequest <= 0) {
    throw new Error("The terminal delivery-member review anchor is unavailable.");
  }
  const anchor = {
    repository: boundary.reservation.target.repository,
    headRef: terminalHeadRef,
    headSha: terminalStateMember.coordinates.head,
  };
  let terminalAdvance: { readonly stateHead: string; readonly currentHead: string } | undefined;
  const level = captureObligationLevel();
  const rawExec = input.reads?.rawExec() ?? createRawGitExec(input.cwd);
  const routed = await readRoutedObligation(
    input.cwd,
    input.exec,
    anchor,
    terminalPullRequest,
    memberLookup,
    undefined,
    optionalReviewStatusJudgment(input),
    undefined,
    {
      ...input,
      store: reviewRecordStore,
      ...(input.remote === undefined ? {} : { remote: input.remote }),
      rawExec,
      statusRoute: { kind: "work-unit", workUnitId },
      captureTerminalAdvance: (advance) => {
        terminalAdvance = advance;
      },
      bindObligationLevel: level.bind,
    },
  );
  const outstanding = "conjunction" in routed && routed.conjunction.status === "outstanding";
  const firstOutstanding = outstanding
    ? routed.conjunction.members.find((member) => member.state === "outstanding")
    : undefined;
  const selection = selectDeliveryReviewStatusTarget({
    anchor,
    terminalPullRequest,
    terminalDeliverableId: terminalPlanMember.deliverableId,
    stateMembers: delivery.state.members,
    outstanding,
    ...(firstOutstanding === undefined ? {} : { firstOutstanding }),
    ...(terminalAdvance === undefined ? {} : { terminalAdvance }),
  });
  if (selection === null) throw new Error("The selected delivery-member review target is unavailable.");
  const selectedTarget = selection.target;
  const selectedPullRequest = selection.pullRequest;
  const result = await resolveReviewStatus({
    target: selectedTarget,
    ...(input.ceilingOverride === undefined ? {} : { ceilingOverride: input.ceilingOverride }),
    ...(input.additionalPassAuthorization === undefined ? {}
      : { additionalPassAuthorization: input.additionalPassAuthorization }),
    ...(input.coverage === undefined ? {} : { coverage: input.coverage }),
  }, createReviewStatusPort({ ...input, rawExec, store: reviewRecordStore }, {
    target: selectedTarget,
    pullRequest: selectedPullRequest,
    routedObligation: routed,
    ...level.member(),
    deliveryLookupHeadSha: selection.deliveryLookupHeadSha,
  }));
  return bindDeliveryReviewTerminusOffer(result, {
    workUnitId,
    remote: input.remote ?? "origin",
    expectedBoundaryVersion: version,
    candidateId: boundary.candidateId,
    candidateSubjectDigest: boundary.candidateSubjectDigest,
  });
}

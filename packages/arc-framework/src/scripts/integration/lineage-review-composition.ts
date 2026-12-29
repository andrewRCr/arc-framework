/** Settlement plan composed from one Candidate lineage's approved responses. */

import { createReviewCompositionContext } from "../review-gate/runtime/composition-context.js";
import type { ReviewInvocationInput } from "../review-gate/runtime/invocation.js";
import type { ReviewInFlightPort, ReviewResultReader } from "../review-gate/core/ports.js";
import { createRepositoryReviewResultReader } from "../review-gate/hosts/local/review-result-reader-composition.js";
import { validateApprovedDispositionRecordForResult } from "../review-gate/core/review-result-disposition.js";
import { readConfigSettings } from "../../lib/config/status-reader.js";
import { RepositoryGitCommonStatePublisher } from "../../lib/git-common-state.js";
import { createRawGitExec } from "../../lib/io-context.js";
import { FrontlineReviewWorkError, namesRetiredReviewWork } from "../../lib/store/kinds/review/stored-frontline.js";
import { readStopsWithFixWithdrawals, stopNamesCodeFixSet } from "../../lib/store/kinds/review/decision/accepted-stop.js";
import { listLiveReviewLaunches, reviewLaunchRequestIds } from "../../lib/store/kinds/review/launch/access.js";
import { reviewOutcomeLaunchRequestId } from "../../lib/store/kinds/review/launch/request-id.js";
import { createReviewResponsePort } from "../../lib/store/kinds/review/evidence-root-selection/responses.js";
import { composeReviewDispositionRecord } from "../../lib/store/kinds/review/evidence/composed-record.js";
import { readCandidateRecord } from "../../lib/store/kinds/review/candidate/access.js";
import { candidateReviewResponses } from "../../lib/work-unit/candidate-attestation.js";
import {
  projectGitCandidateEffectiveTarget,
} from "../../lib/work-unit/git-candidate-effective-target.js";
import {
  currentApprovedDispositionNode,
  type ApprovedDispositionRecord,
} from "../review-gate/core/advisory-records.js";
import type { ReviewTarget } from "../review-gate/core/gate-contract-v2-schema.js";
import { composeReviewResponseSettlementAction } from "../review-gate/core/response-plan.js";
import { parseReviewSourceReferenceForInvocation } from "../review-gate/runtime/source-invocation.js";
import { resolveRepositoryIdentity } from "../review-gate/hosts/local/git-common-state.js";
import { deriveLocalReviewTarget } from "../review-gate/hosts/local/repository-target.js";
import type { SettlementAction } from "./settlement-plan.js";

/** The settlement actions one Candidate span composes, with the approved sets they were built from. */
export interface LineageReviewComposition {
  dispositionIds: string[];
  actions: SettlementAction[];
}

type StandardApprovalSource = Exclude<ApprovedDispositionRecord["source"], { kind: "frontline" }>;

interface CoveredApproval {
  approved: ApprovedDispositionRecord;
  source: StandardApprovalSource;
  origin: ReviewTarget;
  order: number;
}

async function readCandidateSpan(input: ReviewInvocationInput, baseRevision: string, approvedHead: string): Promise<Map<string, number>> {
  const { stdout } = await input.exec("git", ["rev-list", `${baseRevision}..${approvedHead}`], {
    cwd: input.cwd,
    objectAccess: "local-only",
  });
  const order = new Map([[baseRevision, -1]]);
  stdout.trim().split("\n").filter((line) => line !== "").reverse().forEach((revision, index) => {
    order.set(revision, index);
  });
  return order;
}

async function resolveApprovedOriginTarget(input: ReviewInvocationInput, record: ApprovedDispositionRecord,
  source: StandardApprovalSource, operationStore: Pick<ReviewInFlightPort, "readOperation">,
  resultReader: ReviewResultReader | null): Promise<ReviewTarget> {
  if (resultReader === null) return readRepositoryApprovedOriginTarget(input, record, source, operationStore);
  const result = await resultReader.readResult(record.operationId);
  validateApprovedDispositionRecordForResult(record, result);
  return result.target;
}

async function readRepositoryApprovedOriginTarget(
  input: ReviewInvocationInput,
  record: ApprovedDispositionRecord,
  source: StandardApprovalSource,
  operationStore: Pick<ReviewInFlightPort, "readOperation">,
): Promise<ReviewTarget> {
  let resolved: ReviewTarget | null;
  if (source.kind === "attested-local") {
    const { state } = await operationStore.readOperation(record.operationId);
    resolved = state !== null && state.kind === "local-review" ? state.target : null;
  } else {
    const reference = await parseReviewSourceReferenceForInvocation(input, source.attemptRef, "hosted");
    if (reference.durableRef !== record.operationId) {
      throw new Error("The hosted review source reference moved attempt.");
    }
    const { state } = await operationStore.readOperation(reference.operationId);
    const attempt = state !== null && state.kind === "lane-progress"
      ? state.attempts.find(({ attemptId }) => attemptId === reference.durableRef)
      : undefined;
    resolved = attempt?.hosted?.reviewTarget ?? null;
  }
  if (resolved === null) {
    throw new Error(`The review operation behind approved dispositions ${record.operationId} is unavailable.`);
  }
  if (resolved.targetId
    !== currentApprovedDispositionNode(record).approvedDisposition.dispositionSet.targetId) {
    throw new Error(`The review operation behind approved dispositions ${record.operationId} moved target.`);
  }
  return resolved;
}

async function deriveApprovedSettledTarget(
  input: ReviewInvocationInput,
  publisher: RepositoryGitCommonStatePublisher,
  approvedHead: string,
): Promise<ReviewTarget> {
  const { settings } = await readConfigSettings(input.cwd);
  const target = await deriveLocalReviewTarget({
    exec: input.exec,
    cwd: input.cwd,
    baseRef: settings["branch.base"],
    repositoryId: await resolveRepositoryIdentity(publisher, undefined, input),
  });
  if (target.headSha !== approvedHead) {
    throw new Error("The current change set does not bind the approved head.");
  }
  return target;
}

function composeApprovedSettlementAction(input: {
  approved: ApprovedDispositionRecord;
  source: StandardApprovalSource;
  origin: ReviewTarget;
  fixTarget: ReviewTarget;
}): SettlementAction {
  const current = currentApprovedDispositionNode(input.approved);
  // The live response parser refuses this request when its turn comes, so no plan carries it.
  if (namesRetiredReviewWork(current.responsePolicyRequest)) throw new FrontlineReviewWorkError("unit");
  if (current.policyProjectionPending === true) {
    throw new Error(
      `The approved response ${input.approved.currentDispositionSetId} still needs policy projection; replay its approved review response before checkpointing.`,
    );
  }
  const dispositions = current.approvedDisposition;
  const hasFix = dispositions.dispositionSet.findings.some(({ disposition }) => disposition === "fix");
  return composeReviewResponseSettlementAction({
    originTarget: input.origin,
    fixTarget: !hasFix && input.origin.kind === "delivery-member" ? input.origin : input.fixTarget,
    request: {
      schemaVersion: 1,
      source: input.source.kind === "attested-local"
        ? { kind: "attested-local", receiptRef: input.source.receiptRef }
        : { kind: "hosted", attemptRef: input.source.attemptRef },
      policyRequest: current.responsePolicyRequest,
      dispositions,
    },
  });
}

function createLineageReviewContext(options: ReviewInvocationInput) {
  const context = createReviewCompositionContext(options);
  const input = { ...options, ...context };
  return { ...context, input, dispositionIndex: context.family.ports.dispositions,
    operationStore: context.family.ports.inFlight,
    resultReader: context.family.mode === "stored" ? createRepositoryReviewResultReader(context.publisher, input) : null };
}

/**
 * Compose the settlement plan from every approved disposition record the Candidate covers.
 *
 * The plan answers which approved responses still need exact-target replay. Record-only and fix-bearing
 * dispositions both enter the post-approval plan: approval is durable before checkpointing, while replay
 * performs the channel settlement the approved record authorizes. Records are enumerated and scoped to the
 * **full Candidate span** — `attestation.baseRevision..approvedHead`,
 * not the candidate-tail span, whose lower bound advances past a review that ran before a fix landed.
 *
 * Records the lineage names are still resolved strictly: anything it names but the repository cannot
 * produce refuses rather than composing a partial plan, because a plan missing an action would settle
 * less than approval covered. The disposition store is repository-common, so broad enumeration omits
 * malformed records and also returns other work units' readable records. Candidate-named malformed
 * records remain unavailable at the completeness check below, while a readable record whose originating
 * operation is unavailable cannot be placed in any span and is left out when it is unrelated.
 *
 * @param options - The repository root and its Git boundary.
 * @returns A composer for the work unit, approved head, and checkpoint-validated base
 */
export function createLineageReviewComposer(options: ReviewInvocationInput): (
  workUnit: string,
  approvedHead: string,
  approvedBase: string,
) => Promise<LineageReviewComposition> {
  const { input, store: reviewRecordStore, publisher, dispositionIndex, operationStore, resultReader } =
    createLineageReviewContext(options);
  return async (
    workUnit: string,
    approvedHead: string,
    approvedBase: string,
  ): Promise<LineageReviewComposition> => {
    const record = await readCandidateRecord(input.cwd, workUnit, { store: reviewRecordStore, owner: input.workItem });
    if (record === null) {
      throw new Error("The managed Candidate record disappeared during checkpoint composition.");
    }
    const baseBranch = (await readConfigSettings(input.cwd)).settings["branch.base"];
    const effective = await projectGitCandidateEffectiveTarget({
      cwd: input.cwd,
      name: workUnit,
      baseBranch,
      record,
      exec: input.exec,
      rawExec: input.reads?.rawExec() ?? createRawGitExec(input.cwd),
      target: { revision: approvedHead, currentBase: approvedBase },
    });
    if (effective.state !== "current" || effective.recognizedTarget.revision !== approvedHead) {
      throw new Error("The approved head is not a current Candidate subject.");
    }
    const named = new Set(candidateReviewResponses(record).map(({ dispositionId }) => dispositionId));
    const [span, enumerated] = await Promise.all([
      readCandidateSpan(input, record.attestation.baseRevision, approvedHead),
      dispositionIndex.listDispositionRecords(),
    ]);

    const covered = new Map<string, CoveredApproval>();
    for (const approved of enumerated) {
      const { currentDispositionSetId: dispositionId, source } = approved;
      const required = approved.candidate !== null
        && approved.candidate.workUnit === workUnit
        && approved.candidate.candidateId === record.attestation.candidateId;
      if (source.kind === "frontline") {
        if (required || approved.approvedDispositionLineage.some(node => named.has(node.approvedDisposition.dispositionSet.dispositionSetId))) {
          throw new FrontlineReviewWorkError("unit");
        }
        continue;
      }
      if (!required) continue;
      const origin = await resolveApprovedOriginTarget(input, approved, source, operationStore, resultReader);
      const order = span.get(origin.headSha);
      if (order === undefined) {
        throw new Error(`The approved disposition record ${dispositionId} is outside the Candidate span.`);
      }
      if (covered.has(dispositionId)) {
        throw new Error(`The approved disposition record ${dispositionId} has ambiguous Candidate origins.`);
      }
      covered.set(dispositionId, { approved, source, origin, order });
    }
    for (const dispositionId of named) {
      if (!covered.has(dispositionId)) {
        throw new Error(`The approved disposition record ${dispositionId} is unavailable.`);
      }
    }
    if (covered.size === 0) return { dispositionIds: [], actions: [] };

    // Lineage order no longer supplies a composition order, so span position — tiebroken by the
    // disposition identity — supplies one that two runs at the same head reproduce exactly.
    const scoped = [...covered].sort(([leftId, left], [rightId, right]) => (
      left.order - right.order || leftId.localeCompare(rightId)
    ));
    // Fix-bearing responses settle at the approved head. A no-fix member response keeps its
    // exact origin target, which the action helper selects before constructing settlement.
    const fixTarget = await deriveApprovedSettledTarget(input, publisher, approvedHead);
    const actions = scoped.map(([, { approved, source, origin }]) =>
      composeApprovedSettlementAction({ approved, source, origin, fixTarget }));
    return { dispositionIds: scoped.map(([dispositionId]) => dispositionId), actions };
  };
}

/** compose the unit's responses to launched looks using the selected approval branch */
export async function composeSingletonSettlement(options: ReviewInvocationInput, approvedHead: string):
Promise<LineageReviewComposition> {
  const { input, publisher, store, workItem } = createLineageReviewContext(options);
  if (workItem?.type !== "work-item" || workItem.uid === undefined) throw new Error("Select the exact design unit.");
  const [launches, responses] = await Promise.all([
    listLiveReviewLaunches(store, workItem), createReviewResponsePort(store, workItem).list(),
  ]);
  const requestIds = reviewLaunchRequestIds(launches.map(launch => launch.value));
  if (requestIds.size === 0) return { dispositionIds: [], actions: [] };
  const withdrawals = await readStopsWithFixWithdrawals({ store, owner: workItem, repositoryId: await input.projectId() });
  const approved = responses.outcomes.flatMap(({ value: outcome }) => {
    if (!requestIds.has(reviewOutcomeLaunchRequestId(outcome) ?? "")) return [];
    const evidence = responses.evidence.map(record => record.value).filter(record =>
      record.dispositionSet.producerId === outcome.attemptId && record.binding?.kind === "singleton");
    if (evidence.length === 0) return [];
    const record = composeReviewDispositionRecord(outcome, evidence, workItem);
    if (record.source.kind === "frontline") throw new FrontlineReviewWorkError("unit");
    const { dispositionSet } = currentApprovedDispositionNode(record).approvedDisposition;
    const fixes = dispositionSet.findings.filter(finding => finding.disposition === "fix").map(finding => finding.findingId);
    if (withdrawals.some(stop => stopNamesCodeFixSet(stop, "withdrawals", dispositionSet.dispositionSetId, fixes))) return [];
    return [{ approved: record, source: record.source, origin: outcome.target }];
  }).sort((left, right) => left.approved.currentDispositionSetId.localeCompare(right.approved.currentDispositionSetId));
  if (approved.length === 0) return { dispositionIds: [], actions: [] };
  const fixTarget = await deriveApprovedSettledTarget(input, publisher, approvedHead);
  return { dispositionIds: approved.map(({ approved }) => approved.currentDispositionSetId),
    actions: approved.map(record => composeApprovedSettlementAction({ ...record, fixTarget })) };
}

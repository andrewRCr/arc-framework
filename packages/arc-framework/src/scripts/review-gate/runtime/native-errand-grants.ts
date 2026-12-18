/** Record Errand status judgments before early returns and retain their projection's origin. */
import { projectAdditionalPassBasis } from "../policy/review-additional-pass.js";
import { reviewFactListingError } from "../../../lib/store/kinds/review/fact-access.js";
import type { LaunchedReviewPassProgress } from "../core/review-pass-allocation.js";
import type { ReviewInFlightPort } from "../core/ports.js";
import { readLaneProgress, readLaneProgressAcrossLineage } from "../lane-progress.js";
import { createReviewTarget } from "../core/gate-contract-v2.js";
import type { ReviewCeilingOverride, ReviewAdditionalPassAuthorization } from "../policy/review-policy-driver.js";
import type { ReviewInvocationInput } from "./invocation.js";
import { currentErrandDiffBase } from "./errand-review-target.js";
import { resolveNativeInvocationExtraPassJudgment } from "./native-extra-pass.js";
import { readLaunchedPolicyOwner } from "./hosted-launch-admission.js";
import { reviewDecisionKey } from "../../../lib/store/kinds/review/decision/key.js";
import { readHeldAdditionalPass } from "../../../lib/store/kinds/review/decision/held-additional-pass.js";

interface ErrandGrantFields {
  ceilingOverride?: ReviewCeilingOverride;
  additionalPassAuthorization?: ReviewAdditionalPassAuthorization;
}
export interface NativeAutomaticGrants { ceiling: boolean; additional: boolean }

/** Read the claim-wide logical owner and bind status inputs before any unrecorded-head return. */
export async function readErrandStatusPassGrants(input: ReviewInvocationInput & ErrandGrantFields & {
  operationStore: ReviewInFlightPort; repositoryId: string; claimId: string;
  target: { repository: string; headSha: string }; pullRequest: number;
  currentBaseOid?: string; changeRequestCandidate?: { baseRefName: string };
}): Promise<{ progress: Awaited<ReturnType<typeof readLaneProgress>>;
  selectOwner: Awaited<ReturnType<typeof readLaunchedPolicyOwner>>;
  grants: ErrandGrantFields & { automaticGrants?: NativeAutomaticGrants } }> {
  const selectOwner = await readLaunchedPolicyOwner(input, input.repositoryId);
  const lane = { lane: "standard" as const, repositoryId: input.repositoryId,
    headSha: input.target.headSha, lineage: { kind: "head-bound" as const, vehicleKind: "errand",
      vehicleIdentity: input.claimId, headSha: input.target.headSha } };
  const progress = selectOwner === undefined ? await readLaneProgress(input.operationStore, lane)
    : await readLaneProgressAcrossLineage(input.operationStore, { ...lane, lineageHeadShas: [], selectOwner });
  const launched = await input.operationStore.nativeFacts?.readLaunchedPassProgress?.();
  const resolved = await resolveNativeErrandPassGrants({ ...input, launched,
    completedPasses: launched?.completedPasses ?? (progress.status === "recorded" ? progress.completedPasses : 0),
    policyTarget: { repository: input.target.repository, pullRequest: input.pullRequest, headSha: input.target.headSha },
    currentBaseRef: input.changeRequestCandidate?.baseRefName });
  // Ordinary normalization leaves conditional authority to its separate admission validator.
  const conditional = input.ceilingOverride?.conditionalPassAuthorizationId === undefined
    ? {} : { ceilingOverride: input.ceilingOverride };
  return { progress, selectOwner, grants: input.operationStore.stateOffBranch === true ? { ...resolved, ...conditional }
    : { ceilingOverride: input.ceilingOverride, additionalPassAuthorization: input.additionalPassAuthorization, ...resolved } };
}

/** Omit automatically discovered grants from an incremental pass while retaining explicit inputs for validation. */
export function errandPolicyGrants(input: ErrandGrantFields & { automaticGrants?: NativeAutomaticGrants },
  incremental: boolean): ErrandGrantFields {
  return { ...(incremental && input.automaticGrants?.ceiling ? {} : { ceilingOverride: input.ceilingOverride }),
    ...(incremental && input.automaticGrants?.additional ? {} : { additionalPassAuthorization: input.additionalPassAuthorization }) };
}

/** Use the checked claim's actual head, base, logical count and policy binding for every status-carried judgment. */
async function resolveNativeErrandPassGrants(input: ReviewInvocationInput & ErrandGrantFields & {
  operationStore: ReviewInFlightPort; repositoryId: string; claimId: string; completedPasses: number;
  launched?: LaunchedReviewPassProgress;
  policyTarget: { repository: string; pullRequest: number; headSha: string };
  currentBaseOid?: string; currentBaseRef?: string;
}): Promise<ErrandGrantFields & { automaticGrants?: NativeAutomaticGrants }> {
  const facts = input.operationStore.nativeFacts;
  if (input.operationStore.stateOffBranch !== true) return {};
  if (facts === undefined) throw new Error("Restore the selected native Errand review facts and retry status.");
  const listing = await facts.decisions.list();
  if (listing.status !== "complete") throw reviewFactListingError(listing);
  const additionalPassAuthorization = input.additionalPassAuthorization ?? await heldErrandGrant(input);
  if (input.ceilingOverride === undefined && additionalPassAuthorization === undefined
    && !listing.records.some(({ value }) => value.lane === "standard" && value.choice.kind === "extra-pass"
      && value.choice.precondition.kind !== "approved-fix")) return {};
  const coordinates = await currentErrandDiffBase(input.exec, input.policyTarget.headSha, input.currentBaseOid, input.currentBaseRef);
  if (coordinates === null) throw new Error("Resolve the Errand change request's exact current base and retry status with the same judgment.");
  const target = createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "change-set",
    repositoryId: input.repositoryId, ...coordinates });
  const resolved = await resolveNativeInvocationExtraPassJudgment(input, facts, { repositoryId: input.repositoryId,
    subject: { lineage: { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: input.claimId, headSha: target.headSha },
      headSha: target.headSha, subjectDigest: target.targetId }, lane: "standard", completedPasses: input.completedPasses,
    policyTarget: input.policyTarget, nextLogicalPass: input.launched?.next, terminalLogicalPass: input.launched?.terminal,
    refusedAfter: input.launched?.refusedAfter,
    ceilingOverride: input.ceilingOverride, additionalPassAuthorization });
  const ceiling = resolved.judgment?.ceilingOverride, additional = resolved.judgment?.additionalPassAuthorization;
  return { ...(ceiling === undefined ? {} : { ceilingOverride: { ...ceiling, target: input.policyTarget, lane: "standard" } }),
    ...(additional === undefined ? {} : { additionalPassAuthorization: { target: { ...input.policyTarget, headSha: additional.headSha },
      lane: "standard", ...projectAdditionalPassBasis(additional), completedPasses: additional.completedPasses,
      nextPass: additional.nextPass, decisionKey: additional.decisionKey } }),
    automaticGrants: { ceiling: input.ceilingOverride === undefined, additional: input.additionalPassAuthorization === undefined } };
}

async function heldErrandGrant(input: Parameters<typeof resolveNativeErrandPassGrants>[0]): Promise<ReviewAdditionalPassAuthorization | undefined> {
  if (input.store === undefined || input.workItem === undefined) return undefined;
  const held = await readHeldAdditionalPass({ store: input.store, owner: input.workItem, repositoryId: input.repositoryId });
  if (held === undefined) return undefined;
  return { target: input.policyTarget, lane: "standard", basis: held.value.choice.basis,
    completedPasses: input.completedPasses, nextPass: input.launched?.next ?? input.completedPasses + 1,
    decisionKey: reviewDecisionKey(held.value) };
}

/** observe and size the committed change that a launch would bind */
import { isDeepStrictEqual } from "node:util";
import { readConfigSettings } from "../../../lib/config/status-reader.js";
import { DeliveryPlanV1Codec } from "../../../lib/delivery/plan.js";
import { RepositoryDeliveryPlanStore, RepositoryDeliveryStateStore } from "../../../lib/delivery/local-stores.js";
import { sameOwner } from "../../../lib/store/identity.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import { DeliveryBindingLookup } from "../core/delivery-binding-lookup.js";
import type { ReviewTarget } from "../core/gate-contract-v2-schema.js";
import type { ReviewLaunchBasis } from "../core/review-launch-basis.js";
import type { ReviewLaunchRequest } from "../core/review-launch-command-schema.js";
import type { ReviewTargetCoordinates } from "../core/review-target-coordinates.js";
import { deriveLocalReviewTargetFromCoordinates, readLocalReviewBaseTip, resolveObservedReviewDiffBase } from "../hosts/local/repository-target.js";
import { resolveReviewChunkingCommand } from "../policy/review-chunking-command.js";
import type { resolveReviewLaunchInvocation, ReviewInvocationContext, ReviewInvocationInput } from "./invocation.js";
import { readCommittedReviewDifference } from "./local-ordered-read.js";
import { readReviewLaunchHead, readReviewLaunchSource } from "./review-launch-source.js";

type LaunchInput = ReviewInvocationInput & ReturnType<typeof resolveReviewLaunchInvocation>;
type LaunchSource = Awaited<ReturnType<typeof readReviewLaunchSource>>;
type CheckoutHead = Awaited<ReturnType<typeof readReviewLaunchHead>>;
type LaunchTargetObservation = { target: ReviewTarget; baseTipSha: string };
type ObservedLaunchTarget = LaunchTargetObservation & {
  source: LaunchSource;
  confirmHead: () => Promise<void>;
};

function requireLaunchHead(expected: CheckoutHead, observed: CheckoutHead, reMark: boolean): void {
  if (expected.headSha === observed.headSha && expected.branch === observed.branch) return;
  const remedy = reMark && expected.branch === observed.branch
    ? "Size the current head with arc review changeset resolve. Re-mark every criterion and record a marks-only launch "
      + "using the older sizedAt as previousSizing before launching the first look."
    : "Size the current head again with arc review changeset resolve before launching.";
  throw new ReviewOwnerSelectionError("invalid-input",
    `The checkout head or branch moved since sizing ${expected.headSha} on ${expected.branch}. Observed ${observed.headSha} on ${observed.branch}.`,
    { text: remedy });
}

async function confirmPreparedLaunchHead(input: LaunchInput, head: CheckoutHead, reMark: boolean): Promise<void> {
  const read = () => readReviewLaunchHead(input);
  requireLaunchHead(head, await (input.reads?.withLiveReads(read) ?? read()), reMark);
}

function requireLaunchSource(input: LaunchInput, source: LaunchSource, request: ReviewLaunchRequest): void {
  const { sizedAt } = request;
  const { basis } = source;
  if (sizedAt?.basis.kind === "singleton" && basis.kind === "singleton"
    && sizedAt.basis.artifacts.taskList !== basis.artifacts.taskList) {
    throw new ReviewOwnerSelectionError("invalid-input",
      `The Success Criteria may have changed since their marks. The task list was ${sizedAt.basis.artifacts.taskList} and is now ${basis.artifacts.taskList}.`,
      { text: "Size the current task list, re-mark its criteria, then retry with the new sizedAt and marks." });
  }
  if ((sizedAt !== undefined && !isDeepStrictEqual(sizedAt.basis, basis))
    || (input.workItem !== undefined && !sameOwner(input.workItem, basis.owner))) {
    throw new ReviewOwnerSelectionError("invalid-input", "The review owner or design artifact versions differ from the launch inputs.",
      { text: "Use the linked checkout, size the current inputs, and renew any affected criteria marks." });
  }
}

async function deriveCommittedLaunchTarget(input: Pick<LaunchInput, "cwd" | "exec"> & { repositoryId: string; headSha: string },
  observation?: LaunchTargetObservation): Promise<LaunchTargetObservation> {
  const baseRef = observation?.target.baseRef ?? (await readConfigSettings(input.cwd)).settings["branch.base"];
  const baseTipSha = observation?.baseTipSha ?? await readLocalReviewBaseTip({ ...input, baseRef });
  const diffBaseSha = await resolveObservedReviewDiffBase({ ...input, baseTipSha });
  const target = await deriveLocalReviewTargetFromCoordinates({ ...input,
    coordinates: { kind: "change-set", baseRef, diffBaseSha, headSha: input.headSha } });
  return { target, baseTipSha };
}

/** derive the committed target and owning artifact versions for launch sizing */
export async function deriveReviewLaunchSizingSubject(input: ReviewInvocationInput & ReviewInvocationContext & { repositoryId: string },
  coordinates?: ReviewTargetCoordinates): Promise<{ target: ReviewTarget; launchBasis: ReviewLaunchBasis;
    observation: { headSha: string; baseTipSha?: string } }> {
  const { branch, headSha } = await readReviewLaunchHead(input);
  const { target, baseTipSha } = coordinates === undefined
    ? await deriveCommittedLaunchTarget({ ...input, headSha })
    : { target: await deriveLocalReviewTargetFromCoordinates({ ...input, coordinates }), baseTipSha: undefined };
  if (target.kind !== "change-set" || target.headSha !== headSha) {
    throw new ReviewOwnerSelectionError("invalid-input", "The sizing target is not the checkout's committed change-set head.",
      { text: "Run arc review changeset resolve with the current committed change-set coordinates." });
  }
  const { basis: launchBasis } = await readReviewLaunchSource(input, branch);
  return { target, launchBasis, observation: { headSha, baseTipSha } };
}

/** derive the canonical launch target independently of the earlier sizing binding */
export async function observeReviewLaunchTarget(input: LaunchInput, request: ReviewLaunchRequest,
  observation?: LaunchTargetObservation): Promise<ObservedLaunchTarget> {
  const head = await readReviewLaunchHead(input);
  const { sizedAt } = request;
  const repositoryId = await input.projectId();
  if (sizedAt !== undefined && sizedAt.repositoryId !== repositoryId) {
    throw new ReviewOwnerSelectionError("invalid-input", `Sizing belongs to repository ${sizedAt.repositoryId}, but this checkout is ${repositoryId}.`,
      { text: "Size the change set in this checkout with arc review changeset resolve, then retry with its sizedAt." });
  }
  const reMark = request.purpose === "criteria-walk" && sizedAt?.basis.kind === "singleton";
  if (sizedAt !== undefined) requireLaunchHead({ branch: sizedAt.basis.branch, headSha: sizedAt.headSha }, head, reMark);
  const source = await readReviewLaunchSource(input, head.branch);
  requireLaunchSource(input, source, request);
  const { target, baseTipSha } = await deriveCommittedLaunchTarget({ ...input, repositoryId, headSha: head.headSha }, observation);
  if (observation !== undefined && observation.target.targetId !== target.targetId) {
    throw new ReviewOwnerSelectionError("invalid-input",
      `The review admission ${observation.target.targetId} differs from the derived target ${target.targetId}.`,
      { text: "Prepare the read again at the observed change set and refresh any affected marks." });
  }
  return { source, target, baseTipSha, confirmHead: () => confirmPreparedLaunchHead(input, head, reMark) };
}

async function readDeliveryBinding(input: LaunchInput, source: LaunchSource, target: ReviewTarget) {
  const publisher = input.reads?.publisher;
  if (publisher === undefined) return { status: "unavailable" as const, reason: "delivery-binding-unavailable" };
  const plans = new RepositoryDeliveryPlanStore(publisher, DeliveryPlanV1Codec);
  const state = new RepositoryDeliveryStateStore(publisher);
  return new DeliveryBindingLookup({
    enumeratePlans: () => plans.enumerateCurrent(),
    readState: planId => state.read(planId),
    resolveMember: member => state.resolveMember(member),
  }).resolve({ target, workUnitId: source.basis.kind === "singleton" ? source.basis.owner.name : null });
}

/** apply the same chunking policy the author can run before the criteria walk */
export async function sizeReviewLaunch(input: LaunchInput, source: LaunchSource, target: ReviewTarget,
  baseTipSha: string, { scope, sizedAt }: Pick<ReviewLaunchRequest, "scope" | "sizedAt">) {
  const reviewDifference = await readCommittedReviewDifference(input, target, { headSha: target.headSha, baseTipSha });
  const scopeSelection = scope === undefined || sizedAt === undefined ? undefined
    : { mode: scope, target, reviewDifference: sizedAt.reviewDifference };
  return resolveReviewChunkingCommand({ schemaVersion: 1, target, launchBasis: source.basis, reviewDifference, scopeSelection }, {
    readSettings: () => readConfigSettings(input.cwd),
    readDeliveryBinding: () => readDeliveryBinding(input, source, target),
    exec: input.sizingGit,
  });
}

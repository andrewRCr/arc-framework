/** observe the base for hosted admission */
import { workUnitPathTreatmentContext } from "../../../lib/base-drift/current-adapters.js";
import { SpineRemedySchema, spineRemedy } from "../../integration/spine-refusal.js";
import { HostedPendingLocalReviewError, HostedRequestRefusalSchema } from "../core/hosted-request-refusal.js";
import { resolveSoleMergeBase } from "../../../lib/git/base-overlap.js";
import type { OwnerIdentity } from "../../../lib/store/identity.js";
import type { Store } from "../../../lib/store/contract.js";
import { requireReviewWorkItem } from "../../../lib/store/kinds/review/access-shared.js";
import { readLatestReviewStartingPoint } from "../../../lib/store/kinds/review/launch/starting-point.js";
import type { ReviewCompositionContext } from "./composition-context.js";
import { resolveChangeRequest } from "../change-request.js";
import { createGhChangeRequestResolutionPort } from "../hosts/github/change-request.js";
import { readReviewLaunchHead } from "./review-launch-source.js";
import type { ReviewInvocationInput } from "./invocation.js";
import type { ReviewOutcomePort } from "../core/ports.js";
import type { GitExec } from "../../../lib/git/exec.js";
import { REVIEW_SOURCE_CAPABILITIES, selectLaterReviewSource } from "../policy/review-source-eligibility.js";
import {
  admitHostedReview,
  type AdmittedHostedReviewRequest,
  type HostedReviewGitOptions,
  type HostedReviewNotAdmitted,
  type HostedReviewObservation,
  type HostedReviewRequest,
} from "../../../lib/git/hosted-review-starting-point.js";

import { bindReviewBaseTip, observeReviewBaseTip, readLocalReviewBaseTip } from "../hosts/local/repository-target.js";

/** share one pinned base across the checkout and admission comparisons */
export function hostedAdmissionBaseReader(input: { cwd: string; exec: GitExec; baseRef: string }, fresh: boolean): () => Promise<string> {
  return bindReviewBaseTip(fresh ? observeReviewBaseTip(input) : () => readLocalReviewBaseTip(input));
}

export class HostedRequestObservationError extends Error {
  readonly code = "invalid-input";
  constructor(readonly refusal: HostedReviewNotAdmitted, readonly localExit = true) {
    super(refusal.detail);
  }
}

/** read the pinned base and compute its sole merge base from local objects */
export async function observeHostedRequestBase(input: {
  exec: GitExec;
  cwd: string;
  headSha: string;
  pullRequestBase: string;
  readBaseTip(): Promise<string>;
}): Promise<HostedReviewObservation> {
  try {
    const baseTipSha = await input.readBaseTip();
    const mergeBase = await resolveSoleMergeBase({
      exec: (command, args, controls) => input.exec(command, args, { ...controls, cwd: input.cwd, objectAccess: "local-only" }),
      leftRevision: baseTipSha,
      rightRevision: input.headSha,
    });
    return { kind: "observed", baseTipSha, mergeBase, pullRequestBase: input.pullRequestBase };
  } catch (error) {
    return { kind: "unavailable", detail: error instanceof Error ? error.message : String(error) };
  }
}

/** keep failed observations out of hosted capacity and provider dispatch */
export async function requireHostedRequestObservation(
  options: HostedReviewGitOptions, request: HostedReviewRequest, observation: HostedReviewObservation,
) {
  const admission = await admitHostedReview(options, request, observation);
  if (admission.kind === "not-admitted") throw new HostedRequestObservationError(admission);
  return admission.request;
}

/** classify the host's refusal to select an open pull request */
export function hostedChangeRequestObservationError(baseRef: string, detail: string, retargeted: boolean) {
  return new HostedRequestObservationError({
    kind: "not-admitted", detail, countsPass: false, recordRequest: false,
    ...(retargeted ? { reason: "base-mismatch" as const, remedy: { kind: "restore-admitted-base" as const, base: baseRef } }
      : { reason: "observation-unavailable" as const, remedy: { kind: "retry" as const } }),
  });
}

/** recheck earlier coverage under the admission lock using the same pinned observation */
export async function checkHostedEarlierCoverage(input: {
  cwd: string;
  exec: GitExec;
  family: ReviewCompositionContext["family"];
  store: Store;
  workItem?: OwnerIdentity;
  repositoryId: string;
  workUnit?: string;
  sources?: readonly string[];
  localCodeReaderUnavailable?: true;
}, admission: AdmittedHostedReviewRequest | undefined) {
  if (admission === undefined || input.family.mode !== "stored") return admission;
  const owner = requireReviewWorkItem(input.workItem, "Reading the hosted review starting point");
  const standing = await readLatestReviewStartingPoint({ ...input, owner, outcomes: input.family.ports.outcomes });
  if (standing.kind === "unavailable") {
    throw hostedChangeRequestObservationError(admission.admittedBase, standing.detail, false);
  }
  if (standing.startingPoint === null) return admission;
  const { headSha, admittedBase, observation } = admission;
  const localExit = input.sources === undefined || selectLaterReviewSource({
    sources: input.sources, hasPullRequest: false, localCodeReaderUnavailable: input.localCodeReaderUnavailable,
  }).kind === "local";
  const next = await admitHostedReview({ cwd: input.cwd, exec: input.exec,
    ...(input.workUnit === undefined ? {} : { treatmentContext: workUnitPathTreatmentContext(input.workUnit) }),
  }, { headSha, admittedBase, earlierStartingPoint: standing.startingPoint },
  { kind: "observed", baseTipSha: observation.baseTipSha, pullRequestBase: observation.pullRequestBase,
    mergeBase: { status: "resolved", mergeBase: observation.mergeBaseSha } });
  if (next.kind === "not-admitted") throw new HostedRequestObservationError(next, localExit);
  return next.request;
}


/** retain the observed reason and its exact recovery choices in the command error */
export function projectHostedRequestRefusal(error: HostedRequestObservationError | HostedPendingLocalReviewError, submittedRequest: unknown) {
  const header = { schemaVersion: 1, mode: "review-hosted-request", diagnostics: [],
    error: { code: "invalid-input", message: error.message } };
  if (error instanceof HostedPendingLocalReviewError) {
    const { operationId, requestId } = error;
    return HostedRequestRefusalSchema.parse({ ...header, reason: "local-review-pending", operationId, requestId,
      exits: error.markedCancelled ? [{ kind: "cancel" }] : [{ kind: "attest" }, { kind: "cancel" }] });
  }
  const { reason, detail, remedy } = error.refusal;
  return HostedRequestRefusalSchema.parse({ ...header, reason, exits: hostedObservationExits(detail, remedy, submittedRequest, error.localExit) });
}

function hostedObservationExits(detail: string, remedy: HostedReviewNotAdmitted["remedy"], submittedRequest: unknown, localExit: boolean) {
  switch (remedy.kind) {
    case "retry":
      return [{ kind: remedy.kind, command: spineRemedy(detail, "Observe the hosted request again with",
        ["arc", "review", "hosted", "request", "-"], submittedRequest) }];
    case "reconcile-base":
      return [{ ...remedy, command: spineRemedy(detail, "Merge the observed base, resolve conflicts and retry the hosted request. Run",
        ["git", "merge", remedy.baseTipSha]) }];
    case "confirm-branch-base":
      return [{ kind: remedy.kind, command: SpineRemedySchema.parse(remedy.instruction) }];
    case "restore-admitted-base":
      return [remedy];
    case "local-read-or-accepted-stop":
      return localExit ? [{ kind: "local-read" }, { kind: "accepted-stop" }] : [{ kind: "accepted-stop" }];
  }
}

/** offer hosted sources only when the same request observation could admit them */
export async function readRunnableCompleteSources(input: ReviewInvocationInput & {
  store: Store; repositoryId: string; outcomes: ReviewOutcomePort; sources: readonly string[];
  target: { repository: string; pullRequest: number | null; headSha: string };
  baseRef: string; readBaseTip(): Promise<string>; singleton: boolean; localCodeReaderUnavailable?: true;
}): Promise<readonly string[]> {
  const local: readonly string[] = input.localCodeReaderUnavailable === true ? [] : input.sources.filter(source => source === "delegated-agent");
  const hosted = input.sources.filter(source => REVIEW_SOURCE_CAPABILITIES[source]?.requiresPullRequest === true);
  const { target, workItem, baseRef } = input;
  if (hosted.length === 0 || target.pullRequest === null || workItem === undefined) return local;
  const { branch, headSha } = await readReviewLaunchHead(input);
  if (headSha !== target.headSha) return local;
  const request = await resolveChangeRequest({ headRef: branch, headSha, baseRef, requireRemote: true },
    createGhChangeRequestResolutionPort(input.exec, input.cwd));
  if (request.state !== "open" || request.candidate.number !== target.pullRequest
    || request.targetRef.repository.toLowerCase() !== target.repository.toLowerCase()) return local;
  const observation = await observeHostedRequestBase({ ...input, headSha, pullRequestBase: request.candidate.baseRefName });
  const standing = await readLatestReviewStartingPoint({ ...input, owner: workItem });
  if (standing.kind === "unavailable") return local;
  const admission = await admitHostedReview({ ...input, rawExec: input.reads?.rawExec(),
    ...(input.singleton ? { treatmentContext: workUnitPathTreatmentContext(workItem.name) } : {}),
  }, { headSha, admittedBase: baseRef, earlierStartingPoint: standing.startingPoint },
  observation);
  return admission.kind === "admitted" ? input.sources.filter(source => local.includes(source) || hosted.includes(source)) : local;
}

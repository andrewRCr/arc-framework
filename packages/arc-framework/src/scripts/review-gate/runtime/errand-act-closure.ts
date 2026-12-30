/** read the review facts for the exact Errand act being proposed */
import type { z } from "zod";
import { runBaseDrift } from "../../../lib/git/base-distance.js";
import { readConfigSettings } from "../../../lib/config/status-reader.js";
import type { OwnerIdentity } from "../../../lib/store/identity.js";
import type { GitExec } from "../../../lib/git/exec.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import { reviewContinuation } from "../core/review-continuation.js";
import { changeRequestOpenContinuation, resolveChangeRequest } from "../change-request.js";
import { createGhChangeRequestResolutionPort } from "../hosts/github/change-request.js";
import { resolveConfiguredLanePolicy } from "../policy/lane-policy-config.js";
import type { ErrandReviewActSchema, StandardReviewPolicyCommandRequestSchema } from "../policy/review-policy-driver.js";
import { REVIEW_SOURCE_CAPABILITIES, selectLaterReviewSource, selectReviewSources, sourceAwaitingPullRequest }
  from "../policy/review-source-eligibility.js";
import { readLocalReviewLiveContext, corroborateLocalReviewOwner } from "../hosts/local/live-context.js";
import { readActReviewClosure, readReviewClosure } from "./review-closure.js";
import type { OpenCodeLook, ReviewClosure } from "../review-closure-schema.js";
import { projectReviewTerms } from "../review-resolve-envelope.js";
import { closureStepWithReturn, resolveAgain } from "../review-resolve-continuations.js";
import { readReviewLaunchHead } from "./review-launch-source.js";
import type { ReviewInvocationContext, ReviewInvocationInput } from "./invocation.js";
import { StaleReviewTargetError } from "./review-policy-remedy.js";
import { createReviewCompositionContext } from "./composition-context.js";
import { projectLaterReviewStatus } from "../status-driver-refusal.js";
import type { StandardReviewObligationProjection } from "../policy/standard-review-projection-schema.js";
import type { ReviewStatusPolicyJudgment } from "../status-judgment.js";
import type { RoutedReviewObligation } from "../status.js";

type Request = z.infer<typeof StandardReviewPolicyCommandRequestSchema>;
type Act = z.infer<typeof ErrandReviewActSchema>;
type Invocation = ReviewInvocationInput & ReviewInvocationContext;

function wrongErrand(detail: string): ReviewOwnerSelectionError {
  return new ReviewOwnerSelectionError("invalid-input", detail,
    { text: "Resolve the current Errand target from its owning checkout and retry." });
}

async function checkActTarget(input: Invocation, request: Request, act: Act, branch: string, baseRef: string) {
  const port = createGhChangeRequestResolutionPort(input.exec, input.cwd);
  const repository = await port.resolveRepository();
  if (repository.toLowerCase() !== request.target.repository.toLowerCase()) {
    throw wrongErrand("The request's repository differs from the Errand remote.");
  }
  if (act === "push") return;
  const observation = await resolveChangeRequest({
    headRef: branch, headSha: request.target.headSha, baseRef, requireRemote: true,
  }, port);
  if (observation.state !== "open" || observation.candidate.number !== request.target.pullRequest) {
    throw wrongErrand(observation.state === "blocked" ? observation.detail
      : "The request does not name the Errand's current open pull request.");
  }
}

async function readErrandBaseTip({ cwd, exec }: Invocation, baseBranch: string, headSha: string) {
  const drift = await runBaseDrift({
    exec: (command, args, options) => exec(command, args, { ...options, cwd }), baseBranch, mode: "authoritative",
  });
  if (drift.verdict === "unavailable") {
    throw new ReviewOwnerSelectionError("invalid-input", drift.detail, { text: drift.continuation.terminalExplanation });
  }
  if (drift.verdict === "skipped" || drift.baseOid === null) throw wrongErrand("The remote base could not be observed.");
  if (drift.headOid !== headSha) throw wrongErrand("The Errand's head moved while observing the base.");
  return drift.baseOid;
}

function isOpenLook(look: ReviewClosure["blockers"][number]): look is OpenCodeLook {
  return look.kind === "code-read-pending" || look.kind === "findings-undisposed" || look.kind === "response-unperformed";
}

/** confirm an Errand's exact head from a local, tracking, or advertised branch ref */
export async function errandReviewBranchAtHead(exec: GitExec, branch: string, remote: string, headSha: string): Promise<boolean> {
  for (const ref of [`refs/remotes/${remote}/${branch}`, `refs/heads/${branch}`]) {
    try {
      const { stdout } = await exec("git", ["rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`]);
      if (stdout.trim() === headSha) return true;
    } catch {
      // either ref may be absent, and an exact local branch may be ahead of tracking
    }
  }
  const remoteRef = `refs/heads/${branch}`;
  const { stdout } = await exec("git", ["ls-remote", "--heads", remote, remoteRef]);
  return stdout.trim() === `${headSha}\t${remoteRef}`;
}

/**
 * read the look an Errand's merge would name first with review on: one still running at the exact head, or one from any
 * head whose findings or approved fixes wait. the merge drops a look still running at an earlier head, so it isn't named
 */
export async function readOpenErrandLook(input: Invocation & {
  target: { headSha: string; headRef: string }; remote?: string; repositoryId: string; owner?: OwnerIdentity;
  baseTipSha?: string;
}): Promise<OpenCodeLook | undefined> {
  if (input.owner === undefined || !input.store.capabilities.stateOffBranch) return undefined;
  const { settings } = await readConfigSettings(input.cwd);
  if (settings["branch.protection"] !== "full" || resolveConfiguredLanePolicy({ lane: "standard", settings }).sources.length === 0) {
    return undefined;
  }
  const { headSha, headRef } = input.target;
  const closure = await readReviewClosure({ ...input, owner: input.owner, readOnly: true,
    expectedHeadSha: headSha, readHead: () => Promise.resolve(headSha) });
  const open = closure.blockers.filter(isOpenLook).find(look => look.kind !== "code-read-pending" || look.headSha === headSha);
  const confirm = () => errandReviewBranchAtHead(input.exec, headRef, input.remote ?? "origin", headSha);
  if (open !== undefined && !await (input.reads?.withLiveObjects(confirm) ?? confirm())) {
    throw wrongErrand("The Errand identity's branch moved during review status composition.");
  }
  return open;
}

/** project the full Errand's reader after an exact comparison orders a later read */
export async function readErrandDifferenceRoute(input: Invocation & Pick<ReviewStatusPolicyJudgment,
  "sourceId" | "localCodeReaderUnavailable" | "ceilingOverride" | "additionalPassAuthorization"> & {
  comparison: NonNullable<ReviewClosure["comparison"]>; target: { repository: string; headRef: string; headSha: string };
  pullRequest: number; standardReview?: StandardReviewObligationProjection;
}): Promise<RoutedReviewObligation | undefined> {
  const { comparison } = input;
  if (!input.store.capabilities.stateOffBranch || (comparison.kind !== "difference" && comparison.kind !== "conflicted-reapplication")) {
    return undefined;
  }
  const { settings } = await readConfigSettings(input.cwd);
  if (settings["branch.protection"] !== "full") return undefined;
  const { sources, maxPasses } = resolveConfiguredLanePolicy({ lane: "standard", settings });
  if (sources.length === 0) return { state: "settled", detail: "Standard review is off.", comparison };
  const passes = await createReviewCompositionContext(input).family.ports.inFlight.nativeFacts?.readLaunchedPassProgress?.();
  const { target, pullRequest, standardReview } = input;
  const published = standardReview === undefined ? undefined : { scope: "errand" as const, passes, maxPasses, standardReview };
  const route = projectLaterReviewStatus({ ...input, target: { ...target, pullRequest }, published,
    sources, laterRead: "difference", route: { kind: "target", target } });
  return "reason" in route ? route : { ...route, comparison };
}

/** the Owner-approved merge of the Errand's exact head, with the method the merge-method resolver validates */
function errandMergeContinuation(input: { slug: string; claimId: string; branch: string; baseRef: string;
  target: Request["target"] }) {
  const { slug, claimId, branch, baseRef, target } = input;
  return reviewContinuation({ invariant: "Review is closed for the merge of this head.",
    correction: "With the Owner's approval, merge it", argv: ["arc", "errand", "merge", slug, "-", "--json"],
    stdin: { schemaVersion: 1, identity: { slug, claimId, branch, generation: `errand-v1/${slug}/${claimId}` },
      approvedTarget: { repository: target.repository, pullRequest: target.pullRequest, baseRef, headRef: branch,
        headSha: target.headSha }, lane: "reviewed" },
    supply: [{ path: ["mergeMethod"],
      detail: "The method and policyFingerprint that `arc review merge-method resolve` returns as validated." }] });
}

/**
 * the sources each code read waits for the pull request on, where the push does not wait for that read.
 *
 * the first read follows the selection the lane's own first pass does, the project's order or the request's explicit
 * choice. each later read has a local reader wherever one can run, and with none every read follows publication.
 */
function sourcesAfterPublication(request: Request, sources: readonly string[]): { first?: string[]; later?: string[] } {
  const { invocation, scopeSelection, localCodeReaderUnavailable } = request;
  const onPullRequest = (listed: readonly string[]) => listed.filter(source => REVIEW_SOURCE_CAPABILITIES[source]?.requiresPullRequest === true);
  const { sources: selected } = selectReviewSources({ sources, invocation });
  const hosted = onPullRequest(sources);
  const chosen = onPullRequest(selected);
  const first = chosen.length > 0 ? chosen : hosted;
  if (selectLaterReviewSource({ sources, hasPullRequest: true, localCodeReaderUnavailable }).kind === "hosted") return { first, later: hosted };
  const awaiting = sourceAwaitingPullRequest({ sources: selected, lane: "standard", scope: scopeSelection?.mode ?? "whole-target",
    pullRequest: null });
  return awaiting === undefined ? {} : { first };
}

/**
 * the lane's own next pass, where what an act waits for is another complete pass: the act's request alone would only
 * report the same obligation, so the lane is resolved for the pass and the act is rechecked after it.
 */
function lanePass(closure: ReviewClosure, request: Request) {
  const blocker = closure.blockers[0];
  const { codeBar } = closure;
  if (blocker?.kind !== "code-read-owed" || codeBar === undefined || codeBar.critical + codeBar.major === 0) return undefined;
  const { errandAct, ...lane } = request;
  void errandAct;
  return { continuation: resolveAgain(blocker.remedy, "Resolve the lane's next pass", lane),
    retry: resolveAgain("The lane's next pass has its result.", "Recheck the act", request) };
}

/** require the Errand's configured review in the requests that discharge its act */
export function requireErrandActReview(request: Request): Request {
  return request.standardReview.obligation !== "exempt" ? request
    : { ...request, standardReview: { ...request.standardReview, obligation: "required" } };
}

/** project the closure before a push or merge ask while leaving ordinary lane routing available */
export async function resolveErrandActClosure(input: Invocation, requested: Request, errandAct: Act) {
  const request = requireErrandActReview(requested);
  const [live, { branch, headSha }, { settings }] = await Promise.all([
    readLocalReviewLiveContext(input), readReviewLaunchHead(input), readConfigSettings(input.cwd),
  ]);
  const owner = corroborateLocalReviewOwner(input.workItem, live);
  const errand = live.errandRecord;
  if (owner === undefined || errand === undefined || errand.branch !== branch || settings["branch.protection"] !== "full") {
    throw wrongErrand("An Errand act requires an active stored claim on a full-protection branch.");
  }
  if (headSha !== request.target.headSha) throw new StaleReviewTargetError(request.target, headSha);

  const baseRef = settings["branch.base"];
  await checkActTarget(input, request, errandAct, branch, baseRef);
  const baseTipSha = await readErrandBaseTip(input, baseRef, headSha);
  const { sources } = resolveConfiguredLanePolicy({ lane: "standard", settings });
  const deferred = errandAct === "push" ? sourcesAfterPublication(request, sources) : {};
  const closure = await readActReviewClosure({
    ...input, owner, repositoryId: await input.projectId(), baseTipSha, expectedHeadSha: headSha,
    act: errandAct === "push" ? "publish" : "merge", expectsCodeRead: true,
    readsAfterPublication: { first: deferred.first !== undefined, later: deferred.later !== undefined },
    hasPullRequest: request.target.pullRequest !== null, localCodeReaderUnavailable: request.localCodeReaderUnavailable,
    subject: { lineage: { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: errand.claimId, headSha },
      headSha, subjectDigest: null },
  });
  const current = await readReviewLaunchHead(input);
  if (current.headSha !== headSha) throw new StaleReviewTargetError(request.target, current.headSha);
  if (current.branch !== branch) throw wrongErrand("The Errand's branch moved while reading review closure.");

  const facts = { schemaVersion: 1, mode: "review-resolve", diagnostics: [], errandAct, headSha, baseTipSha, closure,
    reviewTerms: projectReviewTerms(sources, request.standardReview, false) };
  const blocker = closure.blockers[0];
  if (blocker !== undefined) return {
    ...facts, state: "closure-open", nextAction: "finish-review", payload: { lane: "standard", consumedPass: false },
    ...closureStepWithReturn(closure, request, { sources, errand: true, launches: true }) ?? lanePass(closure, request)
      ?? { continuation: resolveAgain(blocker.remedy, "After addressing the obligation, recheck the act", request) },
  };
  if (errandAct !== "push") {
    return { ...facts, state: "act-ready", nextAction: "request-approval", continuation: errandMergeContinuation({
      slug: errand.slug, claimId: errand.claimId, branch, baseRef, target: request.target }) };
  }
  const comparison = closure.comparison?.kind ?? "none";
  const deferredSources = closure.owedOnPullRequest?.sources
    ?? (comparison === "carries" ? undefined : comparison === "none" ? deferred.first : deferred.later);
  return { ...facts, state: "act-ready", nextAction: "push", ...(deferredSources === undefined ? {} : { deferredSources }),
    continuation: changeRequestOpenContinuation("The push is ready at this head; the verb returns it before opening.",
      { headRef: branch, headSha, sources: deferredSources }, request) };
}

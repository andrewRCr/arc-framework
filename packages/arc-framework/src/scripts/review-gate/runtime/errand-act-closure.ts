/** read the review facts for the exact Errand act being proposed */
import type { z } from "zod";
import { runBaseDrift } from "../../../lib/git/base-distance.js";
import { readConfigSettings } from "../../../lib/config/status-reader.js";
import { ReviewOwnerSelectionError } from "../../../lib/store/kinds/review/errors.js";
import { spineRemedy } from "../../integration/spine-refusal.js";
import { resolveChangeRequest } from "../change-request.js";
import { createGhChangeRequestResolutionPort } from "../hosts/github/change-request.js";
import { resolveConfiguredLanePolicy } from "../policy/lane-policy-config.js";
import type { ErrandReviewActSchema, StandardReviewPolicyCommandRequestSchema } from "../policy/review-policy-driver.js";
import { REVIEW_SOURCE_CAPABILITIES } from "../policy/review-source-eligibility.js";
import { readLocalReviewLiveContext, corroborateLocalReviewOwner } from "../hosts/local/live-context.js";
import { readActReviewClosure } from "./review-closure.js";
import { readReviewLaunchHead } from "./review-launch-source.js";
import type { ReviewInvocationContext, ReviewInvocationInput } from "./invocation.js";
import { StaleReviewTargetError } from "./review-policy-remedy.js";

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

/** project the closure before a push or merge ask while leaving ordinary lane routing available */
export async function resolveErrandActClosure(input: Invocation, request: Request, errandAct: Act) {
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
  const expectsCodeRead = request.standardReview.obligation !== "exempt";
  const deferCodeReadToPullRequest = errandAct === "push" && expectsCodeRead && sources.length > 0
    && sources.every(source => REVIEW_SOURCE_CAPABILITIES[source]?.requiresPullRequest === true);
  const closure = await readActReviewClosure({
    ...input, owner, repositoryId: await input.projectId(), baseTipSha, expectedHeadSha: headSha,
    act: errandAct === "push" ? "publish" : "merge", expectsCodeRead, deferCodeReadToPullRequest,
    subject: { lineage: { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: errand.claimId, headSha },
      headSha, subjectDigest: null },
  });
  const current = await readReviewLaunchHead(input);
  if (current.headSha !== headSha) throw new StaleReviewTargetError(request.target, current.headSha);
  if (current.branch !== branch) throw wrongErrand("The Errand's branch moved while reading review closure.");

  const facts = { schemaVersion: 1, mode: "review-resolve", diagnostics: [], errandAct, headSha, baseTipSha, closure };
  const blocker = closure.blockers[0];
  if (blocker !== undefined) return {
    ...facts, state: "closure-open", nextAction: "finish-review", payload: { lane: "standard", consumedPass: false },
    continuation: spineRemedy(blocker.remedy, "After addressing the obligation, recheck the act",
      ["arc", "review", "resolve", "-"], request),
  };
  const deferredSources = errandAct === "push" ? closure.owedOnPullRequest?.sources
    ?? (deferCodeReadToPullRequest && closure.comparison?.kind !== "carries" ? [...sources] : undefined) : undefined;
  return { ...facts, state: "act-ready", nextAction: errandAct === "push" ? "push" : "request-approval",
    ...(deferredSources === undefined ? {} : { deferredSources }) };
}

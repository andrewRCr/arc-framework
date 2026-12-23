/** the commands a policy resolution names next, with their input */
import { z } from "zod";
import { continueResult, continuedResultSchema, reviewContinuation, type ReviewContinuation }
  from "./core/review-continuation.js";
import { LAUNCH_SUPPLY, LOCAL_PREPARE_ARGV } from "./core/review-local-continuations.js";
import { ReviewResolveCommandEnvelopeSchema } from "./review-resolve-envelope.js";
import type { StandardReviewPolicyCommandRequestSchema } from "./policy/review-policy-driver.js";
import { changeRequestOpenContinuation } from "./change-request.js";
import { readReviewLaunchHead } from "./runtime/review-launch-source.js";
import type { GitExec } from "../../lib/git/exec.js";

const RESOLVE_ARGV = ["arc", "review", "resolve", "-"] as const;
const HOSTED_REQUEST_ARGV = ["arc", "review", "hosted", "request", "-"] as const;

/**
 * a findings resolution restates an attempt whose own read already named its response, so the policy result holds
 * only the attempt and not the response source the next command takes
 */
export const RESOLVE_KEPT_STATES = ["findings"] as const;

type Request = z.infer<typeof StandardReviewPolicyCommandRequestSchema>;
type Result = z.infer<typeof ReviewResolveCommandEnvelopeSchema>;

function resolveAgain(invariant: string, correction: string, request: unknown): ReviewContinuation {
  return reviewContinuation({ invariant, correction, argv: RESOLVE_ARGV, stdin: request });
}

/** the lane judgments a resolve request carries into the local read's preparation */
function laneJudgment(request: Request) {
  const { scopeSelection, invocation, ceilingOverride, additionalPassAuthorization } = request;
  const judgment = {
    ...(scopeSelection === undefined ? {} : { scopeMode: scopeSelection.mode }),
    ...(invocation === undefined ? {} : { invocation }),
    ...(ceilingOverride === undefined ? {} : { ceilingOverride: {
      exhaustedPassCount: ceilingOverride.exhaustedPassCount, nextPass: ceilingOverride.nextPass,
      ...(ceilingOverride.decisionKey === undefined ? {} : { decisionKey: ceilingOverride.decisionKey }),
      ...(ceilingOverride.conditionalPassAuthorizationId === undefined ? {}
        : { conditionalPassAuthorizationId: ceilingOverride.conditionalPassAuthorizationId }) } }),
    ...(additionalPassAuthorization === undefined ? {} : { additionalPassAuthorization }),
  };
  return Object.keys(judgment).length === 0 ? {} : { policyJudgment: judgment };
}

function prepareRead(invariant: string, request: Request, extra: { path: string[]; detail: string }[] = []) {
  return reviewContinuation({ invariant, correction: "Prepare the local read", argv: LOCAL_PREPARE_ARGV,
    stdin: { schemaVersion: 1, ...laneJudgment(request) }, supply: [
      { path: ["evaluatorIdentity"], detail: "The identity of the evaluator the caller launches for the read." },
      { path: ["routingFacts"], detail: "The change set's routing judgments, as the review's entry was composed from." },
      LAUNCH_SUPPLY, ...extra,
    ] });
}

function hostedRequest(request: Request, result: Extract<Result, { state: "ready" }>): ReviewContinuation {
  const invariant = `The hosted read by ${result.payload.sourceId} is next.`;
  if ("action" in result && result.action !== undefined) {
    return reviewContinuation({ invariant, correction: "Request it", argv: HOSTED_REQUEST_ARGV, stdin: result.action });
  }
  const { invocation, ceilingOverride, additionalPassAuthorization } = request;
  return reviewContinuation({ invariant, correction: "Request it", argv: HOSTED_REQUEST_ARGV, stdin: {
    schemaVersion: 1, target: request.target, provider: result.payload.sourceId, coverage: result.payload.coverage ?? "complete",
    ...(invocation === undefined ? {} : { invocation }), ...(ceilingOverride === undefined ? {} : { ceilingOverride }),
    ...(additionalPassAuthorization === undefined ? {} : { additionalPassAuthorization }),
  } });
}

function nameAfterResolve(request: Request, result: Result): ReviewContinuation | undefined {
  switch (result.state) {
    case "stale-target": {
      const target = result.payload.currentTarget;
      return resolveAgain("The head moved after the request was composed.", "Resolve the current head", { ...request, target,
        ...(request.scopeSelection === undefined ? {} : { scopeSelection: { ...request.scopeSelection, target } }) });
    }
    case "approval-required":
      return resolveAgain("The lane's pass ceiling is reached; one more pass needs the Owner's approval.",
        "With the Owner's approval, resolve with the one-pass grant", { ...request, ceilingOverride: result.payload.consequence });
    case "chunk-pending": return prepareRead(`Chunks of pass ${result.payload.pass} remain to be read.`, request);
    case "coverage-required": return prepareRead("The next read's coverage is not yet chosen.", request,
      [{ path: ["coverageAdmission"], detail: "The coverage the Owner or author selects for the next read." }]);
    case "ready": return result.nextAction === "hosted-request" ? hostedRequest(request, result)
      : prepareRead(`The local read by ${result.payload.sourceId} is next.`, request);
    case "closure-open": return resolveAgain(result.closure.blockers[0]?.remedy ?? "The review at this head is not closed.",
      "After addressing the obligation, resolve again", request);
    // the handler names the change request's opening and the act closure names the act; the rest end or stay kept
    case "awaiting-change-request": case "act-ready": case "unavailable": case "blocked": case "owner-accepted": case "findings":
    case "no-op": case "invalid-override": case "pass-complete": return undefined;
  }
}

export const ReviewResolvePrintedEnvelopeSchema = continuedResultSchema(ReviewResolveCommandEnvelopeSchema,
  { kept: RESOLVE_KEPT_STATES });
export const continueAfterResolve = continueResult(ReviewResolveCommandEnvelopeSchema, nameAfterResolve);

const AwaitingChangeRequestSchema = z.looseObject({ state: z.literal("awaiting-change-request"),
  payload: z.looseObject({ waitingSources: z.array(z.string()).min(1) }) });

/** name the opening verb for the branch this checkout holds, which the policy driver does not know */
export async function withChangeRequestContinuation(result: unknown, request: Request,
  checkout: { cwd: string; exec: GitExec }): Promise<unknown> {
  const awaiting = AwaitingChangeRequestSchema.safeParse(result);
  if (!awaiting.success) return result;
  const { waitingSources } = awaiting.data.payload;
  const { branch } = await readReviewLaunchHead(checkout);
  return { ...awaiting.data, continuation: changeRequestOpenContinuation(
    `Review source ${waitingSources.join(", ")} reads only a pull request.`,
    { headRef: branch, headSha: request.target.headSha, sources: waitingSources }, request) };
}

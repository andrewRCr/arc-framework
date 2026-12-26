/** the commands a policy resolution names next, with their input */
import { z } from "zod";
import { continueResult, continuedResultSchema, reviewContinuation, type ReviewContinuation }
  from "./core/review-continuation.js";
import { LAUNCH_SUPPLY, LOCAL_PREPARE_ARGV } from "./core/review-local-continuations.js";
import { stopOfferRemedy } from "./core/review-stop-continuation.js";
import type { ReviewLaunchRequest } from "./core/review-launch-command-schema.js";
import type { ReviewClosure } from "./review-closure-schema.js";
import { ReviewResolveCommandEnvelopeSchema } from "./review-resolve-envelope.js";
import type { StandardReviewPolicyCommandRequestSchema } from "./policy/review-policy-driver.js";
import { laterReadRemedy, type LaterReviewSource } from "./policy/review-source-eligibility.js";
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

/** resolve the lane, or the act it names, again */
export function resolveAgain(invariant: string, correction: string, request: unknown): ReviewContinuation {
  return reviewContinuation({ invariant, correction, argv: RESOLVE_ARGV, stdin: request });
}

/** what the caller adds to any local read's preparation beside its launch */
export const PREPARE_SUPPLY = [
  { path: ["evaluatorIdentity"], detail: "The identity of the evaluator the caller launches for the read." },
  { path: ["routingFacts"], detail: "The change set's routing judgments, as the review's entry was composed from." },
];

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

function prepareRead(invariant: string, request: Request, extra: { path: string[]; detail: string }[] = [], members: object = {}) {
  return reviewContinuation({ invariant, correction: "Prepare the local read", argv: LOCAL_PREPARE_ARGV,
    stdin: { schemaVersion: 1, ...laneJudgment(request), ...members }, supply: [...PREPARE_SUPPLY, LAUNCH_SUPPLY, ...extra] });
}

/** what a lane's hosted request binds beyond its target: its vehicle, and whether a launch records the vehicle's reads */
export interface HostedLane { errand: boolean; launches: boolean }

/** the code-only follow-up that records a hosted Errand pass */
export function errandHostedLaunch({ scope, localCodeReaderUnavailable }: Pick<ReviewLaunchRequest, "scope" | "localCodeReaderUnavailable">):
ReviewLaunchRequest {
  return { schemaVersion: 1, purpose: "follow-up", marks: [],
    ...(scope === undefined ? {} : { scope }),
    ...(localCodeReaderUnavailable === undefined ? {} : { localCodeReaderUnavailable }) };
}

/** the Errand's own launch, or the author-supplied launch for a vehicle with criteria */
function hostedLaunch(request: Request, { errand, launches }: HostedLane) {
  if (!launches) return { stdin: {}, supply: [] };
  if (!errand) return { stdin: {}, supply: [LAUNCH_SUPPLY] };
  return { stdin: { launch: errandHostedLaunch({
    scope: request.scopeSelection?.mode, localCodeReaderUnavailable: request.localCodeReaderUnavailable,
  }) }, supply: [] };
}

/** request a provider's complete pass at the lane's target, under its own vehicle and launch */
function requestCompletePass(invariant: string, request: Request, provider: string, lane: HostedLane): ReviewContinuation {
  const { target, standardReview, ceilingOverride, additionalPassAuthorization } = request;
  const launch = hostedLaunch(request, lane);
  return reviewContinuation({ invariant, correction: "Request it", argv: HOSTED_REQUEST_ARGV, supply: launch.supply, stdin: {
    schemaVersion: 1, target, provider, coverage: "complete",
    ...(lane.errand ? { vehicle: { kind: "errand", standardReview } } : {}),
    ...(ceilingOverride === undefined ? {} : { ceilingOverride }),
    ...(additionalPassAuthorization === undefined ? {} : { additionalPassAuthorization }), ...launch.stdin,
  } });
}

/** the additional pass a closure holds, by the decision a stop names to release it */
function heldPass(closure: ReviewClosure) {
  // a pass approved before the hold existed names no reader, and no stop releases it by its key
  return closure.blockers.flatMap(blocker =>
    blocker.kind === "additional-pass-owed" && blocker.laterRead !== undefined ? [{ ...blocker, laterRead: blocker.laterRead }] : [])[0];
}

/** offer the stop with everything it would settle here: each fix whose read is owed, and the held pass */
export function closureStopTerms(closure: ReviewClosure, detail: string): ReviewContinuation {
  const fixes = closure.blockers.flatMap(blocker => blocker.kind !== "code-fix-read-owed" || blocker.findingIds === undefined ? []
    : [{ dispositionSetId: blocker.dispositionSetId, findingIds: blocker.findingIds }]);
  return stopOfferRemedy(detail, { fixes, heldPass: heldPass(closure)?.decisionKey });
}

/** offer the accepted stop that is the only exit of a closure whose first obligation no reader can run */
export function closureStopOffer(closure: ReviewClosure): ReviewContinuation | undefined {
  const blocker = closure.blockers[0];
  if (blocker === undefined) return undefined;
  const unreadable = blocker.kind === "code-reader-unavailable"
    || ("laterRead" in blocker && blocker.laterRead?.kind === "accepted-stop");
  return unreadable ? closureStopTerms(closure, blocker.remedy) : undefined;
}

/**
 * the command that runs what an open closure owes first, where the lane's request holds enough to name it.
 *
 * an obligation no reader can run is offered as a stop, and a held pass is run whole by the reader that can. A pass
 * only a pull request can run is named once one is open. Running either concludes nothing by itself, so the result
 * keeps the lane's own recheck as its return.
 *
 * @param closure - The open closure.
 * @param request - The lane request it answered.
 * @param lane - The configured sources in their order, the vehicle, and whether launches record its reads.
 */
export function closureStep(closure: ReviewClosure, request: Request,
  lane: HostedLane & { sources: readonly string[] }): ReviewContinuation | undefined {
  const stop = closureStopOffer(closure);
  if (stop !== undefined) return stop;
  const held = heldPass(closure);
  if (held === undefined || closure.blockers[0]?.kind !== "additional-pass-owed") return undefined;
  const { remedy, laterRead } = held;
  if (laterRead.kind === "local") return prepareRead(remedy, request, [], { coverageAdmission: { requestedCoverage: "complete" } });
  const provider = laterRead.kind !== "hosted" || request.target.pullRequest === null ? undefined
    : lane.sources.find(source => laterRead.sources.some(hosted => hosted === source));
  return provider === undefined ? undefined : requestCompletePass(remedy, request, provider, lane);
}

/** an open closure's step, with the recheck to return through once it has run; nothing where no command takes it */
export function closureStepWithReturn(closure: ReviewClosure, request: Request, lane: HostedLane & { sources: readonly string[] }):
{ continuation: ReviewContinuation; retry: ReviewContinuation } | undefined {
  const continuation = closureStep(closure, request, lane);
  return continuation === undefined ? undefined : { continuation,
    retry: resolveAgain("The obligation this closure reported first has its result.", "Recheck what is still owed", request) };
}

/**
 * the stop that is a later read's only exit, with the recheck its acceptance returns to; nothing where a reader can run it.
 *
 * a read owed after a fix or a base merge is routed before the closure is reported, so its result ends the lane there.
 */
export function unreadableLaterRead(closure: ReviewClosure, request: Request, laterRead: LaterReviewSource):
{ continuation: ReviewContinuation; retry: ReviewContinuation } | undefined {
  return laterRead.kind !== "accepted-stop" ? undefined : { continuation: closureStopTerms(closure, laterReadRemedy(laterRead)),
    retry: resolveAgain("The stop is accepted at this head, or a reader can run again.", "Recheck what is still owed", request) };
}

const HostedReadySchema = z.looseObject({ state: z.literal("ready"), nextAction: z.literal("hosted-request"),
  payload: z.looseObject({ sourceId: z.string().min(1), coverage: z.literal("complete").optional() }) });

/**
 * name an Errand's hosted request under its own vehicle and with the launch its result is recorded by.
 *
 * the policy proves the vehicle only for a first pass and knows no launch, so the command, which knows both, names
 * every complete pass's request the same way. An unproven vehicle, an Errand whose reads no launch records and a pass
 * narrowed to a fix keep the request the policy names.
 */
export async function withErrandHostedRequest(result: unknown, request: Request, readLane: () => Promise<HostedLane>): Promise<unknown> {
  const ready = HostedReadySchema.safeParse(result);
  if (!ready.success) return result;
  const lane = await readLane();
  if (!lane.errand || !lane.launches) return result;
  const { sourceId } = ready.data.payload;
  return { ...ready.data, continuation: requestCompletePass(`The hosted read by ${sourceId} is next.`, request, sourceId, lane) };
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

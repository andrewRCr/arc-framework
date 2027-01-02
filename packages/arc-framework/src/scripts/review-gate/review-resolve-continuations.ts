/** the commands a policy resolution names next, with their input */
import { z } from "zod";
import { continueResult, continuedResultSchema, reviewContinuation, type ReviewContinuation }
  from "./core/review-continuation.js";
import { LAUNCH_SUPPLY, LOCAL_PREPARE_ARGV } from "./core/review-local-continuations.js";
import { stopOfferRemedy } from "./core/review-stop-continuation.js";
import { ReviewStopRequestSchema } from "./core/review-stop-command-schema.js";
import type { ReviewFixRound } from "./core/review-fix-round.js";
import { composeHostedRequest, HostedRequestInputSchema, type HostedRequestCommandInput } from "./runtime/hosted-request-input.js";
import type { ReviewClosure } from "./review-closure-schema.js";
import { ReviewResolveCommandEnvelopeSchema } from "./review-resolve-envelope.js";
import type { StandardReviewPolicyCommandRequestSchema } from "./policy/review-policy-driver.js";
import { projectReviewAdditionalPassJudgment } from "./policy/review-additional-pass.js";
import { laterReadRemedy, type LaterReviewSource } from "./policy/review-source-eligibility.js";
import { changeRequestOpenContinuation } from "./change-request.js";
import { readReviewLaunchHead } from "./runtime/review-launch-source.js";
import { HostedProviderIdSchema, type HostedProviderId } from "./hosted/request.js";
import { firstAdmissibleHostedSource, type hostedReservationAttemptsForTarget } from "./policy/hosted-reservation-admission.js";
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
type AdditionalPassJudgment = ReturnType<typeof projectReviewAdditionalPassJudgment>;

/** resolve the lane, or the act it names, again */
export function resolveAgain(invariant: string, correction: string, request: unknown): ReviewContinuation {
  return reviewContinuation({ invariant, correction, argv: RESOLVE_ARGV, stdin: request });
}

/** what the caller adds to any local read's preparation beside its launch */
export const PREPARE_SUPPLY = [
  { path: ["evaluatorIdentity"], detail: "The identity of the evaluator the caller launches for the read." },
  { path: ["routingFacts"], detail: "The change set's routing judgments, as the review's entry was composed from." },
];

/** keep the invocation only when it selects the local reader */
export function localReadInvocation(invocation: Request["invocation"]): Request["invocation"] {
  return invocation?.sourceId === "delegated-agent" ? invocation : undefined;
}

/** the lane judgments a resolve request carries into the local read's preparation */
function laneJudgment(request: Request, held?: AdditionalPassJudgment) {
  const { scopeSelection, ceilingOverride, additionalPassAuthorization } = request;
  const invocation = localReadInvocation(request.invocation);
  const additional = held ?? (additionalPassAuthorization && projectReviewAdditionalPassJudgment(additionalPassAuthorization));
  const judgment = {
    ...(scopeSelection === undefined ? {} : { scopeMode: scopeSelection.mode }),
    ...(invocation === undefined ? {} : { invocation }),
    ...(ceilingOverride === undefined ? {} : { ceilingOverride: {
      exhaustedPassCount: ceilingOverride.exhaustedPassCount, nextPass: ceilingOverride.nextPass,
      ...(ceilingOverride.decisionKey === undefined ? {} : { decisionKey: ceilingOverride.decisionKey }),
      ...(ceilingOverride.conditionalPassAuthorizationId === undefined ? {}
        : { conditionalPassAuthorizationId: ceilingOverride.conditionalPassAuthorizationId }) } }),
    ...(additional === undefined ? {} : { additionalPassAuthorization: additional }),
  };
  return Object.keys(judgment).length === 0 ? {} : { policyJudgment: judgment };
}

function prepareRead(invariant: string, request: Request, extra: { path: string[]; detail: string }[] = [], members: object = {},
  held?: AdditionalPassJudgment) {
  return reviewContinuation({ invariant, correction: "Prepare the local read", argv: LOCAL_PREPARE_ARGV,
    stdin: { schemaVersion: 1, ...laneJudgment(request, held), ...members }, supply: [...PREPARE_SUPPLY, LAUNCH_SUPPLY, ...extra] });
}

/** what the lane can bind about the vehicle and the choices the next launch carries */
export interface HostedLane {
  errand: boolean;
  launches: boolean;
  sources?: readonly string[];
  wholeTarget?: boolean;
  reservation?: { sources: readonly string[]; attempts: ReturnType<typeof hostedReservationAttemptsForTarget> };
}

function requestCompletePass(invariant: string, request: Request & { target: HostedRequestCommandInput["target"] },
  provider: HostedProviderId, lane: HostedLane, action?: HostedRequestCommandInput): ReviewContinuation {
  const { target, standardReview, ceilingOverride, additionalPassAuthorization, localCodeReaderUnavailable } = request;
  const vehicle = action?.vehicle;
  const errandReview = lane.errand ? standardReview : undefined;
  const chosen = lane.errand || vehicle?.kind === "errand" ? undefined : action?.invocation ?? request.invocation;
  const invocation = chosen?.sourceId === provider ? chosen : undefined;
  return reviewContinuation({ invariant, correction: "Request it", argv: HOSTED_REQUEST_ARGV,
    ...composeHostedRequest({ target, provider, vehicle, errandReview, invocation, ceilingOverride, additionalPassAuthorization },
      { launch: lane.launches, sources: lane.sources, wholeTarget: lane.wholeTarget, localCodeReaderUnavailable }) });
}

/** the additional pass a closure holds, by the decision a stop names to release it */
function heldPass(closure: ReviewClosure) {
  // a pass approved before the hold existed names no reader, and no stop releases it by its key
  return closure.blockers.flatMap(blocker =>
    blocker.kind === "additional-pass-owed" && blocker.laterRead !== undefined ? [{ ...blocker, laterRead: blocker.laterRead }] : [])[0];
}

/** offer the stop with everything it would settle here: each fix whose read is owed, and the held pass */
export function closureStopTerms(closure: ReviewClosure, detail: string, criteria?: ReviewFixRound["criteria"]): ReviewContinuation {
  const fixes = closure.blockers.flatMap(blocker => blocker.kind !== "code-fix-read-owed" || blocker.findingIds === undefined ? []
    : [{ dispositionSetId: blocker.dispositionSetId, findingIds: blocker.findingIds }]);
  const stop = stopOfferRemedy(detail, { fixes, heldPass: heldPass(closure)?.decisionKey });
  if (criteria === undefined) return stop;
  const request = ReviewStopRequestSchema.options[0].parse(stop.stdin);
  return { ...stop, stdin: { ...request, terms: { withdrawals: [], ...request.terms,
    fixes: [...request.terms?.fixes ?? [], { kind: "criteria", ...criteria }] } } };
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
  if (laterRead.kind === "local") {
    return prepareRead(remedy, request, [], { coverageAdmission: { requestedCoverage: "complete" } }, held.localAuthorization);
  }
  if (laterRead.kind !== "hosted" || request.target.pullRequest === null) return undefined;
  const hosted = (lane.reservation?.sources ?? lane.sources).flatMap(source => laterRead.sources.filter(reader => reader === source));
  const next = hosted.find(source => source === request.invocation?.sourceId)
    ?? firstAdmissibleHostedSource({ sources: hosted }, lane.reservation?.attempts ?? []);
  const provider = hosted.find(source => source === next);
  const target = { ...request.target, pullRequest: request.target.pullRequest };
  return provider === undefined ? undefined : requestCompletePass(remedy, { ...request, target }, provider, lane);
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
  action: HostedRequestInputSchema.optional(),
  payload: z.looseObject({ sourceId: z.string().min(1), coverage: z.literal("complete").optional() }) });

/**
 * name a complete hosted request with the vehicle and launch that records its result; the resolve chose its reviewer on
 * the session's reader judgment, so the step carries that judgment and never asks for it
 */
export async function withHostedRequest(result: unknown, request: Request, readLane: () => Promise<HostedLane>): Promise<unknown> {
  const ready = HostedReadySchema.safeParse(result);
  if (!ready.success || request.target.pullRequest === null) return result;
  const provider = HostedProviderIdSchema.safeParse(ready.data.payload.sourceId);
  if (!provider.success) return result;
  const lane = { ...await readLane(), sources: undefined };
  if (!lane.launches || ready.data.action?.vehicle?.kind === "delivery-member") return result;
  const target = { ...request.target, pullRequest: request.target.pullRequest };
  const continuation = requestCompletePass(`The hosted read by ${provider.data} is next.`, { ...request, target },
    provider.data, lane, ready.data.action);
  return { ...ready.data, action: continuation.stdin, continuation };
}

function hostedRequest(request: Request, result: Extract<Result, { state: "ready" }>): ReviewContinuation | undefined {
  const invariant = `The hosted read by ${result.payload.sourceId} is next.`;
  if ("action" in result && result.action !== undefined) {
    return reviewContinuation({ invariant, correction: "Request it", argv: HOSTED_REQUEST_ARGV, stdin: result.action });
  }
  const provider = HostedProviderIdSchema.safeParse(result.payload.sourceId);
  if (!provider.success || request.target.pullRequest === null) return undefined;
  const target = { ...request.target, pullRequest: request.target.pullRequest };
  return requestCompletePass(invariant, { ...request, target }, provider.data, { launches: false, errand: false });
}

/** the look a closed review goes by, where nothing at this head owes another */
export function settledLook(closure: ReviewClosure | undefined): string | undefined {
  return closure?.blockers.length === 0 ? closure.creditedLook?.producerId : undefined;
}

/**
 * the grant a pass past the ceiling waits for. where the review owes nothing, a stopped run's pass is one the Owner adds, and only
 * the choice review holds for the next look makes it: the ceiling's own grant is refused once the lane is complete
 */
function nameCeilingGrant(request: Request, { payload: { consequence }, ...result }: Extract<Result, { state: "approval-required" }>): ReviewContinuation {
  const { exhaustedPassCount, nextPass } = consequence;
  const producerId = result.breakOut?.unowedAfter;
  return reviewContinuation({ invariant: "The lane has reached its pass ceiling and awaits the Owner's decision.",
    correction: "After the Owner approves, resolve again", argv: RESOLVE_ARGV,
    stdin: { ...request, ceilingOverride: undefined }, awaits: "owner-decision",
    supply: [producerId === undefined ? { path: ["ceilingOverride"], detail: "The Owner-approved grant with the carried target and lane, "
      + `exhaustedPassCount ${exhaustedPassCount}, and nextPass ${nextPass}.` }
      : additionalPassSupply(producerId, exhaustedPassCount, nextPass)] });
}

function additionalPassSupply(producerId: string, completedPasses: number, nextPass: number) {
  return { path: ["additionalPassAuthorization"], detail: "The Owner's choice with the carried target and lane, "
    + `completedPasses ${completedPasses}, nextPass ${nextPass}, and basis ${JSON.stringify({ kind: "producer", producerId })}.` };
}

/** the choice that a run's unowed pass waits for under its cap, which review then holds for the next look. a look launched without it would be one nobody chose */
function nameChosenPass(request: Request, { payload: { pass }, ...result }: Extract<Result, { state: "ready" }>): ReviewContinuation | undefined {
  const producerId = result.breakOut?.unowedAfter;
  return producerId === undefined ? undefined : reviewContinuation({ invariant: "The review policy owes no other complete pass at this head, so this one awaits the Owner's choice.",
    correction: "After the Owner approves, resolve again", argv: RESOLVE_ARGV, stdin: request, awaits: "owner-decision", supply: [additionalPassSupply(producerId, pass - 1, pass)] });
}

function nameAfterResolve(request: Request, result: Result): ReviewContinuation | undefined {
  switch (result.state) {
    case "stale-target": {
      const target = result.payload.currentTarget;
      const invariant = "The head moved after the request was composed.";
      if (request.scopeSelection === undefined) return resolveAgain(invariant, "Resolve the current head", { ...request, target });
      return reviewContinuation({ invariant, correction: "Size the current head, then resolve it", argv: RESOLVE_ARGV,
        stdin: { ...request, target, scopeSelection: undefined },
        supply: [{ path: ["scopeSelection"], detail: "Use arc review changeset resolve to size the current head, "
          + "then supply the scope selection bound to that head." }] });
    }
    case "approval-required": return nameCeilingGrant(request, result);
    case "chunk-pending": return prepareRead(`Chunks of pass ${result.payload.pass} remain to be read.`, request);
    case "coverage-required": return prepareRead("The next read's coverage is not yet chosen.", request,
      [{ path: ["coverageAdmission"], detail: "The coverage the Owner or author selects for the next read." }]);
    case "ready": return nameChosenPass(request, result) ?? (result.nextAction === "hosted-request" ? hostedRequest(request, result)
      : prepareRead(`The local read by ${result.payload.sourceId} is next.`, request));
    case "closure-open": return resolveAgain(result.closure.blockers[0]?.remedy ?? "The review at this head is not closed.",
      "After addressing the obligation, resolve again", request);
    // the handler names the change request's opening and the act closure names what its act does next; the rest end or stay kept
    case "awaiting-change-request": case "act-ready": case "merge-not-ready": case "unavailable": case "blocked": case "owner-accepted": case "findings":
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

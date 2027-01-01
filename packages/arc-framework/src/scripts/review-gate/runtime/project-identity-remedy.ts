/** Preserve native refusal repair guidance at review command boundaries. */
import type { z } from "zod";
import type { ProjectIdentityError } from "../../../lib/store/project-identity.js";
import { nativeRefusalReport } from "../../../lib/store/native-refusal.js";
import type { Remedy } from "../../../lib/store/refusal.js";
import { spineRemedy, type SpineRemedy } from "../../integration/spine-refusal.js";
import { reviewContinuation, type ReviewContinuation } from "../core/review-continuation.js";
import { ReviewCommandModeSchema, type ReviewCommandMode } from "../core/review-command-envelope.js";
import { ReviewRunRefusalError } from "./review-act.js";
import { composeHostedRequest, HostedLaunchRepairError, HostedRequestInputSchema, HostedWholeTargetRequiredError } from "./hosted-request-input.js";

// Pre-publication takes its work unit as an operand, not a request, and supplies its own retry.
const COMMAND_PATHS: Record<Exclude<ReviewCommandMode, "review-pre-publication">, readonly string[]> = {
  "review-readiness": ["readiness"],
  "review-lane-read": ["lane", "read"],
  "review-adversarial-record": ["adversarial", "record"],
  "review-resolve": ["resolve"],
  "review-chunking-resolve": ["changeset", "resolve"],
  "review-launch": ["launch"],
  "review-stop": ["stop"],
  "review-local-prepare": ["local", "prepare"],
  "review-local-attest": ["local", "attest"],
  "review-local-cancel": ["local", "cancel"],
  "review-respond": ["respond"],
  "review-report": ["report"],
  "review-reduce": ["reduce"],
  "review-local-resume": ["local", "resume"],
  "review-hosted-request": ["hosted", "request"],
  "review-hosted-await": ["hosted", "await"],
  "review-hosted-settle": ["hosted", "settle"],
  "review-hosted-dismiss": ["hosted", "dismiss"],
  "review-terminus-accept": ["terminus", "accept"],
};

/** Keep a failure's own command when present; otherwise retain the caller's exact retry input. */
export function reviewFailureSpineRemedy(reason: string, remedy: Remedy, retryArgv: readonly string[],
  submittedRequest?: unknown): SpineRemedy {
  const argv = remedy.argv ?? retryArgv;
  return spineRemedy(reason, remedy.text, argv, argv.at(-1) === "-" ? submittedRequest : undefined);
}

/** Keep the port's command when present; otherwise retain the caller's exact retry input. */
export function projectIdentitySpineRemedy(error: ProjectIdentityError, retryArgv: readonly string[],
  submittedRequest?: unknown): SpineRemedy {
  return reviewFailureSpineRemedy(error.failure.reason, error.failure.remedy, retryArgv, submittedRequest);
}

/** The review command's own request-bearing retry, absent for pre-publication. */
export function reviewRequestRetryArgv(mode: ReviewCommandMode): readonly string[] | undefined {
  return mode === "review-pre-publication" ? undefined : ["arc", "review", ...COMMAND_PATHS[mode], "-"];
}

/**
 * Build a review command's request-bearing retry for a native typed refusal: a project-identity failure, a work-item
 * selection refusal, or an off-branch store's refusal. A refusal by the change's own run keeps its boundary instead.
 * Other failures and other command families get none.
 */
export function reviewFailureRequestRemedy(mode: string, error: unknown, submittedRequest?: unknown): SpineRemedy | undefined {
  // the run is asked about at its boundary, whichever review command it stopped
  if (error instanceof ReviewRunRefusalError) return error.remedy;
  if (mode === "review-hosted-request" && error instanceof HostedLaunchRepairError) {
    const parsed = HostedRequestInputSchema.safeParse(submittedRequest);
    if (parsed.success) return repairHostedRequest(error, parsed.data);
  }
  const report = nativeRefusalReport(error);
  const parsed = ReviewCommandModeSchema.safeParse(mode);
  const argv = parsed.success ? reviewRequestRetryArgv(parsed.data) : undefined;
  return report === null || argv === undefined ? undefined
    : reviewFailureSpineRemedy(report.condition, report.remedy, argv, submittedRequest);
}

// a refusal retains the request and names only the launch members the session needs to supply
function repairHostedRequest(error: HostedLaunchRepairError,
  request: z.infer<typeof HostedRequestInputSchema>): ReviewContinuation {
  const { target, provider, vehicle, invocation, ceilingOverride, additionalPassAuthorization } = request;
  const basis = { target, provider, vehicle, invocation, ceilingOverride, additionalPassAuthorization };
  const { problem, launch, sources } = error;
  const needsScope = problem instanceof HostedWholeTargetRequiredError;
  const retry = composeHostedRequest(basis, { sources, launch: needsScope ? { ...launch, scope: undefined } : launch });
  const scope = needsScope ? [{ path: ["launch", "scope"], detail: `The session's whole-target choice, "whole-target".` }] : [];
  const marks = !needsScope || problem.marksRequired ? [
    { path: ["launch", "sizedAt"], detail: "The sizedAt binding `arc review changeset resolve` with forLaunch returns at this head." },
    { path: ["launch", "marks"], detail: "The author's marks for every current criterion, the changed ones re-marked." },
  ] : [];
  const correction = needsScope ? 'Choose "whole-target" and resubmit the request'
    : "Size the head with `arc review changeset resolve` for a launch, re-mark the criteria, then resubmit the request";
  return reviewContinuation({ invariant: error.condition, correction, argv: ["arc", "review", "hosted", "request", "-"],
    stdin: retry.stdin, supply: [...scope, ...marks, ...retry.supply] });
}

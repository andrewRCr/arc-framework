/** stop an Errand's run where review's own answer asks for a person, and give that answer the whole ask */
import { readConfigSettings } from "../../../lib/config/status-reader.js";
import type { RunFinding } from "../../integration/run-step.js";
import type { ReviewBreakOut } from "../core/run-fields.js";
import { ReviewDriverAdmissionError } from "../policy/review-execution-admission.js";
import { REVIEW_SOURCE_CAPABILITIES } from "../policy/review-source-eligibility.js";
import { isSafeUnavailable } from "../policy/review-policy-attempt.js";
import type { StandardReviewPolicyCommandRequestSchema } from "../policy/review-policy-driver.js";
import { ReviewClosureSchema } from "../review-closure-schema.js";
import { closureStopOffer, settledLook } from "../review-resolve-continuations.js";
import type { ReviewCommandReads } from "./command-reads.js";
import { readOwedCompletePass } from "./owed-complete-pass.js";
import { checkReview } from "./review-act.js";
import { additionalPassCommand } from "./response-report.js";
import { HostedReviewAdmissionError } from "./review-policy-remedy.js";
import { capPasses, readCommandRun, type ReviewRun } from "./review-run.js";
import { logBreakOut } from "./run-step-log.js";
import { z } from "zod";

type Request = z.infer<typeof StandardReviewPolicyCommandRequestSchema>;
/** what stops the run, with the look that an unowed pass would follow where the stop is for one */
type Finding = RunFinding & Pick<ReviewBreakOut, "unowedAfter">;

const Messages = z.array(z.looseObject({ message: z.string() }));
const Budget = z.looseObject({ completePasses: z.number(), ceiling: z.number() });
/** the members of a resolution that decide whether it asks for a person */
const ResolutionSchema = z.looseObject({ state: z.string(), diagnostics: Messages, passBudget: Budget.optional().catch(undefined),
  deferredSources: z.array(z.string()).optional().catch(undefined), closure: ReviewClosureSchema.loose().optional().catch(undefined),
  reviewTerms: z.looseObject({ sources: z.array(z.string()) }).optional().catch(undefined),
  payload: z.looseObject({ waitingSources: z.array(z.string()).optional(), coverage: z.string().optional(), ceilingOverrideApplied: z.boolean().optional() }).optional().catch(undefined) });
type Resolution = z.infer<typeof ResolutionSchema>;
/** a local read's answer that no reader here can run it. one that only a hosted source can make has that source to go to */
const UnpreparedSchema = z.looseObject({ state: z.literal("unavailable"), diagnostics: Messages,
  payload: z.looseObject({ laterRead: z.looseObject({ kind: z.string() }).optional() }).optional() });

/** a recorded fix whose next look waits on a person: for a pass past the cap, or because its reader can't run */
const RecordedFixSchema = z.looseObject({ state: z.enum(["errand-advanced", "errand-current"]), payload: z.looseObject({ fixHeadSha: z.string() }),
  continuation: z.looseObject({ invariant: z.string(), argv: z.array(z.string()), awaits: z.string().optional() }), retry: z.looseObject({ choiceCondition: z.string().optional() }).optional() });

const isLocal = (source: string) => REVIEW_SOURCE_CAPABILITIES[source]?.nextAction === "local-prepare";

/**
 * stop the run where a resolution asks for a person: a pass past the cap or one that the policy doesn't owe, a source that
 * can't be used or whose outcome isn't known, or a change that would be published before the review its local reader was to make
 * @returns the resolution, with the stop's ask where it made one
 */
export async function breakOutOfResolve(reads: ReviewCommandReads, request: Request, result: unknown): Promise<unknown> {
  const parsed = ResolutionSchema.safeParse(result);
  // an act's own answer stopped the run already
  if (typeof result === "object" && result !== null && "breakOut" in result) return result;
  const finding = parsed.success ? await findInResolution(reads, parsed.data, request) : undefined;
  return finding === undefined ? result : await attachBreakOut(reads, finding, result);
}

/** stop the run where no reader can make the local read that was asked for */
export async function breakOutOfPrepare(reads: ReviewCommandReads, result: unknown): Promise<unknown> {
  const parsed = UnpreparedSchema.safeParse(result);
  if (!parsed.success || parsed.data.payload?.laterRead?.kind === "hosted") return result;
  return attachBreakOut(reads, unusable("this head", parsed.data.diagnostics), result);
}

/** stop the run where a recorded fix has a next look that a person has to decide */
export async function breakOutOfResponse(reads: ReviewCommandReads, result: unknown): Promise<unknown> {
  const parsed = RecordedFixSchema.safeParse(result);
  if (!parsed.success) return result;
  const { payload: { fixHeadSha }, continuation: { argv, awaits, invariant }, retry } = parsed.data;
  if (argv[2] === "resolve" && awaits === "owner-decision") return attachBreakOut(reads, pastCap(fixHeadSha, await readCap(await readCommandRun(reads))), result);
  if (argv[2] !== "stop") return result;
  const finding = unusable(fixHeadSha, [{ message: invariant }]);
  return attachBreakOut(reads, retry?.choiceCondition === undefined ? finding
    : { ...finding, recommendation: "Have the fix read on the pull request instead, which takes a complete pass. On your yes the session runs the step that is kept beside the stop." }, result);
}

/** stop the run where a look was refused for want of a person's word, and raise the refusal again with the stop's ask */
export async function breakOutOfRefusal(reads: ReviewCommandReads, error: unknown): Promise<never> {
  const admission = error instanceof HostedReviewAdmissionError ? error.admission : error;
  const run = admission instanceof ReviewDriverAdmissionError ? await readCommandRun(reads) : null;
  const finding = run === null || !(admission instanceof ReviewDriverAdmissionError) ? undefined : findInRefusal(admission, await readCap(run));
  if (run !== null && finding !== undefined) (admission as ReviewDriverAdmissionError).breakOut = await stopRun(run, finding);
  throw error;
}

async function attachBreakOut(reads: ReviewCommandReads, finding: Finding, result: unknown): Promise<unknown> {
  const run = await readCommandRun(reads);
  return run === null ? result : { ...result as object, breakOut: await stopRun(run, finding) };
}

/** log the stop, unless one already waits. the check finds that one, and refuses before a second is written */
async function stopRun(run: ReviewRun & { readonly generation: string }, finding: Finding): Promise<ReviewBreakOut> {
  await checkReview(run.input, run.generation);
  const stop = await logBreakOut(run, finding);
  return finding.unowedAfter === undefined ? stop : { ...stop, unowedAfter: finding.unowedAfter };
}

/** how many complete passes the run may spend, where the answer that stopped it doesn't say */
async function readCap(run: ReviewRun | null): Promise<number | undefined> {
  return run === null ? undefined : capPasses(Number((await readConfigSettings(run.input.checkoutRoot)).settings["review.standard_max_passes"]), run);
}

async function findInResolution(reads: ReviewCommandReads, result: Resolution, request: Request): Promise<Finding | undefined> {
  const { headSha, pullRequest } = request.target;
  switch (result.state) {
    case "approval-required": {
      const { ceiling, completePasses } = result.passBudget ?? {}, after = await readUnowedBasis(reads, result.closure, headSha);
      return after === undefined ? pastCap(headSha, ceiling, completePasses)
        : notOwed(`The review policy owes no other complete pass at ${headSha}, and one more would be past this run's cap. ${describeCap(ceiling, completePasses)}`, pullRequest !== null, after);
    }
    case "ready": return findUnowed(reads, result, request);
    case "unavailable": return unusable(headSha, result.diagnostics);
    case "blocked": return unknown(headSha, result.diagnostics);
    case "closure-open": return result.closure === undefined || closureStopOffer(result.closure) === undefined ? undefined
      : unusable(headSha, [{ message: result.closure.blockers[0]?.remedy ?? "No configured reader can run the read it owes." }]);
    case "awaiting-change-request": return publishedFirst(result, request, result.payload?.waitingSources);
    case "act-ready": return publishedFirst(result, request, result.deferredSources);
    default: return undefined;
  }
}

/**
 * a complete pass that the lane offers where its last look has settled. a look that a fix or a moved base owes leaves the
 * review unsettled, and a pass that the person chose, or that the last one's findings call for, is one the run may make
 */
async function findUnowed(reads: ReviewCommandReads, { closure, payload }: Resolution, request: Request): Promise<Finding | undefined> {
  const { target: { headSha, pullRequest }, additionalPassAuthorization, ceilingOverride } = request;
  const chosen = additionalPassAuthorization !== undefined || ceilingOverride !== undefined || payload?.ceilingOverrideApplied === true;
  if (chosen || payload?.coverage !== "complete" || closure?.owedOnPullRequest !== undefined) return undefined;
  const after = await readUnowedBasis(reads, closure, headSha);
  return after === undefined ? undefined : notOwed(`The review policy owes no other complete pass at ${headSha}, and the lane offers one more.`, pullRequest !== null, after);
}

/** the settled look that one more complete pass would follow, or nothing where the policy owes that pass, as it does after a major finding's fix */
async function readUnowedBasis(reads: ReviewCommandReads, closure: Resolution["closure"], headSha: string): Promise<string | undefined> {
  const look = settledLook(closure), run = look === undefined ? null : await readCommandRun(reads);
  if (closure === undefined || run === null) return undefined;
  const { store, input: { owner, checkoutRoot: cwd } } = run;
  return await readOwedCompletePass({ cwd, store, owner, closure, headSha }) === undefined ? look : undefined;
}

function findInRefusal({ state, diagnostics, request }: ReviewDriverAdmissionError, cap: number | undefined): Finding | undefined {
  const head = request?.target.headSha ?? "this head";
  if (state === "approval-required") return pastCap(head, cap);
  if (state === "unavailable") return unusable(head, diagnostics);
  if (state === "blocked") return unknown(head, diagnostics);
  return state !== "pass-complete" && state !== "owner-accepted" ? undefined
    : notOwed(`Another complete review pass was asked for at ${head}, where the review policy owes none.`, request?.target.pullRequest != null);
}

function pastCap(head: string, cap: number | undefined, spent?: number): Finding {
  return { found: `The next complete review pass, at ${head}, is past this run's cap. ${describeCap(cap, spent)}`,
    recommendation: "Make that one pass. On your yes the session stores your choice with arc review resolve, with ceilingOverride in the request." };
}

/** a pass that only the person's choice makes, which review then holds for the next look, in whichever session that is */
function notOwed(found: string, published: boolean, after?: string): Finding {
  return { found, ...after === undefined ? {} : { unowedAfter: after }, recommendation: "Make that one pass. On your yes the session stores your choice with "
    + `${additionalPassCommand[published ? "published" : "errand-before-opening"]}, and the next look is that pass. If you say to go on without it, nothing more is owed at this head.` };
}

function describeCap(cap: number | undefined, spent: number | undefined): string {
  const allowed = cap === undefined ? "It was given no more complete passes" : `It may spend ${cap} complete ${cap === 1 ? "pass" : "passes"}`;
  return `${allowed}${spent === undefined ? "" : `, and has spent ${spent}`}.`;
}

function unusable(head: string, diagnostics: Resolution["diagnostics"]): Finding {
  return { found: `No review source can make the review owed at ${head}. ${sayAll(diagnostics)}`.trim(),
    recommendation: "Bring a configured reader back, and make the review then. The other way on is a stop of review that you accept, which arc review stop asks you for on its own." };
}

function unknown(head: string, diagnostics: Resolution["diagnostics"]): Finding {
  return { found: `A review source gave no result that review can go by at ${head}. ${sayAll(diagnostics)}`.trim(),
    recommendation: "Find out what became of that request before any other review is asked for, since a second one can cost another pass." };
}

/** the change goes to its pull request unreviewed, since the reader that was to come first can't run. a request that names its reviewer has made the choice */
function publishedFirst({ reviewTerms }: Resolution, request: Request, waiting: readonly string[] | undefined): Finding | undefined {
  const { attempts, invocation, localCodeReaderUnavailable, target: { headSha } } = request;
  const passedOver = localCodeReaderUnavailable === true || attempts.some(({ sourceId, outcome }) => isLocal(sourceId) && isSafeUnavailable(outcome));
  if (!passedOver || invocation !== undefined || waiting === undefined || reviewTerms?.sources.some(isLocal) !== true) return undefined;
  const reviewer = waiting.join(" or ");
  return { found: `The local reader can't make the review at ${headSha}, and ${reviewer} reads only a pull request. So the change would be published before that review.`,
    recommendation: `Publish the change, and have ${reviewer} review it there. On your yes the session names that reviewer as the invocation in its request to arc review resolve.` };
}

function sayAll(diagnostics: Resolution["diagnostics"]): string { return diagnostics.map(({ message }) => message).join(" "); }

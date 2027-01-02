/** open the change request for one exact head, under the live merge lock, finding it again after every host write */
import { z } from "zod";

import type { ReleaseRoute } from "../../lib/release/routing.js";
import { SpineRemedySchema, spineRemedy, type SpineRemedy } from "../integration/spine-refusal.js";
import { GitObjectIdSchema } from "./core/gate-contract-v2-schema.js";
import { AutonomyGenerationShape, ReviewBreakOutShape, type ReviewBreakOut } from "./core/run-fields.js";
import {
  ChangeRequestCandidateSchema, ChangeRequestTargetRefSchema, type ChangeRequestCandidate, type ChangeRequestResolveResult,
  type ChangeRequestTargetRef,
} from "./change-request.js";
import type { MergeLockResolveEnvelope } from "./merge-lock-command-envelope.js";
import { ReviewClosureSchema, type ReviewClosure } from "./review-closure-schema.js";

export const CHANGE_REQUEST_OPEN_MODE = "review-change-request-open";

/** the verb's command-line input */
export const ChangeRequestOpenCliInputSchema = z.strictObject({
  headRef: z.string().trim().min(1),
  headSha: GitObjectIdSchema,
  titleFile: z.string().trim().min(1),
  bodyFile: z.string().trim().min(1),
  source: z.array(z.string().trim().min(1)).min(1).optional(),
  input: z.string().trim().min(1).optional(),
});
export type ChangeRequestOpenCliInput = z.infer<typeof ChangeRequestOpenCliInputSchema>;

const BlockedReasonSchema = z.enum([
  "invalid-input", "publication-owed", "vehicle-unsupported", "lock-blocked", "ambiguous", "base-mismatch", "head-mismatch",
  "merged-stale-head", "host-failure", "unconfirmed", "draft-unconfirmed",
  // the Errand's run holds the publication, and its boundary asks the person
  "autonomy-refused",
  // a run has lost the reader that was to review the change before it is published
  "review-after-publication",
]);
type BlockedReason = z.infer<typeof BlockedReasonSchema>;

const ObservedRequestSchema = z.strictObject({
  number: z.number().int().positive(),
  url: z.url(),
  state: z.enum(["OPEN", "CLOSED", "MERGED"]),
  isDraft: z.boolean(),
});
export type ObservedChangeRequest = z.infer<typeof ObservedRequestSchema>;

const base = {
  schemaVersion: z.literal(1),
  mode: z.literal(CHANGE_REQUEST_OPEN_MODE),
  targetRef: ChangeRequestTargetRefSchema,
  ...AutonomyGenerationShape,
};

export const ChangeRequestOpenResultSchema = z.union([
  z.strictObject({
    ...base, state: z.literal("open"), nextAction: z.literal("review"),
    effect: z.enum(["created", "reopened", "reused"]),
    draft: z.boolean().describe("Whether the request was observed as a draft after the verb's last host write"),
    candidate: ChangeRequestCandidateSchema,
    reservedSources: z.array(z.string().min(1)).min(1).optional(),
    continuation: SpineRemedySchema.describe("What comes next on the opened pull request, with its input: the first review a reader was left for, or an Errand's merge where none was"),
    residualRace: z.string().min(1),
  }),
  z.strictObject({ ...base, state: z.literal("merged-at-head"), nextAction: z.literal("complete"), candidate: ChangeRequestCandidateSchema }),
  z.strictObject({
    ...base, state: z.literal("push-required"), nextAction: z.literal("push"), detail: z.string().min(1),
    closure: ReviewClosureSchema.optional(), continuation: SpineRemedySchema, retry: SpineRemedySchema,
  }),
  z.strictObject({
    ...base, state: z.literal("closure-open"), nextAction: z.literal("finish-review"), reason: z.string().min(1),
    closure: ReviewClosureSchema, remedy: SpineRemedySchema, ...ReviewBreakOutShape,
  }),
  z.strictObject({
    ...base, targetRef: ChangeRequestTargetRefSchema.nullable(), state: z.literal("blocked"), nextAction: z.literal("stop"),
    reason: BlockedReasonSchema, detail: z.string().min(1),
    candidates: z.array(ChangeRequestCandidateSchema).optional(),
    observed: ObservedRequestSchema.optional(),
    remedy: SpineRemedySchema,
    retry: SpineRemedySchema.optional(),
    ...ReviewBreakOutShape,
  }),
]);
export type ChangeRequestOpenResult = z.infer<typeof ChangeRequestOpenResultSchema>;

/** the vehicle's closure and comparison at the tip observed now */
export type ChangeRequestOpenClosure =
  | { kind: "open"; closure: ReviewClosure; remedy: string; /** the stop this made on the Errand's run */ breakOut?: ReviewBreakOut }
  /** review is closed, and the run stops all the same, since the change would be published before its first review */
  | { kind: "unreviewed"; detail: string; breakOut: ReviewBreakOut; remedy: SpineRemedy }
  | { kind: "ready"; closure?: ReviewClosure; reservedSources?: readonly string[] };

/** host and vehicle boundaries the verb acts through */
export interface ChangeRequestOpenPort {
  /** find the request again by its head branch; `requireRemote` also binds the remote branch to the head */
  resolve(requireRemote: boolean): Promise<ChangeRequestResolveResult>;
  readClosure(): Promise<ChangeRequestOpenClosure>;
  /** throw the vehicle's stop where it may not use an open request it has not published at this head */
  requirePublished?(): Promise<void>;
  /** mark a reused draft ready for review; a vehicle whose publication puts its request before people supplies it */
  markReady?(candidate: ChangeRequestCandidate): Promise<void>;
  readMergeLock(): Promise<MergeLockResolveEnvelope>;
  /** log the publication on the Errand's run before a request is opened or reopened, or throw the stop that holds it */
  enterPublication?(): Promise<void>;
  /** keep an open request as the one the Errand's run publishes to, as soon as a lookup shows it */
  keepRequest?(candidate: ChangeRequestCandidate): Promise<void>;
  create(request: { draft: boolean }): Promise<void>;
  reopen(candidate: ChangeRequestCandidate): Promise<void>;
  convertToDraft(candidate: ChangeRequestCandidate): Promise<void>;
  view(candidate: ChangeRequestCandidate): Promise<ObservedChangeRequest>;
}

/** the request and its rerun, as the caller invoked it */
export interface ChangeRequestOpenRequest {
  readonly headRef: string;
  readonly headSha: string;
  readonly sources?: readonly string[];
  /** this verb's own command line, for every retry */
  readonly argv: readonly string[];
  readonly stdin?: unknown;
  readonly push: { readonly route: ReleaseRoute; readonly requiresApproval: boolean };
  /** what comes next on the opened pull request: the first review where a reader was left for it, or an Errand's merge where none was */
  followUp(targetRef: ChangeRequestTargetRef, candidate: ChangeRequestCandidate, reservedSources?: readonly string[]): SpineRemedy;
}

type Context = { request: ChangeRequestOpenRequest; port: ChangeRequestOpenPort; targetRef: ChangeRequestTargetRef };
type Opened = Extract<ChangeRequestOpenResult, { state: "open" }>;
type Effect = Opened["effect"];

const RACES: Record<Effect | "reopened-draft" | "reused-ready", string> = {
  created: "The lookup and the create are separate host calls; a request another writer opens between them shows as a "
    + "second request on the next lookup, which then stops.",
  reopened: "The lookup and the reopen are separate host calls; a push or close between them shows on the next lookup.",
  "reopened-draft": "The host has no reopen-as-draft: between the reopen and its conversion the request was open and "
    + "ready for review.",
  reused: "The request was observed at this head; a push or close after the lookup shows on the next lookup.",
  "reused-ready": "The lookup and the ready conversion are separate host calls; a push or close between them shows on the "
    + "next lookup.",
};

function message(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  return text.replace(/\s+/gu, " ").trim().slice(0, 1_024) || "The host call failed without a message.";
}

async function attempt(action: () => Promise<void>): Promise<string | undefined> {
  try {
    await action();
    return undefined;
  } catch (error) {
    return message(error);
  }
}

function retry(context: Context, invariant: string): SpineRemedy {
  return spineRemedy(invariant, "Run the verb again", context.request.argv, context.request.stdin);
}

/** a stop that names what was seen and a remedy that works */
export function blockedOpen(targetRef: ChangeRequestTargetRef | null, reason: BlockedReason, detail: string, remedy: SpineRemedy,
  extra: Partial<Pick<Extract<ChangeRequestOpenResult, { state: "blocked" }>, "candidates" | "observed" | "retry" | "breakOut">> = {}):
  ChangeRequestOpenResult {
  return { schemaVersion: 1, mode: CHANGE_REQUEST_OPEN_MODE, targetRef, state: "blocked", nextAction: "stop", reason, detail,
    ...extra, remedy };
}

function opened(context: Context, candidate: ChangeRequestCandidate, facts: { effect: Effect; draft: boolean;
  reservedSources?: readonly string[]; race?: string }): Opened {
  const reservedSources = facts.reservedSources === undefined || facts.reservedSources.length === 0
    ? undefined : [...facts.reservedSources];
  return {
    schemaVersion: 1, mode: CHANGE_REQUEST_OPEN_MODE, targetRef: context.targetRef, state: "open", nextAction: "review",
    effect: facts.effect, draft: facts.draft, candidate, ...(reservedSources === undefined ? {} : { reservedSources }),
    continuation: context.request.followUp(context.targetRef, candidate, reservedSources),
    residualRace: facts.race ?? RACES[facts.effect],
  };
}

type Unsettled = Extract<ChangeRequestResolveResult, { state: "ambiguous" | "blocked" | "merged-stale-head" }>;

/** stop on a resolution that neither opens nor reuses */
function stopOnResolution(context: Context, resolution: Unsettled): ChangeRequestOpenResult {
  const { argv, stdin, headRef, headSha } = context.request;
  if (resolution.state === "merged-stale-head") {
    const detail = `Pull request #${resolution.candidate.number} merged at ${resolution.candidate.headRefOid}, not at this head.`;
    return blockedOpen(context.targetRef, "merged-stale-head", detail, spineRemedy(detail,
      "Reconcile the branch with its merged change, then resolve the new head",
      ["arc", "review", "change-request", "resolve", "--head-ref", headRef, "--head-sha", headSha]), { candidates: [resolution.candidate] });
  }
  if (resolution.state === "ambiguous") {
    const published = resolution.headPublished === true;
    const detail = published ? "The host still shows an ancestor of the pushed head on the open request."
      : `The host shows ${resolution.candidates.length} requests for ${headRef} that this head cannot choose between.`;
    return blockedOpen(context.targetRef, "ambiguous", detail, spineRemedy(detail, published
      ? "Wait for the host to observe the pushed head, then run the verb again"
      : "Retarget the requests that do not belong to this change to another base, then run the verb again", argv, stdin),
    { candidates: resolution.candidates });
  }
  return blockedOpen(resolution.targetRef ?? context.targetRef, resolution.reason, resolution.detail,
    resolution.remedy ?? spineRemedy(resolution.detail, "Repair it, then run the verb again", argv, stdin));
}

/** an open request at an older head while the local head is not pushed yet */
function aheadOfOpenRequest(resolution: ChangeRequestResolveResult): boolean {
  return resolution.state === "ambiguous" && resolution.headAhead === true && resolution.headPublished !== true;
}

/** the outcome a lookup settles without any host write, or undefined where the verb has to open the request */
async function settledByLookup(context: Context, resolution: ChangeRequestResolveResult, published = false):
  Promise<ChangeRequestOpenResult | undefined> {
  if (resolution.state === "open") {
    // a request kept open, as a draft, after its publication was withdrawn is not this head's publication
    if (!published) await context.port.requirePublished?.();
    await context.port.keepRequest?.(resolution.candidate);
    const observed = await context.port.view(resolution.candidate);
    const reuseResult = observed.isDraft
      ? await readyReusedDraft(context, resolution.candidate)
      : await checkReusedReady(context, resolution.candidate, observed);
    return reuseResult ?? opened(context, resolution.candidate, { effect: "reused", draft: observed.isDraft,
      reservedSources: context.request.sources });
  }
  if (resolution.state === "merged-at-head") {
    return { schemaVersion: 1, mode: CHANGE_REQUEST_OPEN_MODE, targetRef: context.targetRef, state: "merged-at-head",
      nextAction: "complete", candidate: resolution.candidate };
  }
  if (resolution.state === "none" || resolution.state === "closed-unmerged" || aheadOfOpenRequest(resolution)) return undefined;
  return stopOnResolution(context, resolution);
}

/**
 * Open, reopen, reuse, or report the change request for one exact head.
 *
 * @param request - The exact head, the carried sources, and the verb's own rerun.
 * @param port - The host and the vehicle's closure.
 * @returns The opened request with its next review request, the push still owed, or a stop with its remedy.
 */
export async function openChangeRequest(request: ChangeRequestOpenRequest, port: ChangeRequestOpenPort):
  Promise<ChangeRequestOpenResult> {
  const first = await port.resolve(false);
  const targetRef = first.targetRef;
  if (targetRef === null) {
    const detail = first.state === "blocked" ? first.detail : "The repository could not be resolved.";
    return blockedOpen(null, "host-failure", detail, spineRemedy(detail, "Repair the remote or host access, then run the verb again",
      request.argv, request.stdin));
  }
  const context: Context = { request, port, targetRef };
  return await settledByLookup(context, first) ?? await openAfterClosure(context);
}

async function openAfterClosure(context: Context): Promise<ChangeRequestOpenResult> {
  const closure = await context.port.readClosure();
  if (closure.kind === "open") return closureOpen(context, closure);
  if (closure.kind === "unreviewed") {
    const { detail, remedy, breakOut } = closure;
    return blockedOpen(context.targetRef, "review-after-publication", detail, remedy, { breakOut });
  }
  const exact = await context.port.resolve(true);
  if (exact.state === "blocked" && exact.reason === "head-mismatch") return pushRequired(context, closure);
  if (exact.state !== "none" && exact.state !== "closed-unmerged") {
    return await settledByLookup(context, exact, true) ?? pushRequired(context, closure);
  }
  const lock = await context.port.readMergeLock();
  if (lock.state === "blocked") return lockBlocked(context, lock);
  const facts = { draft: lock.state === "locked", reservedSources: context.request.sources ?? closure.reservedSources };
  return exact.state === "closed-unmerged" ? reopenRequest(context, exact.candidate, facts) : createRequest(context, facts);
}

function closureOpen(context: Context, closure: Extract<ChangeRequestOpenClosure, { kind: "open" }>): ChangeRequestOpenResult {
  const reason = "Review closure remains open.";
  return { schemaVersion: 1, mode: CHANGE_REQUEST_OPEN_MODE, targetRef: context.targetRef, state: "closure-open",
    nextAction: "finish-review", reason, closure: closure.closure,
    remedy: spineRemedy(reason, closure.remedy, context.request.argv, context.request.stdin),
    ...(closure.breakOut === undefined ? {} : { breakOut: closure.breakOut }) };
}

function pushRequired(context: Context, closure: Extract<ChangeRequestOpenClosure, { kind: "ready" }>): ChangeRequestOpenResult {
  const { headRef, headSha, push } = context.request;
  const detail = `The remote branch ${headRef} does not carry ${headSha} yet.`;
  const wrapper = push.route === "wrapper";
  const argv = wrapper ? ["arc", "release", "push", "origin", headRef]
    : ["git", "push", "origin", `${headSha}:refs/heads/${headRef}`];
  const instruction = wrapper ? `Run the wrapper only while ${headRef} is at ${headSha}`
    : push.requiresApproval ? "Wait for the Owner's approval before pushing" : "Push it";
  return { schemaVersion: 1, mode: CHANGE_REQUEST_OPEN_MODE, targetRef: context.targetRef, state: "push-required",
    nextAction: "push", detail, ...(closure.closure === undefined ? {} : { closure: closure.closure }),
    continuation: spineRemedy(detail, instruction, argv),
    retry: retry(context, "After the push, the verb checks again against the tip observed then and opens at the pushed head.") };
}

function lockBlocked(context: Context, lock: Extract<MergeLockResolveEnvelope, { state: "blocked" }>): ChangeRequestOpenResult {
  const detail = `${lock.diagnostics.map(diagnostic => diagnostic.message).join(" ")} No request was opened.`;
  return blockedOpen(context.targetRef, "lock-blocked", detail, spineRemedy(detail,
    "Set merge.lock to draft or none in .arc/system/arc-config.yml, then run the verb again", context.request.argv,
    context.request.stdin));
}

async function createRequest(context: Context, facts: { draft: boolean; reservedSources?: readonly string[] }):
  Promise<ChangeRequestOpenResult> {
  await context.port.enterPublication?.();
  const failure = await attempt(() => context.port.create({ draft: facts.draft }));
  return confirmOpened(context, { ...facts, effect: "created", failure });
}

async function reopenRequest(context: Context, candidate: ChangeRequestCandidate,
  facts: { draft: boolean; reservedSources?: readonly string[] }): Promise<ChangeRequestOpenResult> {
  await context.port.enterPublication?.();
  const reopenFailure = await attempt(() => context.port.reopen(candidate));
  const conversion = reopenFailure === undefined && facts.draft
    ? await attempt(() => context.port.convertToDraft(candidate)) : undefined;
  return confirmOpened(context, { ...facts, effect: "reopened", failure: reopenFailure ?? conversion,
    race: facts.draft ? RACES["reopened-draft"] : undefined });
}

/**
 * a draft kept open through a withdrawal goes back before people with the publication that reuses it, unless a merge
 * lock holds it as a draft; the lookup after the conversion decides the outcome
 */
async function readyReusedDraft(context: Context, candidate: ChangeRequestCandidate):
  Promise<ChangeRequestOpenResult | undefined> {
  const { port } = context;
  if (port.markReady === undefined || (await port.readMergeLock()).state !== "none") return undefined;
  const failure = await attempt(async () => { await port.markReady?.(candidate); });
  return confirmOpened(context, { effect: "reused", draft: false, ready: true, failure, reservedSources: context.request.sources,
    race: RACES["reused-ready"] });
}

/** preserve an existing ready request until the owner confirms it should return to draft */
async function checkReusedReady(context: Context, candidate: ChangeRequestCandidate, observed: ObservedChangeRequest):
  Promise<ChangeRequestOpenResult | undefined> {
  const lock = await context.port.readMergeLock();
  if (lock.state === "blocked") return lockBlocked(context, lock);
  if (lock.state !== "locked") return undefined;
  const pull = `Pull request #${candidate.number} (${candidate.url})`;
  const evidence = { candidates: [candidate], observed };
  if (observed.state !== "OPEN") {
    const detail = `${pull} was open at lookup. The host now reports it ${observed.state.toLowerCase()}.`;
    return blockedOpen(context.targetRef, "unconfirmed", detail, retry(context, detail), evidence);
  }
  const detail = `${pull} is open and not a draft under a draft merge lock. Its ready state may be intentional.`;
  return blockedOpen(context.targetRef, "draft-unconfirmed", detail, spineRemedy(detail,
    "Confirm with the Owner before returning it to draft on the host, then run the verb again",
    context.request.argv, context.request.stdin), evidence);
}

type WriteFacts = { effect: Effect; draft: boolean; ready?: boolean; failure?: string; reservedSources?: readonly string[];
  race?: string };

/** read the exact request again after a host write; the lookup, not the write's reply, decides the outcome */
async function confirmOpened(context: Context, facts: WriteFacts): Promise<ChangeRequestOpenResult> {
  const seen = await context.port.resolve(true);
  if (seen.state === "blocked") return unconfirmed(context, facts, seen);
  if (seen.state !== "open") return await settledByLookup(context, seen) ?? unconfirmed(context, facts, seen);
  await context.port.keepRequest?.(seen.candidate);
  const observed = await context.port.view(seen.candidate);
  if (facts.draft && !(observed.state === "OPEN" && observed.isDraft)) {
    return draftUnconfirmed(context, seen.candidate, observed, facts.failure, "draft");
  }
  if (facts.ready === true && observed.isDraft) return draftUnconfirmed(context, seen.candidate, observed, facts.failure, "ready");
  return opened(context, seen.candidate, { ...facts, draft: observed.isDraft });
}

function unconfirmed(context: Context, facts: WriteFacts, seen: ChangeRequestResolveResult): ChangeRequestOpenResult {
  const written = facts.effect === "created" ? "create" : facts.effect === "reopened" ? "reopen" : "ready conversion";
  const reply = facts.failure === undefined ? `The host accepted the ${written}` : `The ${written} reply was unclear (${facts.failure})`;
  const shown = seen.state === "closed-unmerged" ? `shows #${seen.candidate.number} still closed`
    : seen.state === "blocked" ? `failed: ${seen.detail}` : "shows no open request at this head";
  const detail = `${reply}, but the lookup by ${context.request.headRef} ${shown}.`;
  return blockedOpen(context.targetRef, "unconfirmed", detail, spineRemedy(detail,
    "Run the verb again once the host shows the request; it looks again before any second create", context.request.argv,
    context.request.stdin), seen.state === "closed-unmerged" ? { candidates: [seen.candidate] } : {});
}

function draftUnconfirmed(context: Context, candidate: ChangeRequestCandidate, observed: ObservedChangeRequest,
  failure: string | undefined, wanted: "draft" | "ready"): ChangeRequestOpenResult {
  const detail = `Pull request #${candidate.number} (${candidate.url}) is ${observed.state.toLowerCase()} and `
    + `${observed.isDraft ? "a draft" : "not a draft"} ${wanted === "draft" ? "under a draft merge lock"
      : "after it was marked ready under no merge lock"}`
    + `${failure === undefined ? "" : ` after the host answered: ${failure}`}.`;
  const pull = [String(candidate.number), "--repo", context.targetRef.repository];
  return blockedOpen(context.targetRef, "draft-unconfirmed", detail, wanted === "draft"
    ? spineRemedy(detail, "Convert it to a draft", ["gh", "pr", "ready", "--undo", ...pull])
    : spineRemedy(detail, "Mark it ready for review", ["gh", "pr", "ready", ...pull]),
  { candidates: [candidate], observed, retry: retry(context, wanted === "draft"
    ? "After the conversion, the verb finds the draft and continues."
    : "After the conversion, the verb finds the request ready and continues.") });
}

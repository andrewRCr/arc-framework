/** the commands a response's results name next, with their input */
import type { z } from "zod";
import { continueResult, continuedResultSchema, reviewContinuation, type ReviewContinuation }
  from "./core/review-continuation.js";
import { prepareContinuation, reduceContinuation, LOCAL_PREPARE_ARGV, RESPOND_ARGV }
  from "./core/review-local-continuations.js";
import { ReviewRespondCommandEnvelopeSchema } from "./review-respond-envelope.js";
import { FIX_MARKS_SUPPLY } from "./core/criteria-record-remedy.js";
import { fixCheckCommand } from "./core/fix-not-performed-envelope.js";
import { FIX_ROUND_LIFETIME, parseReviewFixRound } from "./core/review-fix-round.js";
import type { ReviewFixQuestion } from "./core/review-report-inputs.js";
import { responseStopOfferReference } from "./core/review-stop-offer-reference.js";
import type { StandardReviewPolicyCommandRequestSchema } from "./policy/review-policy-driver.js";

const LAUNCH_ARGV = ["arc", "review", "launch", "-"] as const;

/**
 * states only another vehicle's own route reaches, each naming its next command in its own members, and the states
 * whose next request no single command line carries: a settlement of each hosted finding by its own request, a
 * settled hosted lane whose next look the vehicle's own site command resolves, and the replay's invalidations the
 * merge verb reads. A singleton's or Errand's recorded fix names its next look from the lane's resolution at the fix
 * head, which the handler computes.
 */
export const RESPOND_KEPT_STATES = [
  "candidate-advanced", "candidate-current", "delivery-member-advanced", "delivery-member-current",
  "delivery-correction-required", "ready-to-settle", "actor-mismatch", "missing-record", "settled continue-review",
  "already-settled continue-review",
] as const;
const KEPT = new Set<string>(RESPOND_KEPT_STATES);

type Request = Readonly<Record<string, unknown>>;
type Result = z.infer<typeof ReviewRespondCommandEnvelopeSchema>;
type Ask = { reference: string; revision: string; edits?: readonly unknown[] };

const RESPONSE_ASK_LIFETIME = "It names the read this response answers; the reply also carries the ask's revision, "
  + "and refuses either once they are not the ask the same request composes now, as after any edit to the offer.";
const SEPARATION_ASK_LIFETIME = "It names the local operation whose result failed separation; the reply also carries the "
  + "ask's revision, and refuses either once the failure's result, condition, disclosure or remedies differ from the ask's.";

function withoutMembers(request: Request, ...members: string[]): Request {
  return Object.fromEntries(Object.entries(request).filter(([member]) => !members.includes(member)));
}

/** a criteria response's reply carries no lane request, since the criteria read spends no code pass */
function criteriaRequest(request: Request): boolean {
  const source = request.source;
  return typeof source === "object" && source !== null && "kind" in source && source.kind === "criteria";
}

/** the Owner's answers the reply owes for each fix made after publication, named for exactly the fixes the ask put them to */
function fixAnswerSupply(questions: readonly ReviewFixQuestion[]) {
  if (questions.length === 0) return [];
  const fixes = questions.map(({ read, findingId }) => `${read} ${findingId}`).join(", ");
  return [{ path: ["reply", "postPublicationFixAnswers"],
    detail: `The Owner's answers for each of ${fixes}: its read and findingId, shippedOutcomeChanged and addsDeferral.` }];
}

/** a lane request composed whole for the approval, and the complete pass its ask offers */
export interface OfferedLaneRequest {
  policyRequest: z.infer<typeof StandardReviewPolicyCommandRequestSchema>;
  pass?: { exhaustedPassCount: number; nextPass: number; pastCeiling: boolean };
}

/** the Owner's choice of the offered pass, which past the ceiling the lane request grants too */
function passSupply({ policyRequest, pass }: OfferedLaneRequest, at: string[]) {
  if (pass === undefined) return [];
  const { pastCeiling, ...counts } = pass;
  if (!pastCeiling) return [{ path: [...at, "conditionalNextPassAuthorization"],
    detail: `Only where the Owner takes the complete pass that the ask offers: the Owner as authorizedBy, with ${JSON.stringify(counts)}.` }];
  const override = JSON.stringify({ target: policyRequest.target, lane: policyRequest.lane, ...counts });
  return [
    { path: [...at, "policyRequest", "ceilingOverride"],
      detail: `Only where the Owner takes the complete pass past the ceiling that the ask offers: ${override}.` },
    { path: [...at, "conditionalNextPassAuthorization"],
      detail: `Only with that ceilingOverride: the Owner as authorizedBy, with ${JSON.stringify(counts)}.` },
  ];
}

/** the lane request a reply carries where the ask composed it, or the member that asks the session for one */
function laneRequest(offered: OfferedLaneRequest | undefined, at: string[]) {
  return offered === undefined ? { stdin: {}, supply: [{ path: [...at, "policyRequest"],
    detail: "The lane's resolve request, bound to the payload's approvalPolicyBinding." }] }
    : { stdin: { policyRequest: offered.policyRequest }, supply: passSupply(offered, at) };
}

/**
 * the Owner's approval of the offered response, answering its ask and the questions it put about fixes after publication.
 *
 * @param request - The proposal the ask answers.
 * @param ask - The ask the reply names; an ask without one is answered by the approved set itself.
 * @param criteria - Whether the response is a criteria read's alone, which carries no lane request.
 * @param questions - The questions the ask put about each fix made after publication.
 * @param offered - The lane request composed for the approval, absent where the vehicle's own route composes it.
 * @param stopOfferReference - The stop coordinates included in the ask's revision.
 */
export function responseApproval(request: Request, ask: Ask | undefined, criteria: boolean,
  questions: readonly ReviewFixQuestion[] = [], offered?: OfferedLaneRequest, stopOfferReference?: string): ReviewContinuation {
  const invariant = "The response is offered for the Owner's approval.";
  if (ask === undefined) {
    const lane = laneRequest(offered, []);
    return reviewContinuation({ invariant, correction: "Submit the approved response", argv: RESPOND_ARGV,
      stdin: { schemaVersion: 1, source: request.source, ...lane.stdin }, supply: [
        { path: ["dispositions"], detail: "The offered disposition set, with the Owner's approval." }, ...lane.supply,
      ] });
  }
  const lane = criteria ? { stdin: {}, supply: [] } : laneRequest(offered, ["reply"]);
  // the approval answers the ask's current revision, which carries every edit the author made to the offer
  const edits = ask.edits === undefined || ask.edits.length === 0 ? {} : { edits: ask.edits };
  return reviewContinuation({ invariant, correction: "Reply to the ask with the Owner's approval", argv: RESPOND_ARGV,
    stdin: { ...withoutMembers(request, "reply", "edits"), ...edits,
      reply: { action: "approve", reference: ask.reference, revision: ask.revision, ...lane.stdin,
        ...(stopOfferReference === undefined ? {} : { stopOfferReference }) } },
    supply: [
      { path: ["reply", "groupIds"], detail: "Every group the ask offers, as the Owner approves them." },
      { path: ["reply", "approval"], detail: "The Owner's approvedBy and approvedAt." },
      ...lane.supply,
      ...fixAnswerSupply(questions),
    ],
    reference: { value: ask.reference, lifetime: RESPONSE_ASK_LIFETIME }, awaits: "owner-decision" });
}

/** the round's later steps take its reference alone, with the judgment each adds */
function fixRoundContinuation(fixRound: string, code: boolean, approvedHead: string | undefined): ReviewContinuation {
  const reference = { value: fixRound, lifetime: FIX_ROUND_LIFETIME };
  if (code) {
    return reviewContinuation({ invariant: "The response is approved and its fix is authorized.",
      correction: "Commit the fix with the payload's commitMessage, check it, then submit the verified fix", argv: RESPOND_ARGV,
      stdin: { schemaVersion: 1, fixRound }, reference, supply: [{ path: ["verifiedFix", "checkResult"],
        detail: `The JSON of \`${fixCheckCommand(approvedHead ?? "")}\` at the committed fix head.` }] });
  }
  const { localCodeReaderUnavailable, codeSource } = parseReviewFixRound(fixRound);
  return reviewContinuation({ invariant: "The criteria response is approved and its fixes are authorized.",
    correction: "Commit the fixes with the payload's commitMessage, then launch the bounded criteria read", argv: LAUNCH_ARGV,
    stdin: { schemaVersion: 1, purpose: "follow-up", fixRound, localCodeReaderUnavailable, codeSource }, reference,
    supply: [{ path: ["sizedAt"], detail: "The sizedAt binding `arc review changeset resolve` with forLaunch returns at the fix head." },
      FIX_MARKS_SUPPLY] });
}

function fixContinuation(request: Request, payload: Extract<Result, { state: "ready-to-fix" }>["payload"]): ReviewContinuation {
  if (payload.fixRound !== undefined) {
    return fixRoundContinuation(payload.fixRound, "fixAuthorization" in payload,
      "fixAuthorization" in payload ? payload.fixAuthorization.oldHeadSha : undefined);
  }
  if ("fixAuthorization" in payload) {
    const reply = request.reply as { policyRequest?: unknown } | undefined;
    const policyRequest = request.policyRequest ?? reply?.policyRequest;
    const approvedHead = payload.fixAuthorization.oldHeadSha;
    return reviewContinuation({ invariant: "The response is approved and its fix is authorized.",
      correction: "Commit the fix, check it, then submit the verified fix", argv: RESPOND_ARGV,
      stdin: { schemaVersion: 1, source: request.source, policyRequest, dispositions: payload.dispositions },
      supply: [{ path: ["verifiedFix", "checkResult"], detail: `The JSON of \`${fixCheckCommand(approvedHead)}\` at the committed fix head.` }] });
  }
  return reviewContinuation({ invariant: "The criteria response is approved and its fixes are authorized.",
    correction: "Commit the fixes, then launch the bounded criteria read", argv: LAUNCH_ARGV,
    stdin: { schemaVersion: 1, purpose: "follow-up", criteriaFixesOf: payload.criteriaRecord.key.number, codeSource: payload.codeSource,
      criteriaFixWitness: { pass: payload.criteriaRecord.key.number, findingIds: payload.criteriaFixFindingIds } },
    supply: [FIX_MARKS_SUPPLY] });
}

/** the Owner's choice to accept a read that failed separation or to rerun it, answering its ask */
export function separationReply(request: Request, ask: Ask): ReviewContinuation {
  return reviewContinuation({ invariant: "The Owner decides whether to accept the result or rerun it.",
    correction: "Reply to the ask", argv: RESPOND_ARGV,
    stdin: { ...withoutMembers(request, "separationReply"), separationReply: { reference: ask.reference, revision: ask.revision } },
    supply: [{ path: ["separationReply", "action"],
      detail: "accept, with the Owner's acceptedBy and acceptedAt, or rerun, with the prepare request." }],
    reference: { value: ask.reference, lifetime: SEPARATION_ASK_LIFETIME }, awaits: "owner-decision" });
}

function nameAfterRespond(request: Request, result: Result): ReviewContinuation | undefined {
  if (KEPT.has(result.state) || KEPT.has(`${result.state} ${result.nextAction}`)) return undefined;
  switch (result.state) {
    case "awaiting-approval":
      return responseApproval(request, result.payload.ask, criteriaRequest(request), result.payload.postPublicationFixQuestions,
        undefined, responseStopOfferReference(result.payload));
    case "ready-to-fix": return fixContinuation(request, result.payload);
    case "settled": case "already-settled":
      return "operationId" in result.payload ? reduceContinuation(result.payload, "The response is settled.") : undefined;
    case "local-result-accepted": return reduceContinuation(result.payload.attestation.payload, "The Owner accepted the result.");
    case "fix-not-performed":
      return reviewContinuation({ invariant: result.payload.interactionText, correction: "Submit the verified fix",
        argv: RESPOND_ARGV, stdin: withoutMembers(request, "verifiedFix", "settledFixTarget"),
        supply: [{ path: ["verifiedFix"], detail: "The performed fix's check result, or its applicability and evidence." }] });
    case "stale-target": return prepareContinuation("The head moved after the read.");
    case "separation-failure": return separationReply(request, result.payload.ask);
    case "rerun-local-review":
      return reviewContinuation({ invariant: "The Owner chose to rerun the read.", correction: "Prepare it again",
        argv: LOCAL_PREPARE_ARGV, stdin: result.payload.prepareInput });
    case "delivery-correction-required": case "ready-to-settle": case "supersession-refused": case "conditional-authority-withdrawn":
    case "conditional-authority-withdrawal-refused": case "candidate-advanced": case "candidate-current": case "singleton-advanced":
    case "singleton-current": case "errand-advanced": case "errand-current": case "delivery-member-advanced":
    case "delivery-member-current": case "actor-mismatch": case "missing-record": case "write-ups-rendered": return undefined;
  }
}

export const ReviewRespondPrintedEnvelopeSchema = continuedResultSchema(ReviewRespondCommandEnvelopeSchema,
  { kept: RESPOND_KEPT_STATES });
export const continueAfterRespond = continueResult(ReviewRespondCommandEnvelopeSchema, nameAfterRespond);

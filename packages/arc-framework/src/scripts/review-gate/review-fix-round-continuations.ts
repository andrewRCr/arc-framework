/**
 * the next look a recorded verified fix continues to.
 *
 * the response names the lane's request at the reviewed head; the next look is entered at the fix head, so the
 * response resolves the lane there and names what that resolution names. A round that still has answers or criteria
 * fixes to write carries its reference into the next launch, where they are written once. The caller's judgment that
 * the local reader cannot run goes to both, and where the approval counted on that reader, the decision returns to the
 * Owner before a complete hosted pass replaces it. Where no reader is left, the next look is the stop itself.
 *
 * @module
 */
import { z } from "zod";
import { reviewContinuation, ReviewContinuationSchema, type ReviewContinuation } from "./core/review-continuation.js";
import { FIX_ROUND_LIFETIME, fixHeadEntry, parseReviewFixRound, type ReviewFixRound } from "./core/review-fix-round.js";
import { FIX_MARKS_SUPPLY } from "./core/criteria-record-remedy.js";
import { LOCAL_PREPARE_ARGV } from "./core/review-local-continuations.js";
import type { ReviewLaunchRequest } from "./core/review-launch-command-schema.js";
import { StandardReviewPolicyCommandRequestSchema } from "./policy/review-policy-driver.js";
import { ReviewClosureSchema, type ReviewClosure } from "./review-closure-schema.js";
import type { FixHeadMarks } from "./runtime/review-launch-marks.js";
import { closureStopTerms, continueAfterResolve } from "./review-resolve-continuations.js";

const RESOLVE_ARGV = ["arc", "review", "resolve", "-"] as const;
const HOSTED_REQUEST_ARGV = ["arc", "review", "hosted", "request", "-"] as const;
const LAUNCH_ARGV = ["arc", "review", "launch", "-"] as const;
const STOP_ARGV = ["arc", "review", "stop", "-"] as const;
const SIZING = "The sizedAt binding `arc review changeset resolve` with forLaunch returns at the fix head.";
const MARKS = "The author's criterion marks at the fix head.";

type Entry = z.infer<typeof StandardReviewPolicyCommandRequestSchema>;

const PerformedResultSchema = z.looseObject({
  state: z.enum(["singleton-advanced", "singleton-current", "errand-advanced", "errand-current"]),
  payload: z.looseObject({ policyRequest: z.looseObject({}), fixHeadSha: z.string().min(1), fixRound: z.string().optional() }),
});
const LaunchMemberSchema = z.looseObject({ launch: z.looseObject({}).optional() });
const ContinuedSchema = z.looseObject({ continuation: ReviewContinuationSchema, retry: ReviewContinuationSchema.optional() });
const LaterReadSchema = z.looseObject({ laterRead: z.looseObject({ kind: z.enum(["local", "hosted", "accepted-stop"]) }) });
const ClosedAtFixSchema = z.looseObject({ closure: ReviewClosureSchema });

/** what the caller knows of the local reader when it submits the verified fix */
export interface FixReadJudgment {
  /** the caller's judgment that the local reader cannot run the fix's read */
  localCodeReaderUnavailable?: true;
  /** whether the project configures a local reader, and one that reads on a pull request */
  configured(): Promise<{ local: boolean; hosted: boolean }>;
  /** what the author's marks need at the fix head, where no code read follows the fix */
  marksAt(fixHead: string): Promise<FixHeadMarks>;
}
/** a next step, and the one that follows it or stands in for it */
interface NextSteps { continuation: ReviewContinuation; retry?: ReviewContinuation }

/** the launch member that records a reader's absence, where the caller judged it */
const readerMember = (unavailable: true | undefined) => unavailable === undefined ? {} : { localCodeReaderUnavailable: unavailable };

const sameArgv = (left: readonly string[], right: readonly string[]) => left.join(" ") === right.join(" ");

/** a round's answers and criteria fixes are written by the next launch, so only such a round travels into it */
function writesIntoLaunch(fixRound: string | undefined): fixRound is string {
  if (fixRound === undefined) return false;
  const round = parseReviewFixRound(fixRound);
  return round.answers !== undefined || round.criteria !== undefined;
}

function carryRound(next: ReviewContinuation, fixRound: string, fixHead: string, unavailable: true | undefined): ReviewContinuation {
  const supply = (next.supply ?? []).filter(member => member.path.join(".") !== "launch");
  const carried = LaunchMemberSchema.safeParse(next.stdin).data?.launch;
  return reviewContinuation({ invariant: `The verified fix is recorded at ${fixHead}. ${next.invariant}`,
    correction: "Run it with the fix round, which its launch records", argv: next.argv,
    stdin: { ...next.stdin as object, launch: { schemaVersion: 1, purpose: "follow-up", ...carried, fixRound, ...readerMember(unavailable) } },
    supply: [...supply, { ...FIX_MARKS_SUPPLY, path: ["launch", ...FIX_MARKS_SUPPLY.path] }, { path: ["launch", "sizedAt"], detail: SIZING }],
    reference: { value: fixRound, lifetime: FIX_ROUND_LIFETIME } });
}

/**
 * a design unit's hosted read is requested at its published head, and publication still names the reviewed one, or none.
 * the launch at the fix head records the round and owes the read there; it names the re-entry that moves publication.
 */
function launchAtFixHead(fixRound: string | undefined, fixHead: string, unavailable: true | undefined): ReviewContinuation {
  return reviewContinuation({ invariant: `The verified fix is recorded at ${fixHead}, and its read runs on the pull request.`,
    correction: "Launch at the fix head, which owes that read", argv: LAUNCH_ARGV,
    stdin: { schemaVersion: 1, purpose: "follow-up", ...(fixRound === undefined ? {} : { fixRound }), ...readerMember(unavailable) },
    supply: [{ path: ["sizedAt"], detail: SIZING }, FIX_MARKS_SUPPLY],
    ...(fixRound === undefined ? {} : { reference: { value: fixRound, lifetime: FIX_ROUND_LIFETIME } }) });
}

function resolveAtFixHead(entry: Entry, fixHead: string): ReviewContinuation {
  return reviewContinuation({ invariant: `The verified fix is recorded at ${fixHead}.`,
    correction: "Resolve the lane at the fix head", argv: RESOLVE_ARGV, stdin: entry });
}

/** an Errand's push, which brings a held pass to the pull request that runs it */
function pushAtFixHead(entry: Entry, fixHead: string): ReviewContinuation {
  return reviewContinuation({ invariant: `The verified fix is recorded at ${fixHead}, and the pass the Owner took runs on the pull request.`,
    correction: "Resolve the push that opens it", argv: RESOLVE_ARGV, stdin: { ...entry, errandAct: "push" } });
}

/**
 * the launch that records the round before its next read, asking for marks where they are owed.
 *
 * a criteria fix's bounded read takes a launch that keeps the marks until it ends, and marks made again take one too.
 * A re-marking an earlier launch still awaits is witnessed alone, and marks that stand are carried by the launch.
 */
function recordRound(fixRound: string, fixHead: string, marks: FixHeadMarks,
  reader: Pick<ReviewLaunchRequest, "codeSource" | "localCodeReaderUnavailable"> = {}): ReviewContinuation {
  const { code, criteria, codeSource } = parseReviewFixRound(fixRound);
  const readsCriteria = criteria !== undefined;
  const routing = !readsCriteria ? {} : code === undefined ? { codeSource } : reader;
  const witnesses = marks === "awaited" && !readsCriteria;
  const asks = witnesses || marks === "made-again";
  const correction = readsCriteria ? "Launch the criteria fix's read with the fix round"
    : asks ? "Record the re-marking with the fix round" : "Record the fix round, whose launch keeps the earlier marks";
  const invariant = readsCriteria ? `The verified fix is recorded at ${fixHead}, and its criteria read is owed there.`
    : `The verified fix is recorded at ${fixHead}, and no code read is owed there.`;
  return reviewContinuation({ invariant,
    correction, argv: LAUNCH_ARGV,
    stdin: { schemaVersion: 1, purpose: witnesses ? "marks-only" : "follow-up", fixRound, ...routing, ...(asks ? {} : { marks: [] }) },
    supply: [{ path: ["sizedAt"], detail: SIZING }, ...(asks ? [{ path: ["marks"], detail: MARKS }] : [])],
    reference: { value: fixRound, lifetime: FIX_ROUND_LIFETIME } });
}

async function nextLook(entry: Entry, resolved: unknown, fixRound: string | undefined, fixHead: string,
  judgment: Pick<FixReadJudgment, "marksAt">): Promise<NextSteps> {
  const continued = ContinuedSchema.safeParse(resolved);
  if (!continued.success) {
    return { continuation: resolved === undefined || !writesIntoLaunch(fixRound) ? resolveAtFixHead(entry, fixHead)
      : recordRound(fixRound, fixHead, await judgment.marksAt(fixHead), readerMember(entry.localCodeReaderUnavailable)) };
  }
  const { continuation, retry } = continued.data;
  const back = retry === undefined ? {} : { retry };
  if (writesIntoLaunch(fixRound) && (sameArgv(continuation.argv, LOCAL_PREPARE_ARGV) || sameArgv(continuation.argv, HOSTED_REQUEST_ARGV))) {
    return { continuation: carryRound(continuation, fixRound, fixHead, entry.localCodeReaderUnavailable), ...back };
  }
  const step = sameArgv(continuation.argv, STOP_ARGV) ? { ...continuation, text: `${continuation.text}${acceptanceTakes(fixRound)}` } : continuation;
  return { continuation: step, ...back };
}

/** a stop writes a round's answers where no launch will, so its acceptance takes the round */
function acceptanceTakes(fixRound: string | undefined): string {
  return writesIntoLaunch(fixRound) ? ` An acceptance takes the fix round ${fixRound} as its fixRound.` : "";
}

/** whether the Owner has yet to choose the complete hosted pass that a fix's read now takes, since the ask showed another end */
async function replacesReader(laterRead: "hosted" | "accepted-stop", fixRound: string | undefined, judgment: FixReadJudgment): Promise<boolean> {
  // before a pull request opens, the ask shows the stop where no local reader can run
  if (laterRead === "accepted-stop") return true;
  const approvedWithout = fixRound !== undefined && parseReviewFixRound(fixRound).localCodeReaderUnavailable === true;
  return judgment.localCodeReaderUnavailable === true && !approvedWithout && (await judgment.configured()).local;
}

/** return the decision to the Owner, who accepts a stop at the fix head or takes the hosted pass kept beside it */
function returnToOwner(closure: ReviewClosure, hosted: ReviewContinuation, fixRound: string | undefined,
  criteria?: ReviewFixRound["criteria"]): NextSteps {
  const stop = closureStopTerms(closure, "The local reader cannot run this fix's read, and a complete hosted pass would "
    + `replace it, so the Owner decides between that pass and a stop.${acceptanceTakes(fixRound)}`, criteria);
  return { continuation: { ...stop, choiceCondition: "If the Owner accepts a stop." },
    retry: { ...hosted, choiceCondition: "If the Owner takes the complete hosted pass." } };
}

/** keep the fix's code reader on the launch of its bounded criteria read */
async function continueJointFix(closure: ReviewClosure, resolved: unknown, entry: Entry, fixRound: string,
  judgment: FixReadJudgment, singleton: boolean): Promise<NextSteps> {
  const { code, criteria } = parseReviewFixRound(fixRound);
  const fix = singleton && code !== undefined ? closure.blockers.find(blocker => blocker.kind === "code-fix-read-owed"
    && blocker.dispositionSetId === code.dispositionSetId) : undefined;
  const reader = fix?.kind === "code-fix-read-owed" ? fix.laterRead : undefined;
  const continuation = recordRound(fixRound, entry.target.headSha, await judgment.marksAt(entry.target.headSha), {
    ...readerMember(singleton ? entry.localCodeReaderUnavailable : undefined),
    ...(reader?.kind === "local" ? { codeSource: reader.source } : {}),
  });
  const held = closure.blockers.some(blocker => blocker.kind === "additional-pass-owed");
  const hosted = reader?.kind === "hosted" || (reader?.kind === "accepted-stop" && (await judgment.configured()).hosted);
  if (!held && hosted && await replacesReader("hosted", fixRound, judgment)) {
    return returnToOwner(closure, continuation, fixRound, criteria);
  }
  const continued = ContinuedSchema.safeParse(resolved).data;
  return { continuation, retry: continued?.retry ?? continued?.continuation ?? resolveAtFixHead(entry, entry.target.headSha) };
}

/** name the next look of a recorded verified fix by resolving the lane at its head */
export async function continueToNextLook(result: unknown, resolve: (entry: Entry) => Promise<unknown>, judgment: FixReadJudgment):
Promise<unknown> {
  const performed = PerformedResultSchema.safeParse(result);
  if (!performed.success) return result;
  const { state, payload: { policyRequest, fixHeadSha, fixRound } } = performed.data;
  const unavailable = judgment.localCodeReaderUnavailable
    ?? (fixRound === undefined ? undefined : parseReviewFixRound(fixRound).localCodeReaderUnavailable);
  const entry = StandardReviewPolicyCommandRequestSchema.parse({ ...fixHeadEntry(policyRequest as Entry, fixHeadSha), ...readerMember(unavailable) });
  // a refusal at the fix head is the resolve command's to name with its remedy, so the response names that command
  const resolved = await resolve(entry).then(raw => continueAfterResolve(entry, raw), () => undefined);
  const closed = ClosedAtFixSchema.safeParse(resolved);
  const singleton = state === "singleton-advanced" || state === "singleton-current";
  if (closed.data?.closure.blockers[0]?.kind === "criteria-fix-unperformed" && fixRound !== undefined
    && parseReviewFixRound(fixRound).criteria !== undefined) {
    return { ...performed.data, ...await continueJointFix(closed.data.closure, resolved, entry, fixRound, judgment, singleton) };
  }
  // a pass the Owner already took is run by the reader its hold names, and is no choice to return to the Owner
  const held = closed.data?.closure.blockers.find(blocker => blocker.kind === "additional-pass-owed");
  const laterRead = held === undefined ? LaterReadSchema.safeParse(resolved).data?.laterRead.kind : held.laterRead?.kind;
  const launches = singleton && (laterRead === "hosted" || (laterRead === "accepted-stop" && (await judgment.configured()).hosted));
  const pushes = !singleton && held?.laterRead?.kind === "hosted" && entry.target.pullRequest === null;
  const next = launches ? { continuation: launchAtFixHead(fixRound, fixHeadSha, unavailable) }
    : pushes ? { continuation: pushAtFixHead(entry, fixHeadSha) } : await nextLook(entry, resolved, fixRound, fixHeadSha, judgment);
  const hosted = laterRead === "hosted" || launches;
  const returns = held === undefined && hosted && closed.success && closed.data.closure.blockers.some(blocker => blocker.kind === "code-fix-read-owed")
    && await replacesReader(laterRead === "hosted" ? "hosted" : "accepted-stop", fixRound, judgment);
  return { ...performed.data, ...(returns ? returnToOwner(closed.data.closure, next.continuation, fixRound) : next) } satisfies object;
}

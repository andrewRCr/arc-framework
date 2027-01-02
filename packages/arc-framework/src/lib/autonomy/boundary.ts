/** answer a session at a boundary of its run: go on, stop for a person, or break out. it reads the log, then the grant, then the rule, and nothing from the host */
import { parseReviewSourceIds } from "../../scripts/review-gate/policy/lane-policy-config.js";
import { resolveCommitInterlock, resolvePushInterlock, resolveReleaseOptedIn } from "../config/resolved-settings.js";
import { readConfigSettings } from "../config/status-reader.js";
import { canonicalize } from "../kernel/canonical/canonical-json.js";
import { resolveReleaseRouting } from "../release/routing.js";
import type { GitExec } from "../git/exec.js";
import type { AutonomyEntry, AutonomyStop, LoggedEntry } from "../store/kinds/autonomy-log/index.js";
import { unreadRecordRemedy } from "../store/unread-record-remedy.js";
import { checkReadAct, enterAutonomyAct, type ActAdmission } from "./act-check.js";
import { describeHold, type ActRefusal, type AutonomyAct, type ReviewAct } from "./act-decision.js";
import { readReadyMerge, readReadyPublication, type ActCommand, type MergeAccount, type ReadyMerge, type ResultRefusal } from "./boundary-act.js";
import { composeBoundaryAsk, isAboutPublication, type AskFacts } from "./boundary-ask.js";
import { coversChange, coversCommit, coversPublication, readHeadAt, type HeadAt } from "./boundary-cover.js";
import { composeMergeAsk, type MergeStop, type ReviewAccount } from "./merge-ask.js";
import { readMergeAskFacts, readRunReview } from "./merge-ask-facts.js";
import { describeOtherRequest, releasesMerge } from "./merge-release.js";
import { checkMergeRequest, refuseOpenReview } from "./merge-request-check.js";
import { refuseOpenText, type AutonomyBoundaryRequest } from "./boundary-request.js";
import { listHeldDecisions, planDecisionCommits, readCommitLine, type PlannedDecision } from "./commit-approval.js";
import { COORDINATE_NAMES } from "./coordinates.js";
import type { HeldErrand } from "./errand-in-hand.js";
import { logEntry } from "./grant-change.js";
import { readLevelFacts } from "./level-facts.js";
import { decideAutonomyRelease, type LevelRuleFacts } from "./level-rule.js";
import { FIX_ASK_ANSWERS, isFixAsk, listWaiting, MERGE_ASK_ANSWERS, type WaitingEntry } from "./offered-answers.js";
import { findNewOverlaps, stopForOverlaps } from "./overlap-stop.js";
import { readRunOverlap } from "./run-overlap.js";
import { suspendByPublication } from "./publication.js";
import { everHadGrant, refuseWrite, withRun, writeRunLog, type OpenRunLog, type RunLogInput } from "./run-log.js";
import type { RunRefusal } from "./run-refusal.js";
import { readAutonomySpan, readUncommitted } from "./span.js";
import type { GrantState } from "./standing.js";
import { asText, composeStopReport, type WaitingStop } from "./stop-report.js";
import { SUSPENDING_SETTINGS } from "./terms.js";

/** a boundary of a run, by the log's name for it */
export type Boundary = NonNullable<AutonomyStop["boundary"]>;

/** what stopped the run. only a kind the log has can have an entry there */
export interface BoundaryStop {
  /** the ID that an answer names, or null where the log holds no such stop */
  readonly entry: string | null;
  readonly kind: AutonomyStop["kind"] | "unread-log" | "unread-grant" | "decision-owed" | "correction-owed";
  readonly reason: string;
}

/** one entry that was written */
export interface WrittenEntry { readonly id: string; readonly type: AutonomyEntry["type"]; readonly kind: string }

/** what the session does next. it is never shown to the person */
export interface BoundaryNext {
  readonly text: string;
  /** the command of a released act, and null at every stop, so that none is run before its answer */
  readonly command: ActCommand | null;
  readonly waiting: readonly WaitingEntry[];
  /** the generation that released the act, or null where no grant did */
  readonly generation: string | null;
}

/** a boundary's answer, with what is for the person, for the session and for the record each on its own */
export interface BoundaryAnswered {
  readonly outcome: "answered";
  readonly errand: HeldErrand;
  readonly state: "continue" | "stop" | "break-out";
  readonly stop: BoundaryStop | null;
  /** what the person is shown whole and unchanged, which is empty where there is nothing to say to them */
  readonly report: string;
  readonly next: BoundaryNext;
  readonly written: readonly WrittenEntry[];
}
/** what came of asking a boundary */
export type BoundaryAnswer = RunRefusal | BoundaryAnswered;

/** one call at a boundary, with the run as it was read for it */
interface Asked extends HeadAt {
  readonly run: OpenRunLog;
  readonly input: RunLogInput;
  /** Git as the caller gave it, for other checkouts, since the input's own is held to this one */
  readonly anywhere: GitExec;
  readonly boundary: Boundary;
  readonly request: AutonomyBoundaryRequest;
}
type Answer = Promise<BoundaryAnswer | "moved-on">;

/**
 * answer one boundary of the run in hand. where the grant or the log changed before its write, all of it is read and
 * answered again
 * @returns the answer with what was written, or why there is none. a failure of Git or of a file is thrown
 */
export async function askBoundary(input: RunLogInput, boundary: Boundary, request: AutonomyBoundaryRequest): Promise<BoundaryAnswer> {
  const open = refuseOpenText(request);
  if (open !== null) return open;
  return withRun<BoundaryAnswer>(input, async (run, bound) => {
    const asked: Asked = { run, input: bound, anywhere: input.exec, boundary, request, ...await readHeadAt(bound, "HEAD") };
    const held = await stopOnOwed(asked) ?? await stopOnGrant(asked);
    if (held !== null) return held;
    // with no grant in force an overlap is advice, which the check before an open gives
    return run.standing.release === null ? atAct(asked) : atOverlapOrAct(asked);
  });
}

function atAct(asked: Asked): Answer {
  if (asked.boundary === "merge") return atMerge(asked);
  return asked.boundary === "commit" ? atCommit(asked) : atPublish(asked);
}

/** break out where other work in flight changes a path of this change that nobody has answered for, and go to the act where none does */
async function atOverlapOrAct(asked: Asked): Answer {
  const { run: { text }, input: { store, checkoutRoot, identity }, anywhere, boundary, head } = asked, { settings } = await readConfigSettings(checkoutRoot);
  const { overlaps, unsettled } = await readRunOverlap({ store, exec: anywhere, checkoutRoot, identity, baseBranch: settings["branch.base"], head }), fresh = findNewOverlaps(text, overlaps);
  const answer = await (fresh.length === 0 ? atAct(asked) : logStop(asked, stopForOverlaps(fresh, { boundary, level: "merge-ready", head })));
  return answer === "moved-on" || answer.outcome !== "answered" || unsettled.length === 0 ? answer : { ...answer, next: { ...answer.next, text: `${answer.next.text} ${describeUnsettled(unsettled)}` } };
}

/** tell the session what the read could not show, which is no stop and no sign that nothing overlaps. one cause can leave a gap for each work item, so a few stand for the rest */
function describeUnsettled(unsettled: readonly string[]): string {
  const gaps = [...unsettled.slice(0, SHOWN_GAPS), ...unsettled.length > SHOWN_GAPS ? [`And ${unsettled.length - SHOWN_GAPS} more.`] : []];
  return ["ARC could not read all of the other work in flight here, so an overlap may be missing from this answer:", ...gaps.map(gap => `- ${gap}`), "That stops nothing now, and the next boundary reads it again."].join("\n");
}
const SHOWN_GAPS = 3;

// what the log says comes first, whatever has become of the grant

async function stopOnOwed(asked: Asked): Promise<BoundaryAnswer | null> {
  const { standing: { owed }, facts: { unansweredStops: [stop] } } = asked.run;
  if (owed.status === "whole") return stop === undefined ? null : putAgain(asked, stop);
  const names = owed.unknown.map(({ id }) => id ?? "one with no ID").join(", "), way = unreadRecordRemedy("the autonomy log");
  const reason = `The log of this Errand's run holds ${owed.unknown.length === 1 ? "an entry" : `${owed.unknown.length} entries`} that this version of ARC does not know: ${names}.`;
  return stopUnlogged(asked, { kind: "unread-log", reason, report: `**The run waits for an update of ARC.** ${asText(reason)} It could be a stop or the end of the run, so nothing goes ahead before ARC can read it. ${way}\n\nNo answer is asked of you.`,
    next: `Nothing was logged. ${way} Then ask this boundary again. Until then arc autonomy note, answer and set task still write.` });
}

/** give a stop that has no answer as it was logged, in any session and from any boundary. nothing is written */
async function putAgain(asked: Asked, stop: LoggedEntry<AutonomyStop>): Promise<BoundaryAnswered> {
  const { run, input } = asked, waiting = run.facts.unansweredStops.filter(({ id }) => id !== stop.id), barred = await refuseWrite(run, input);
  const report = stop.kind === "merge" ? await composeRunMerge(asked, stop, { host: accountOf(asked, stop.request), review: await readRunReview(asked), waiting }) : composeBoundaryAsk(stop, await readAskFacts(asked, { waiting }));
  return stopped(asked, { stop, report, written: [], more: [...stop.boundary !== null || stop.kind === "break-out" ? [] : ["A session composed this ask, and the log keeps its reason alone. Where you have that whole ask, put it below the report."], ...isFixAsk(stop) ? [FIX_ASK_ANSWERS] : [],
    ...barred === null ? [] : [`An answer can't be recorded from here as things are. ${barred.condition} ${barred.remedy.text}`]] });
}

/** what this call's own result says of a merge that was asked about before, where it is for that same merge */
function accountOf({ run: { errand }, request, head }: Asked, about: ReadyMerge["request"]): MergeAccount | null {
  const ready = readReadyMerge(request.result, { head, claimId: errand.record.claimId });
  return ready.outcome === "ready" && canonicalize(ready.request) === canonicalize(about) ? ready.account : null;
}

// then a grant that stands and releases nothing

async function stopOnGrant(asked: Asked): Promise<BoundaryAnswer | "moved-on" | null> {
  const { run, input, head, boundary } = asked, { standing } = run;
  const stop = { type: "stop", kind: "suspension", boundary, level: "merge-ready", head, imposedBy: "arc", decision: true } as const;
  if (standing.state === "unreadable") return stopUnlogged(asked, { kind: "unread-grant", reason: standing.condition, report: composeBoundaryAsk({ ...stop, reason: standing.condition }, await readAskFacts(asked)),
    next: `Show the person the report whole and unchanged. Nothing was logged, and no answer can be recorded before ARC can read the grant. ${standing.remedy.text} To end the run without that, once they say so, run arc autonomy set task.` });
  // only the clone that has the run can go on with it, so this one has no question to put
  if (standing.run?.here === false) return refuseWrite(run, input);
  if (standing.state === "in-conflict") return logStop(asked, { ...stop, reason: standing.condition });
  return standing.state === "suspended" ? logStop(asked, ...suspend(asked, standing)) : null;
}

/** the stop of a suspended grant, after the change that suspended it where the log does not hold that yet */
function suspend({ boundary, head, run: { standing: { records: { grant } } } }: Asked, { changed, logged }: Extract<GrantState, { state: "suspended" }>): readonly [AutonomyStop, { before: readonly AutonomyEntry[] }] {
  const known = logged.flatMap(({ coordinates }) => coordinates), added = changed.filter(name => !known.includes(name));
  const reason = changed.length === 0 ? ["The grant was suspended, and nobody has let the run go on since.", ...logged.filter(isAboutPublication).map(each => each.reason)].join(" ")
    : `The grant is suspended, since ${changed.length === 1 ? "this" : "these"} changed after it was given: ${changed.map(name => COORDINATE_NAMES[name]).join(", ")}.`;
  const byChoice = changed.length > 0 && changed.every(name => SUSPENDING_SETTINGS.some(setting => setting === name));
  return [{ type: "stop", kind: "suspension", boundary, reason, level: "merge-ready", head, imposedBy: byChoice ? "setting" : "arc", decision: true },
    { before: added.length === 0 || grant.status !== "whole" ? [] : [{ type: "change", kind: "suspended", grant: grant.grant.id, verb: `arc autonomy boundary ${boundary}`, reason, coordinates: added }] }];
}

// then the act itself, by the one check that every acting command makes

async function atCommit(asked: Asked): Answer {
  const { run: { text, errand, standing }, input, head, boundary } = asked, level = await readLevelFacts(input, standing.state), { next, unconfirmed } = await chooseDecision(asked);
  const checked = await checkAct(asked, { kind: "commit", target: { parent: head }, ...next === null ? {} : { decision: next.decision.id } }, level);
  if (checked.outcome === "refused") return onRefusal(asked, checked, level);
  if (checked.released.by === "person" && !coversCommit(text, head, await readCommitLine(input, text, head))) return putGate(asked);
  const { store, now, random } = input, entered = await enterAutonomyAct({ admission: checked }, { store, now, random, provenance: { verb: "autonomy-boundary", lifecycleAction: "boundary" } });
  if (entered.outcome === "refused") return entered.changed === true ? "moved-on" : refusalOf(entered, errand);
  return goOn(asked, { command: { argv: await readCommitCommand(input) }, by: checked.released, written: entered.act === null ? [] : [{ id: entered.act, type: "act", kind: boundary }],
    text: next !== null ? `The provisional decision ${next.decision.id} goes first, and its own commit is released on top of ${head}. Commit these files with the command and no others: ${nameFiles(next)}. Then ask this boundary again for the rest of the work.`
      : [`The commit is released on top of ${head}. Run the command with your message file and its other arguments, then go on.`, ...unconfirmed.map(each => `The log has no answer to the provisional decision ${each.decision.id} (${nameFiles(each)}), `
        + "so it takes no commit of its own. Where the person did confirm it, log that first and ask this boundary again before you commit.")].join(" ") });
}

function nameFiles({ files }: PlannedDecision): string { return files.map(file => JSON.stringify(file)).join(", "); }

/**
 * choose the decision whose own commit comes next, which only an act under a grant can name
 * @returns it, or null for the change's own commit, with the decisions that would have come first had they been confirmed
 */
async function chooseDecision({ run: { standing, text }, input, head }: Asked): Promise<{ readonly next: PlannedDecision | null; readonly unconfirmed: readonly PlannedDecision[] }> {
  const held = standing.release === null ? [] : listHeldDecisions(text, head);
  if (held.length === 0) return { next: null, unconfirmed: [] };
  const { changed, added } = await readUncommitted(input.exec), uncommitted = [...changed, ...added];
  const plan = (confirmed: boolean): readonly PlannedDecision[] => planDecisionCommits(held.filter(each => each.confirmed === confirmed), uncommitted), [next] = plan(true);
  return next === undefined ? { next: null, unconfirmed: plan(false) } : { next, unconfirmed: [] };
}

async function readCommitCommand({ exec, checkoutRoot }: RunLogInput): Promise<string[]> {
  const here = { exec, cwd: checkoutRoot }, [optedIn, commit, push] = await Promise.all([resolveReleaseOptedIn(here), resolveCommitInterlock(here), resolvePushInterlock(here)]);
  const { taskCommit } = resolveReleaseRouting({ releaseOptedIn: optedIn.value === "true", commitInterlock: commit.value, pushInterlock: push.value });
  return taskCommit === "wrapper" ? ["arc", "release", "commit"] : ["git", "commit"];
}

async function atPublish(asked: Asked): Answer {
  const { run, input, request, head, parent } = asked, { standing, text, errand } = run;
  const ready = readReadyPublication(request.result, head), covers = ready.outcome === "ready" ? coversPublication : coversChange;
  // the one ask this boundary gives with no result to go by. a review that was refused leads here too, and an approval of the publication alone is none of it
  if (standing.state === "none" && everHadGrant(run) && !covers(text, { head, parent })) return putGate(asked);
  if (ready.outcome === "refused") return refusalOf(ready, errand);
  const level = await readLevelFacts(input, standing.state), { settings } = await readConfigSettings(input.checkoutRoot);
  const checked = await checkAct(asked, { kind: "publish", target: { repository: ready.repository, base: settings["branch.base"].trim(), head } }, level);
  if (checked.outcome === "refused") return onRefusal(asked, checked, level);
  // the command that opens the change request logs the act itself
  return goOn(asked, { command: carryGeneration(ready.command, checked.released), by: checked.released,
    text: `The publication of ${head} is released, with the push that the command asks for first. Write the change request's title and body to files, put their paths where the command has placeholders, and give it the JSON beside it on stdin.` });
}

async function atMerge(asked: Asked): Answer {
  const { run, request, head, input } = asked, { text, errand, facts, standing } = run;
  const ready = readReadyMerge(request.result, { head, claimId: errand.record.claimId });
  if (ready.outcome === "refused") return refusalOf(ready, errand);
  const differs = everHadGrant(run) ? await checkMergeRequest(ready, run, input) : null;
  if (differs !== null) return refusalOf(differs, errand);
  const other = await suspendOnOther(asked, ready.request) ?? stopOnCorrection(asked);
  if (other !== null) return other;
  if (!releasesMerge(text, ready.request)) return askMerge(asked, ready);
  const checked = await checkAct(asked, { kind: "merge", target: ready.request }, await readLevelFacts(input, standing.state));
  if (checked.outcome === "refused" && checked.reason === "decision-owed") return stopUnlogged(asked, { kind: "decision-owed", reason: checked.condition, waiting: listWaiting({ unansweredStops: [], owedDecisions: facts.owedDecisions }),
    report: composeStopReport({ ...await readAskFacts(asked), changed: "", checks: [], finding: { found: "You approved the merge, and a provisional decision still waits for your word." }, question: "Do you confirm each decision above, or reverse it? The merge you approved goes ahead once each is confirmed." }), next: RELAY });
  if (checked.outcome === "refused") return refusalOf(checked, errand);
  return goOn(asked, { command: carryGeneration(ready.command, checked.released), by: checked.released,
    text: "The person approved this exact merge. Run the command with the JSON beside it on stdin." });
}

/** suspend the run where its merge is of another change request than the grant names, and stop there as for every suspension */
async function suspendOnOther(asked: Asked, request: MergeStop["request"]): Promise<BoundaryAnswer | null> {
  const { run: { standing: { release, records: { grant } } }, input, anywhere, boundary } = asked, reason = release === null || grant.status !== "whole" ? null : describeOtherRequest(grant.grant, request);
  if (reason === null || grant.status !== "whole") return null;
  const suspended = await suspendByPublication(input, { grant: grant.grant.id, verb: `arc autonomy boundary ${boundary}`, reason });
  if (suspended.outcome === "refused") return suspended;
  const stopped = await askBoundary({ ...input, exec: anywhere }, boundary, asked.request);
  return stopped.outcome === "refused" ? stopped : { ...stopped, written: [{ id: suspended.entry, type: "change", kind: "suspended" }, ...stopped.written] };
}

/** bring the correction of a reversed decision before anything is asked or released, since a yes could not release it either */
function stopOnCorrection(asked: Asked): BoundaryAnswered | null {
  const undone = asked.run.facts.reversals.filter(({ done }) => done.length === 0).map(({ of }) => of).join(", ");
  return undone === "" ? null : stopUnlogged(asked, { kind: "correction-owed", reason: `A decision the person reversed has no correction logged: ${undone}.`, report: "",
    next: `Make the correction first, and log it with arc autonomy note as a correction with reverses set to ${undone}. Then ask this boundary again.` });
}

async function askMerge(asked: Asked, { request, command, account }: ReadyMerge): Answer {
  const { run, head } = asked, { level } = await readLevelFacts(asked.input, run.standing.state);
  const stop: MergeStop = { type: "stop", kind: "merge", boundary: "merge", reason: "The merge waits for a person's approval.", level, head, imposedBy: "arc", decision: run.facts.owedDecisions.length > 0, request };
  if (everHadGrant(run)) return askRunMerge(asked, stop, account);
  return askUnlogged(asked, stop, `run ${command.argv.join(" ")} with the JSON of your result's continuation.stdin on its stdin`, account);
}

/** ask for the merge of a run, or of one that has ended, once review has settled or was stopped. review that is still open gets no ask, and says what it needs */
async function askRunMerge(asked: Asked, stop: MergeStop, host: MergeAccount): Answer {
  const review = await readRunReview(asked), open = refuseOpenReview(review.answer);
  return open !== null ? refusalOf(open, asked.run.errand) : logStop(asked, stop, { report: await composeRunMerge(asked, stop, { host, review }) });
}

async function composeRunMerge(asked: Asked, stop: MergeStop, { host, review, waiting = [] }: { host: MergeAccount | null; review: ReviewAccount; waiting?: readonly LoggedEntry<AutonomyStop>[] }): Promise<string> {
  return composeMergeAsk(stop, { ...await readMergeAskFacts(asked, review), host, waiting: waiting.map(describeWaiting), changed: asked.request.changed });
}

type Released = ActAdmission["released"];
/** hand the generation on in the command's own request, where a grant released the act */
function carryGeneration({ argv, stdin }: ActCommand, by: Released): ActCommand {
  return { argv, stdin: by.by === "person" ? stdin : { ...stdin as object, autonomyGeneration: by.generation } };
}

function checkAct<Act extends Exclude<AutonomyAct, ReviewAct>>({ run: { errand, standing }, input: { store, checkoutRoot, exec, identity }, boundary }: Asked, act: Act, settings: LevelRuleFacts): Promise<ActAdmission<Act> | ActRefusal> {
  return checkReadAct({ store, checkoutRoot, exec, identity, owner: errand.owner },
    { act, namedBy: `arc autonomy boundary ${boundary}`, generation: standing.release?.generation ?? null, approval: null }, { standing, settings });
}

/** turn what holds an act into its stop, and pass any other refusal on */
async function onRefusal(asked: Asked, refused: ActRefusal, level: LevelRuleFacts): Answer {
  const { boundary, head, run: { errand, facts } } = asked;
  if (refused.reason === "act-not-listed") return { ...refusalOf(refused, errand), remedy: { text: "Ask the person for a new run, whose text lists that act, with arc autonomy set merge-ready. Nothing was logged." } };
  const decision = decideAutonomyRelease(boundary, level);
  if (refused.reason !== "held" || decision.state !== "held" || decision.by !== "setting") return refusalOf(refused, errand);
  // a ceiling that was lowered suspends the grant, which only reading it again shows
  if (decision.setting === "autonomy.ceiling") return "moved-on";
  // someone else's words in a setting are cut to what an entry holds
  return logStop(asked, { type: "stop", kind: "progress", boundary, reason: `${describeHold(decision).slice(0, 1_000)}, which holds this ${nameAct(boundary)}.`, level: level.level, head, imposedBy: decision.cause === "unset" ? "arc" : "setting", decision: facts.owedDecisions.length > 0 });
}

/** put the change gate: to an Errand whose grant ended as the gate it passed over, and to one that never had a grant as today's */
async function putGate(asked: Asked): Answer {
  const { run, boundary, head, input } = asked, before = nameAct(boundary), ended = everHadGrant(run);
  const stop = { type: "stop", kind: "progress", boundary, level: "task", head, imposedBy: "arc", decision: run.facts.owedDecisions.length > 0,
    reason: ended ? `The run of this Errand has ended, and no answer covers ${boundary === "publish" ? "this change as it stands" : `this ${before}`}. So the change gate that the run passed over is due now.` : `The change is complete, and its change gate comes before its ${before}.` } as const;
  return ended ? logStop(asked, stop) : askUnlogged(asked, stop, `commit with ${(await readCommitCommand(input)).join(" ")}`);
}

function nameAct(boundary: Boundary): string { return boundary === "publish" ? "publication" : boundary; }

// each answer, made in one place

const RELAY = "Show the person the report whole and unchanged. Before you act on what they say, record it: run the command for their choice, with their own words on stdin. Then ask this boundary again. Nothing is released before that.";

function goOn({ run: { errand } }: Asked, { command, by, text, written = [] }: { command: ActCommand; by: Released; text: string; written?: readonly WrittenEntry[] }): BoundaryAnswered {
  return { outcome: "answered", errand, state: "continue", stop: null, report: "", next: { text, command, waiting: [], generation: by.by === "grant" ? by.generation : null }, written };
}

/** log a stop with what comes before it, and give its ask. it is composed first, so that an ask that can't be put together leaves no stop behind it */
async function logStop(asked: Asked, stop: AutonomyStop, { before = [], report: composed }: { readonly before?: readonly AutonomyEntry[]; readonly report?: string } = {}): Answer {
  const { run, input } = asked, report = composed ?? composeBoundaryAsk(stop, await readAskFacts(asked)), draw = { at: input.now(), random: input.random }, written: WrittenEntry[] = [];
  let { text: log } = run, id = "";
  for (const entry of [...before, stop]) {
    ({ id, log } = logEntry(log, entry, draw));
    written.push({ id, type: entry.type, kind: "kind" in entry ? entry.kind : entry.type });
  }
  if (log === null) throw new Error("A log that was just added to has no text");
  const wrote = await writeRunLog(input, run, { log }, "boundary");
  return wrote === "written" ? stopped(asked, { stop: { ...stop, id }, report, written }) : wrote;
}

function stopped({ run: { errand, facts: { owedDecisions } }, request: { checks = [] } }: Asked, { stop, report, written, more = [] }: { stop: LoggedEntry<AutonomyStop>; report: string; written: readonly WrittenEntry[]; more?: readonly string[] }): BoundaryAnswered {
  return { outcome: "answered", errand, state: stop.kind === "break-out" ? "break-out" : "stop", stop: { entry: stop.id, kind: stop.kind, reason: stop.reason }, report, written,
    next: { text: [RELAY, ...stop.kind === "merge" ? [MERGE_ASK_ANSWERS] : [], ...stop.kind === "merge" && checks.length > 0 ? ["The checks you gave are not in the report: at a merge the host's own answer says how they ended."] : [], ...more].join(" "), command: null, waiting: listWaiting({ unansweredStops: [stop], owedDecisions }), generation: null } };
}

function stopUnlogged({ run: { errand } }: Asked, { kind, reason, report, next, waiting = [] }: { kind: BoundaryStop["kind"]; reason: string; report: string; next: string; waiting?: readonly WaitingEntry[] }): BoundaryAnswered {
  return { outcome: "answered", errand, state: "stop", stop: { entry: null, kind, reason }, report, next: { text: next, command: null, waiting, generation: null }, written: [] };
}

/** put today's ask to an Errand that never had a grant, whose log stays empty. so the answer is the person's word alone */
async function askUnlogged(asked: Asked, stop: AutonomyStop, way: string, merge: MergeAccount | null = null): Promise<BoundaryAnswered> {
  return stopUnlogged(asked, { kind: stop.kind, reason: stop.reason, report: composeBoundaryAsk(stop, await readAskFacts(asked, { merge })),
    next: `Show the person the report whole and unchanged. This Errand never had a grant, so nothing was logged and no answer is. Once they approve, ${way}. An approval they gave for exactly this already, as with a review's findings, still stands.` });
}

function refusalOf({ reason, condition, remedy }: ActRefusal | ResultRefusal, errand: HeldErrand): RunRefusal { return { outcome: "refused", reason, condition, remedy, errand }; }

/** read what an ask shows beside its stop */
async function readAskFacts({ run: { standing, text: log }, input, request: { checks, changed } }: Asked, { waiting = [], merge = null }: { waiting?: readonly LoggedEntry<AutonomyStop>[]; merge?: MergeAccount | null } = {}): Promise<AskFacts> {
  const { exec, checkoutRoot } = input, { records: { grant } } = standing, { settings } = await readConfigSettings(checkoutRoot);
  const [level, span] = await Promise.all([readLevelFacts(input, standing.state),
    readAutonomySpan({ exec, checkoutRoot, log, spanStart: grant.status === "whole" ? grant.grant.spanStart : null, baseBranch: settings["branch.base"] })]);
  return { level, log, span, state: standing, merge, checks, changed, waiting: waiting.map(describeWaiting),
    review: { sources: readSources(settings["review.standard_sources"]), passCeiling: settings["review.standard_max_passes"] } };
}

function describeWaiting(stop: LoggedEntry<AutonomyStop>): WaitingStop { return { reason: stop.reason, ...stop.kind === "break-out" ? { recommendation: stop.recommendation } : {} }; }

function readSources(setting: string): readonly string[] | null { try { return parseReviewSourceIds(setting); } catch { return null; } }

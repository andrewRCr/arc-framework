/** what a person reads where a boundary stops, composed from the stop as its log holds it, so that any session can put it to them again */
import { sourceAwaitingPullRequest } from "../../scripts/review-gate/policy/review-source-eligibility.js";
import type { AutonomyStop } from "../store/kinds/autonomy-log/index.js";
import { describeHold } from "./act-decision.js";
import type { MergeAccount } from "./boundary-act.js";
import { afterYes, composeBreakOut } from "./break-out.js";
import { listHeldDecisions, planDecisionCommits } from "./commit-approval.js";
import { COORDINATE_NAMES } from "./coordinates.js";
import { decideAutonomyRelease, type SettingHold } from "./level-rule.js";
import type { LoggedSuspension } from "./log-reading.js";
import { isFixAsk } from "./offered-answers.js";
import type { GrantState } from "./standing.js";
import { asCode, asText, composeStopReport, shorten, type StopCheck, type StopFacts } from "./stop-report.js";

/** who reviews a change in this project, and how often, as its settings have it now */
export interface ReviewTerms {
  /** the sources in their order, none where review is switched off, or null where the setting can't be read */
  readonly sources: readonly string[] | null;
  readonly passCeiling: string;
}

/** everything an ask is composed from beside its stop, each as read now */
export interface AskFacts extends StopFacts {
  /** what has become of the grant, which says where an answer leads */
  readonly state: GrantState;
  readonly review: ReviewTerms;
  /** what the session handed over for this call, left out where it handed over none */
  readonly changed?: string | undefined;
  readonly checks?: readonly StopCheck[] | undefined;
  /** what review and the host said of the merge asked about, or null where this call brought no result for it */
  readonly merge: MergeAccount | null;
}

/** compose the whole ask of a stop, the same whether it is logged now or was logged before */
export function composeBoundaryAsk(stop: AutonomyStop, facts: AskFacts): string {
  const shown = { ...facts, changed: facts.changed ?? "", checks: facts.checks ?? [] };
  if (stop.kind === "break-out") return composeBreakOut(stop, facts.state.state, shown);
  if (stop.kind === "merge") return composeAsk(composeStopReport(shown), describeMerge(stop.request, { baseTip: facts.merge?.baseTip ?? null, host: facts.merge, review: facts.merge?.review ?? null }), askMerge(stop.request));
  const report = composeStopReport({ ...shown, finding: { found: stop.reason } });
  if (stop.kind === "suspension") return composeAsk(report, null, askAboutGrant(facts.state));
  // a level of task hands nothing over, so a boundary's own stop there is the change gate
  if (stop.boundary !== null && stop.level === "task") return composeAsk(report, describeReview(facts.review), askAtGate(stop, facts));
  if (isFixAsk(stop)) return composeAsk(report, null, askForFixes(stop, facts));
  return composeAsk(report, null, stop.boundary === null ? askAgain(facts.state) : askHeldAct(stop, facts));
}

function composeAsk(report: string, more: string | null, question: readonly string[]): string {
  return [report, ...more === null ? [] : [more], `**Question:** ${question.filter(sentence => sentence !== "").join(" ")}`].join("\n\n");
}

const OR_ELSE = "You can also ask for something else, or end the run.";

/** put an ask again that a session composed, of which the log keeps the reason alone */
function askAgain({ state }: GrantState): string[] { return [`Shall the work go on? ${afterYes(state)} ${OR_ELSE}`]; }

/** put an ask for a look's fixes again. a yes covers their commit, its review and its publication only where no grant does */
function askForFixes({ head }: AutonomyStop, facts: AskFacts): string[] {
  const { state } = facts.state, asks = "Do you approve the fixes that this ask names?";
  if (state !== "none") return [asks, afterYes(state), "You can also have none of them made, ask for something else, or end the run."];
  return [asks, `A yes ${releaseOneCommit("them", head)}`, MERGE_APART, describeMove(head, facts), "You can also have none of them made, or ask for something else."];
}

/** say what an answer releases where no grant does, in the words of every ask that gives it: one commit on top of its head, and what that commit takes with it */
export function releaseOneCommit(what: string, head: string): string { return `releases one commit of ${what} on top of ${asCode(shorten(head))}, the review that owes, and its publication.`; }

const MERGE_APART = "The merge is asked about on its own, with what review then says.";

function askHeldAct({ boundary, head }: AutonomyStop, facts: AskFacts): string[] {
  const at = asCode(shorten(head));
  return [
    ...boundary === "publish" ? [`Do you approve publishing this change? A yes pushes ${at} and opens its change request, or brings the open one to it. It merges nothing.`]
      : [`Do you approve committing this work? ${describeCommits(head, facts)}`, ...describeLaterHolds(facts)], describeMove(head, facts), afterYes(facts.state.state), OR_ELSE,
  ];
}

/** say which commits one yes releases: each provisional decision's own, where a grant can name it, and then the change's */
function describeCommits(head: string, { log, state, span: { uncommitted: { changed, added } } }: AskFacts): string {
  const at = asCode(shorten(head)), own = state.state === "none" ? [] : planDecisionCommits(listHeldDecisions(log, head), [...changed, ...added]).map(({ files }) => files.map(asCode).join(", "));
  if (own.length === 0) return `A yes releases one commit, on top of ${at}, and pushes nothing.`;
  const first = own.length === 1 ? `The provisional decision in ${own.join("")} goes first, in a commit of its own once it is confirmed`
    : `The provisional decisions go first, each in a commit of its own once it is confirmed (${own.join("; then ")})`;
  return `A yes releases this work on top of ${at}, and pushes nothing. ${first}. The rest follows in one more commit.`;
}

/** say which later acts come back to the person, and what holds them */
function describeLaterHolds({ level }: AskFacts): string[] {
  const commit = decideAutonomyRelease("commit", level), push = decideAutonomyRelease("publish", level);
  const heldBy = (decision: typeof commit): SettingHold | null => decision.state === "held" && decision.by === "setting" ? decision : null, commits = heldBy(commit), pushes = heldBy(push);
  return [
    commits === null ? "" : `Each later commit is asked about as well, since ${asText(describeHold(commits))}.`,
    pushes === null ? "" : `The push before publication is asked about on its own, since ${asText(describeHold(pushes))}.`,
  ];
}

/** say that an answer comes late, where the branch has gone on since the stop was shown */
export function describeMove(head: string, { span: { to } }: Pick<AskFacts, "span">): string {
  return to === head ? "" : `The branch has moved on since this was first asked, to ${asCode(shorten(to))}. So a yes alone releases nothing now, and the act is asked about again there.`;
}

/** put today's change gate, for a change that no grant covers now */
function askAtGate({ boundary, head }: AutonomyStop, facts: AskFacts): string[] {
  const at = asCode(shorten(head)), time = describePublicationTime(facts.review);
  return [boundary === "commit" ? `Do you approve this change as it stands? A yes releases its commit on top of ${at}, the review it owes, and its publication ${time}.`
    : `Do you approve this change as it stands at ${at}? A yes releases the review it still owes and, where it is not published yet, its publication ${time}.`,
  MERGE_APART, describeMove(head, facts), "You can also ask for something else."];
}

function describePublicationTime({ sources }: ReviewTerms): string {
  if (sources === null) return "once it is reviewed";
  if (sources.length === 0) return "with review off";
  const hosted = sourceAwaitingPullRequest({ sources, lane: "standard", scope: "whole-target", pullRequest: null });
  return hosted === undefined ? "once its local review is clean" : `before its review, since ${asCode(hosted)} reads the change request`;
}

function describeReview({ sources, passCeiling }: ReviewTerms): string {
  if (sources === null) return "**Review:** this project's `review.standard_sources` can't be read, so this can't say who reviews the change.";
  if (sources.length === 0) return "**Review:** switched off in this project, so nobody reviews this change.";
  return `**Review:** ${sources.map(asCode).join(", then ")}, in the project's order. Whether this change has to be reviewed is decided from the change itself. Each fix you approve gets a fresh read. `
    + `At most ${asText(passCeiling)} complete passes are spent.`;
}

/** whether a logged suspension is about where the run publishes. what the host alone shows is in its reason, and no clone can compare it */
export function isAboutPublication({ coordinates }: LoggedSuspension): boolean { return coordinates.includes("publication"); }

/** ask what becomes of a grant that releases nothing, by what holds it now and not by what the stop first found */
function askAboutGrant(state: GrantState): string[] {
  const END = "Or end the run, and the Errand goes on at the stops it has with no grant.";
  if (state.state === "suspended" && state.changed.length > 0) return [`Shall the run go on? It can, under the same grant, once what changed is put back: ${state.changed.map(name => COORDINATE_NAMES[name]).join(", ")}. `
    + "Or approve the run as things are now, and you are shown its whole text first.", END];
  if (state.state === "suspended" && state.logged.some(isAboutPublication)) return ["Shall the run go on? Everything it was approved for is as it was, as far as this clone can see. Only the host shows a change request, and the run looks there again before it publishes. A yes lets it go on under the same grant, to the merge ask. "
    + "To have another change request taken as this Errand's, end the run and approve a new one.", END];
  if (state.state === "suspended") return ["Shall the run go on? Everything it was approved for is as it was, so a yes lets it go on under the same grant, to the merge ask.", END];
  if (state.state === "in-conflict") return ["Shall the run go on? Two versions of its grant stand, so it takes a new approval, and you are shown the whole text first.", END];
  if (state.state === "unreadable") return ["Shall the run wait until ARC is updated here? If it can read the grant then, the run goes on. You can also approve a new run after that, or end this one now."];
  return state.state === "in-force" ? [`Shall the run go on? Nothing holds its grant any more. ${afterYes("in-force")}`, END]
    : ["The grant this was asked about has ended. Shall the work go on, at the stops it has with no grant?"];
}

type Request = Extract<AutonomyStop, { kind: "merge" }>["request"];
const METHODS: Readonly<Record<Request["method"], string>> = { merge: "with a merge commit", rebase: "by a rebase", squash: "as one squashed commit" };
const VERDICTS: Readonly<Record<MergeAccount["verdict"], string>> = {
  allowed: "it allows the merge", held: "it holds the merge", behind: "the branch is behind its base", conflicted: "the branch conflicts with its base",
  pending: "it has not decided yet", unrecognized: "one this version of ARC does not know",
};

/** what is known of a merge beside its request, each null where this call has no word of it */
export interface MergeEvidence {
  /** the base branch's head as it was last seen */
  readonly baseTip: string | null;
  readonly host: Pick<MergeAccount, "verdict" | "note"> | null;
  /** what review rests on, for an ask that says nothing else of it */
  readonly review: MergeAccount["review"] | null;
}

/** say exactly which merge is asked about, and what the host said of it */
export function describeMerge({ repository, pullRequest, base, head, method }: Request, { baseTip, host, review }: MergeEvidence): string {
  return ["**The merge**\n", `- Change request: #${pullRequest} in ${asCode(repository)}`, `- Head: ${asCode(head)}`,
    `- Into: ${asCode(base)}, ${METHODS[method]}${baseTip === null ? "" : `. Its head was last seen at ${asCode(shorten(baseTip))}, and it can still move before the merge`}`,
    ...review === null ? [] : [`- Review: ${describeCoverage(review)}`],
    host === null ? "- The host's answer: not known to this call, since it brought no result for the merge" : `- The host's answer: ${VERDICTS[host.verdict]}${host.note === null ? "" : `. ${asText(host.note)}`}`].join("\n");
}

function describeCoverage(review: MergeAccount["review"]): string {
  if (review.by === "accepted-risk") return "you accepted its risk, which is no clean result. Later findings stay outside ARC's review";
  if (review.by === "off") return "switched off, so nobody reviewed this change";
  return review.by === "pass" ? `settled, by the complete pass at ${asCode(shorten(review.head))}` : "settled, with nothing left open";
}

/** ask for one exact merge, and say what a yes carries out */
export function askMerge({ pullRequest, base, head }: Request): string[] {
  return [`Do you approve merging change request #${pullRequest} at ${asCode(shorten(head))} into ${asCode(base)}? A yes covers this exact merge and the wait for its checks. `
    + "It lifts the draft lock, carries out the answers to findings that you have approved already, and closes the Errand once it has landed. Any new commit is asked about again.",
  "You can also choose another complete pass of review, or only have the draft lock lifted."];
}

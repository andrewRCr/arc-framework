/** what a person reads where a run asks for its merge, composed from data alone: what needs their word first, then the run as its records have it, and the exact merge last */
import { plural } from "../../scripts/review-gate/core/findings-report.js";
import type { BaseMovement } from "../git/base-drift-types.js";
import { parseAutonomyLog, type AutonomyEntry, type AutonomyStop, type LoggedEntry } from "../store/kinds/autonomy-log/index.js";
import type { ReviewOutcome } from "../store/kinds/review/outcome/schema.js";
import type { MergeAccount } from "./boundary-act.js";
import { askMerge, describeMerge, describeMove, releaseOneCommit } from "./boundary-ask.js";
import { canCoverCorrection } from "./correction-cover.js";
import { describeAutonomyLevel } from "./level-rule.js";
import { readAutonomyLog } from "./log-reading.js";
import { quoteLine } from "./quoted.js";
import { knownFacts, type GrantState } from "./standing.js";
import { joinParts, listUnshownConcerns, renderList, renderOwed, renderRange, renderReversals, renderUncommitted, renderUnread, renderWaiting, shorten,
  type Part, type StopFacts } from "./stop-report.js";

/** a stop that asks for one exact merge */
export type MergeStop = Extract<AutonomyStop, { kind: "merge" }>;

/** what became of one finding, by its name or the place it was found */
export interface ReviewedFinding { readonly name: string; readonly disposition: "fix" | "defer" | "reject" }

/** one look that review made at the change, and how it ended */
export interface ReviewLook {
  readonly source: string;
  readonly head: string;
  readonly pass: number;
  readonly coverage: string;
  readonly outcome: ReviewOutcome["outcome"];
  readonly found: number;
  /** what was approved for each finding, or null where nobody has approved anything yet */
  readonly findings: readonly ReviewedFinding[] | null;
  /** the head its approved fixes were made by, or null where none is on record */
  readonly fixedAt: string | null;
}

/** what review itself answers for a merge of one head */
export type ReviewAnswer =
  | { readonly by: "settled"; /** the head of the look it credits */ readonly head: string | null }
  | { readonly by: "accepted-risk" }
  /** no review is asked for in this project, whatever was made before */
  | { readonly by: "off"; /** the head of a look that still counts */ readonly head: string | null; /** whether a risk the person accepted stands too */ readonly accepted: boolean }
  | { readonly by: "open"; readonly needs: string }
  | { readonly by: "unread"; readonly detail: string };

/** review's account of the change: its answer, and every look on record */
export interface ReviewAccount { readonly answer: ReviewAnswer; readonly looks: readonly ReviewLook[] }

/** one merge commit on the branch, by the head it was made on and the commit it brought in */
export interface BranchMerge { readonly head: string; readonly brought: string }

/** everything the ask is composed from beside its stop, each as the CLI read it for this call */
export interface MergeAskFacts extends StopFacts {
  /** what has become of the grant, which says what a reply releases */
  readonly state: GrantState["state"];
  /** how many commits of the change are older than the run, or null where that can't be told */
  readonly older: number | null;
  /** the merges on the branch since the run started, or null where its start can't be found */
  readonly merges: readonly BranchMerge[] | null;
  readonly review: ReviewAccount;
  /** each thing that the read of other work in flight could not show, as a sentence */
  readonly unsettled: readonly string[];
  /** the base branch's head as this clone holds it, or null where it holds none */
  readonly baseTip: string | null;
  /** what the host said of the merge, or null where this call brought no result for it */
  readonly host: Pick<MergeAccount, "verdict" | "note"> | null;
  /** the changed behavior, in the session's own words and Markdown that the caller has checked */
  readonly changed?: string | undefined;
}

/** compose the whole ask for a run's merge, the same whether its stop is logged now or was logged before. a part with nothing in it is left out */
export function composeMergeAsk(stop: MergeStop, facts: MergeAskFacts): string {
  const { level, log, span, waiting = [], review, unsettled, changed = "" } = facts, reading = readAutonomyLog(log), { owedDecisions, reversals } = knownFacts(reading);
  const concerns = listUnshownConcerns(log), { entries } = parseAutonomyLog(log);
  return joinParts([
    `**${describeAutonomyLevel(level)}**`, renderOff(review, stop.head), renderUnread(reading.status === "whole" ? 0 : reading.unknown.length),
    renderOwed(owedDecisions, span.uncommitted), renderReversals(reversals, new Set(entries.map(({ id }) => id))), renderWaiting(waiting),
    renderList("**Other work in flight could not all be read,** so an overlap with this change may be missing here.", unsettled.map(quoteLine)),
    renderList(concerns.title, concerns.items),
    changed.trim() === "" ? null : `**What changed, in the session's words**\n\n${changed.trim()}`,
    renderRange(span), renderOlder(facts.older), renderMerges(entries, facts.merges), renderReview(review), ...renderEvents(entries), renderUncommitted(span.uncommitted),
    describeMerge(stop.request, { baseTip: facts.baseTip, host: facts.host, review: null }),
    `**Question:** ${[...askMerge(stop.request), describeDecisions(owedDecisions.length, stop, facts), describeMove(stop.head, facts)].filter(sentence => sentence !== "").join(" ")}`,
  ]);
}

const at = (commit: string): string => quoteLine(shorten(commit));

/** say first that nobody is asked to review here, so that no reader takes silence for a clean review */
function renderOff({ answer, looks }: ReviewAccount, head: string): Part {
  if (answer.by !== "off") return null;
  const look = answer.head === null ? undefined : looks.filter(({ head: seen }) => seen === answer.head).at(-1);
  return `**Review is switched off in this project.** ${answer.head === null ? `So no review counts for this head, ${at(head)}.`
    : `One look from before still counts for this head: the one at ${at(answer.head)}${look === undefined ? "" : ` by ${quoteLine(look.source)}`}.`}`;
}

function renderOlder(older: number | null): Part {
  return older === null || older === 0 ? null : `The merge also takes ${plural(older, "commit")} of this change from before the run started.`;
}

type BaseMergeAct = LoggedEntry<Extract<AutonomyEntry, { type: "act"; kind: "base-merge" }>>;
const MET: Readonly<Record<BaseMovement, string>> = {
  overlapping: "It changed paths that this change touches too.", disjoint: "It changed no path that this change touches.",
  unknown: "ARC could not tell whether it changed a path that this change touches.",
};

/** list each merge that brought other work into the branch, with the overlap its act recorded. one that no act recorded was made outside the run's own command */
function renderMerges(entries: readonly LoggedEntry[], merges: readonly BranchMerge[] | null): Part {
  const acts = new Map(entries.filter((entry): entry is BaseMergeAct => entry.type === "act" && entry.kind === "base-merge").map(act => [`${act.target.head} ${act.target.baseCommit}`, act]));
  const made = new Set(merges?.map(({ head, brought }) => `${head} ${brought}`));
  return renderList("**Merged into the branch**", [
    ...[...acts].map(([key, { target: { baseCommit, head }, movement }]) => `${at(baseCommit)} into ${at(head)}. ${MET[movement]}${merges === null || made.has(key) ? "" : " The branch does not hold this merge now."}`),
    ...(merges ?? []).filter(({ head, brought }) => !acts.has(`${head} ${brought}`)).map(({ head, brought }) => `${at(brought)} into ${at(head)}. No entry of the run says what it met.`),
  ]);
}

const DISPOSITIONS: Readonly<Record<ReviewedFinding["disposition"], string>> = { fix: "To fix", defer: "Deferred", reject: "Rejected" };

function renderReview({ answer, looks }: ReviewAccount): Part {
  const end = describeEnd(answer), items = [...looks.map(describeLook), ...end === null ? [] : [end]];
  return renderList("**Review**", items);
}

function describeLook({ source, head, pass, coverage, outcome, found, findings, fixedAt }: ReviewLook): string {
  const ended = outcome === "findings" ? plural(found, "finding") : outcome.replaceAll("-", " ");
  const answered = outcome !== "findings" ? "" : findings === null ? " Nothing has been decided about them yet." : fixedAt === null ? "" : ` The fixes are in ${at(fixedAt)}.`;
  return [`Pass ${pass} by ${quoteLine(source)} at ${at(head)}, ${coverage}: ${ended}.${answered}`,
    ...(findings ?? []).map(({ name, disposition }) => `  - ${DISPOSITIONS[disposition]}: ${quoteLine(name)}`)].join("\n");
}

const ACCEPTED = "**You accepted its risk,** which is no clean result. Later findings stay outside ARC's review.";

/** say how review ended, or null where the ask has opened with that already */
function describeEnd(answer: ReviewAnswer): string | null {
  switch (answer.by) {
    case "settled": return answer.head === null ? "**It is settled,** with nothing left open at this head." : `**It is settled** at this head, by the look at ${at(answer.head)}.`;
    case "accepted-risk": return ACCEPTED;
    case "open": return `**It is open again at this head.** ${quoteLine(answer.needs)}`;
    case "unread": return `**Its answer can't be read here.** ${quoteLine(answer.detail)}`;
    case "off": return answer.accepted ? ACCEPTED : null;
  }
}

/** list what else happened in the run, each kind under its own title */
function renderEvents(entries: readonly LoggedEntry[]): Part[] {
  const deviations = entries.filter(entry => entry.type === "deviation");
  return [
    renderList("**Corrections and deviations**", [
      ...deviations.flatMap(entry => entry.kind === "correction" && !("reverses" in entry) ? [`Correction: ${quoteLine(entry.text)}`] : []),
      ...deviations.flatMap(entry => entry.kind === "signal" ? [`Signal: ${quoteLine(entry.text)}`] : entry.kind === "reading" ? [`Reading: ${quoteLine(entry.text)}`] : []),
      ...listConfirmed(entries)]),
    renderList("**Stops and their answers**", listStops(entries)),
    renderList("**Stalls**", deviations.flatMap(entry => entry.kind === "stall" ? [quoteLine(entry.text)] : [])),
  ];
}

/** each provisional decision the person has confirmed, and has not reversed since */
function listConfirmed(entries: readonly LoggedEntry[]): string[] {
  const choices = (choice: string) => new Set(entries.flatMap(entry => entry.type === "answer" && entry.choice === choice ? [entry.to] : [])), confirmed = choices("confirm"), reversed = choices("reverse");
  return entries.flatMap(entry => entry.type === "deviation" && entry.kind === "provisional" && confirmed.has(entry.id) && !reversed.has(entry.id)
    ? [`Decision you confirmed: ${quoteLine(entry.text)} Chosen: ${quoteLine(entry.chosen)}`] : []);
}

/** each stop that has its answer, by what it said and what the person said to it */
function listStops(entries: readonly LoggedEntry[]): string[] {
  return entries.flatMap(entry => {
    if (entry.type !== "stop") return [];
    const answers = entries.filter(each => each.type === "answer").filter(({ to }) => to === entry.id);
    if (answers.length === 0) return [];
    const overlap = entry.kind === "break-out" ? (entry.overlap ?? []).map(({ workItem, paths }) => ` The work item ${quoteLine(workItem)} touches ${paths.map(quoteLine).join(", ")} too.`).join("") : "";
    const recommended = entry.kind === "break-out" && entry.recommendation !== undefined ? ` Recommended: ${quoteLine(entry.recommendation)}` : "";
    return [`${entry.kind === "break-out" ? "Break-out" : "Stop"} at ${at(entry.head)}: ${quoteLine(entry.reason)}${overlap}${recommended}${answers.map(({ choice, text }) => ` Your answer, ${choice}: ${quoteLine(text)}`).join("")}`];
  });
}

/** say what the decisions above do to the merge, where any waits, and what a reply that reverses one releases. under a grant that is what the grant says, unless the reply ends it */
function describeDecisions(count: number, { head }: MergeStop, { state, log, span: { to } }: MergeAskFacts): string {
  if (count === 0) return "";
  const releases = to === head && canCoverCorrection(log) ? releaseOneCommit("the correction", head) : null;
  return [`${count === 1 ? "The decision above takes its own answer" : "Each decision above takes its own answer"}, and nothing merges before that.`,
    `If you reverse ${count === 1 ? "it" : "one"}, your answer to the merge is recorded as \`go-on\`, which gives no merge.`,
    ...state === "none" && releases !== null ? [`That reply ${releases} Then you are asked for the merge again.`] : ["The correction comes first, and then you are asked for the merge again."],
    ...state === "none" || releases === null ? [] : [`If you end the run with it, that reply ${releases}`]].join(" ");
}

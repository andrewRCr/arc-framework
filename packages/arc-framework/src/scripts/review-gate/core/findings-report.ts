/** deterministic report text for one verified finding set, whichever review produced it */

import { ReviewReportInputError, type ReviewFindingGroup, type ReviewFixTags, type ReviewTriggers } from "./review-report-inputs.js";
import type { FindingDisposition, ReviewSeverity } from "./review-primitives.js";

type FixTag = ReviewFixTags[number]["tag"];
type TriggerClass = ReviewTriggers[number]["class"];

/** the most findings a look writes up; past it the tables still list every one, and a write-up prints on request */
export const WRITE_UP_LIMIT = 25;

interface ReportItemFields {
  locus: string;
  verificationRefs: readonly string[];
  /** absent where no reviewer graded the finding */
  reportedSeverity?: ReviewSeverity;
  reportedNit?: true;
  title?: string;
  issue?: string;
  recommendation: string;
  rationale: string;
  openQuestions: readonly string[];
  /** supplied by a review whose policy blocks on some findings; those come first */
  gating?: "blocking" | "record-only";
}

/** one finding's account and the judgments made on it */
export type ReportItem = ReportItemFields & ({
  sourceVerification: "verified";
  verifiedSeverity: ReviewSeverity;
  verifiedNit?: true;
  cause?: string;
  disposition: FindingDisposition;
} | {
  sourceVerification: "not-supported";
  verifiedSeverity: null;
  disposition: "reject";
});

/** one finding under its report label, with the judgments that are shown and not stored with it */
export interface ReportEntry {
  findingId?: string;
  label: string;
  item: ReportItem;
  /** where the finding's producer holds it, for the evidence line; already safe to show */
  source?: string;
  fails?: string;
  tag?: FixTag;
  trigger?: TriggerClass;
  earlierFindingNote?: string;
  /** the finding repeats a decline that still holds, so its row stands without a write-up */
  declineHolds?: true;
}

/** how one caller's reports treat their text and name a finding's first grade */
export interface ReportStyle {
  text(value: string): string;
  /** whether that text is Markdown, so a block that opens a field needs its own line to read as one */
  markdown: boolean;
  firstGrade: "reviewer graded" | "first graded";
}

/** the report's subject, such as its review position, and the facts shown beside it */
export interface ReportHeader {
  title: string;
  details: readonly string[];
}

/** the caller's reading of the review loop, over one series of critical and major counts per complete pass, if any */
export interface ReportTrend {
  reading: string;
  series: readonly string[];
}

export interface FindingsReportInput {
  /** in the order they are shown */
  entries: readonly ReportEntry[];
  style: ReportStyle;
  groups?: readonly ReviewFindingGroup[];
  header?: ReportHeader;
  trend?: ReportTrend;
  /** every finding the look has, where another read's stand beside these */
  findingCount?: number;
  /** what the session recommends next. its first sentence is the action, shown in bold; the rest gives the reasons */
  recommendation?: string;
  decisions?: readonly string[];
  /** false leaves out the Decisions block, open questions included */
  includeDecisions?: boolean;
  /** the one approval question, naming what approving the set releases */
  closer?: string;
}

const GRADE_SYMBOL = { critical: "🔴", major: "🟠", minor: "🟡" } as const;
const TABLE_HEAD = ["| # | Grade | Finding | Action |", "|---|---|---|---|"];
const TRIGGER_TABLE_HEAD = ["| # | Grade | Trigger | Finding | Action |", "|---|---|---|---|---|"];

/** each trigger class in a status line, where it has no column heading to name it */
const TRIGGER_STATUS: Record<TriggerClass, string> = {
  seen: "trigger already seen",
  "normal-use": "triggered in normal use",
  unusual: "unusual trigger",
  contrived: "contrived trigger",
};

/** a count with its noun, such as `2 fixes` */
export function plural(count: number, noun: string, suffix = "s"): string {
  return `${count} ${noun}${count === 1 ? "" : suffix}`;
}

function displaySeverity(severity: ReviewSeverity, nit: true | undefined): string {
  return `${GRADE_SYMBOL[severity]} ${severity}${nit === true ? " nit" : ""}`;
}

/** verified grade rank, most severe first; an unsupported finding carries no grade and ranks last */
function gradeRank(item: ReportItem): number {
  if (item.sourceVerification === "not-supported") return 4;
  if (item.verifiedSeverity === "minor") return item.verifiedNit === true ? 3 : 2;
  return item.verifiedSeverity === "critical" ? 0 : 1;
}

/**
 * order entries for the decision: blocking first, then by verified grade, then new-design fixes, then as given
 *
 * @param entries - the labelled findings in their source's own order
 */
export function orderReportEntries(entries: readonly ReportEntry[]): ReportEntry[] {
  return [...entries].sort((left, right) =>
    Number(left.item.gating !== "blocking") - Number(right.item.gating !== "blocking")
      || gradeRank(left.item) - gradeRank(right.item)
      || Number(right.tag === "new-design") - Number(left.tag === "new-design"));
}

/**
 * label each finding by the number its reviewer gave it, which ends the finding's identity. when any finding lacks one,
 * or two share one, the whole set takes the reviewer's order instead, so a label never means two things in one report.
 */
export function findingLabels(findings: readonly { findingId: string; sourceOrdinal: number }[]): Map<string, string> {
  const own = findings.map(({ findingId }) => /(?:^|[^A-Za-z0-9])(F[1-9][0-9]*)$/u.exec(findingId)?.[1]);
  const numbered = own.every(label => label !== undefined) && new Set(own).size === own.length;
  return new Map(findings.map(({ findingId, sourceOrdinal }, index) =>
    [findingId, (numbered ? own[index] : undefined) ?? `F${sourceOrdinal}`]));
}

/** each verified grade's count, most severe first, then any unsupported count; a zero count says nothing */
export function gradeCounts(items: readonly Pick<ReportItem, "sourceVerification" | "verifiedSeverity">[]): string[] {
  const counts = { critical: 0, major: 0, minor: 0 };
  let unsupported = 0;
  for (const item of items) {
    if (item.verifiedSeverity === null) unsupported += 1;
    else counts[item.verifiedSeverity] += 1;
  }
  const details = (["critical", "major", "minor"] as const).filter(grade => counts[grade] > 0)
    .map(grade => `${GRADE_SYMBOL[grade]} ${counts[grade]} ${grade}`);
  return unsupported === 0 ? details : [...details, `${unsupported} not supported`];
}

/**
 * ask for the set's approval: its dispositions by action, then what approval releases
 *
 * @param items - every finding's disposition
 * @param releases - the steps approval releases, in order, or none
 */
export function approvalQuestion(
  items: readonly { disposition: FindingDisposition }[], releases: readonly string[], criteriaCount?: number,
): string {
  const counts = { fix: 0, defer: 0, reject: 0 };
  for (const { disposition } of items) counts[disposition] += 1;
  const actions = (["fix", "defer", "reject"] as const).filter(action => counts[action] > 0)
    .map(action => plural(counts[action], action, action === "fix" ? "es" : "s"));
  const dispositions = criteriaCount === undefined ? actions.join(", ")
    : `criteria and code dispositions (${plural(criteriaCount, "criteria finding")}, ${actions.join(", ")} in code)`;
  return `Approve: ${[dispositions, ...releases].join(" → ")}?`;
}

/** what sets a finding apart from one confirmed at its first grade, which needs no verdict of its own */
function renderException(item: ReportItem, style: ReportStyle): string | undefined {
  const first = item.reportedSeverity === undefined ? undefined
    : `${style.firstGrade} ${displaySeverity(item.reportedSeverity, item.reportedNit)}`;
  if (item.sourceVerification === "not-supported") return ["Not supported", ...(first === undefined ? [] : [first])].join(" · ");
  const sameGrade = item.verifiedSeverity === item.reportedSeverity && item.verifiedNit === item.reportedNit;
  return sameGrade ? undefined : first;
}

/** the rubric item a finding fails; a `none` anchor carries its reason in place of an item */
function renderAnchor(fails: string, style: ReportStyle): string {
  return /^none\b/iu.test(fails.trim()) ? style.text(fails) : `fails ${style.text(fails)}`;
}

/** the verified grade; an unsupported finding carries none */
function renderGrade(item: ReportItem): string {
  return item.sourceVerification === "not-supported" ? "—" : displaySeverity(item.verifiedSeverity, item.verifiedNit);
}

/** a fix tag is an advisory display note, never a different disposition */
function renderAction(item: ReportItem, tag?: FixTag): string {
  return item.disposition === "fix" && tag !== undefined
    ? `FIX (${tag.replaceAll("-", " ")})` : item.disposition.toUpperCase();
}

/** the finding's labelled grade, trigger class where the report takes one, title, and action */
function renderRow({ label, item, tag, trigger, earlierFindingNote }: ReportEntry, { withTrigger, writtenUp }: {
  withTrigger: boolean; writtenUp: boolean;
}, style: ReportStyle): string {
  // a write-up gives the repeat itself
  const repeat = writtenUp || earlierFindingNote === undefined ? "" : ` (${style.text(earlierFindingNote)})`;
  // an unescaped `|` would open another cell
  const title = `${item.title === undefined ? "—" : style.text(item.title)}${repeat}`.replaceAll("|", "\\|");
  const cells = [label, renderGrade(item), ...(withTrigger ? [trigger?.replaceAll("-", " ") ?? "—"] : []), title,
    renderAction(item, tag)];
  return `| ${cells.join(" | ")} |`;
}

/** one list item; a later line of the same text stays inside it */
function bullet(value: string): string {
  return `- ${value.replace(/\n(?=[^\n])/gu, "\n  ")}`;
}

/** the recommended action in bold on a line of its own, so a reader finds it at a glance, then its reasons */
function renderRecommendation(value: string, style: ReportStyle): string {
  const [{ segment } = { segment: value }] = new Intl.Segmenter("en", { granularity: "sentence" }).segment(value.trim());
  const lead = segment.trimEnd();
  const rest = value.trim().slice(lead.length);
  // bold inside the bold line would end it early, and a code span holds none
  const action = style.text(lead).replace(/(`+)[\s\S]*?\1|\*\*/gu, match => match === "**" ? "" : match);
  // bold that runs on past the action lost its opening mark there, so its closing one goes too
  const runsOn = lead.replace(/(`+)[\s\S]*?\1/gu, "").split("**").length % 2 === 0;
  const reasons = style.text((runsOn ? rest.replace("**", "") : rest).trim());
  // a list or table reads as one only at the start of a line
  const gap = style.markdown && startsWithBlock(reasons) ? "\n\n" : " ";
  return `**Recommended: ${action}**${reasons === "" ? "" : `${gap}${reasons}`}`;
}

/** the recommendation, then each other choice and open question as a bullet, or nothing when no decision remains */
export function renderDecisions({ recommendation, decisions = [], entries = [], style }: Pick<FindingsReportInput, "recommendation" | "decisions" | "style"> & {
  entries?: readonly ReportEntry[];
}): string[] {
  const lines = [...decisions.map(line => bullet(style.text(line))),
    ...entries.flatMap(({ label, item }) => item.openQuestions.map(question => bullet(`${label}: ${style.text(question)}`)))];
  if (recommendation === undefined) return lines.length === 0 ? [] : [["**Decisions**", ...lines].join("\n")];
  return ["**Decisions**", renderRecommendation(recommendation, style), ...(lines.length === 0 ? [] : [lines.join("\n")])];
}

/** the bolded subject, then each detail beside it on one line */
function renderHeader({ title, details }: ReportHeader, style: ReportStyle): string {
  return [`**${style.text(title)}**`, ...details.map(detail => style.text(detail))].join(" · ");
}

/**
 * the reading leads, so where the review stands reads first; each complete pass's counts follow as a bullet, or one
 * line when no look found a critical or major finding
 */
function renderTrend({ reading, series }: ReportTrend, style: ReportStyle): string {
  const counts = series.length === 0 ? "No critical or major findings at any look."
    : ["Critical and major findings, those sharing a cause key counted once, each full pass then its fix checks:",
      ...series.map(line => `- ${style.text(line)}`)].join("\n");
  return [`**Trend:** ${style.text(reading)}`, counts].join("\n\n");
}

/** whether Markdown opens with a list, quote or table, which reads as one only at the start of a line */
export function startsWithBlock(value: string): boolean {
  return /^(?:(?:[-*+]|\d{1,9}[.)])[ \t]|>|\|)/u.test(value);
}

/** one labelled field of a finding's section */
function renderField(label: string, value: string, style: ReportStyle): string {
  const text = style.text(value);
  return `**${label}:**${style.markdown && startsWithBlock(text) ? "\n\n" : " "}${text}`;
}

/** one paragraph per descriptor field, so each scans on its own line once rendered */
function renderSection({ label, item, fails, tag, trigger, earlierFindingNote }: ReportEntry, style: ReportStyle): string {
  const title = item.title === undefined ? "" : ` — ${style.text(item.title)}`;
  const cause = item.sourceVerification === "verified" && item.cause !== undefined ? `cause \`${item.cause}\`` : undefined;
  const status = [renderGrade(item), renderException(item, style), trigger === undefined ? undefined : TRIGGER_STATUS[trigger],
    renderAction(item, tag), cause,
    fails === undefined ? undefined : renderAnchor(fails, style),
    earlierFindingNote === undefined ? undefined : style.text(earlierFindingNote)].filter(part => part !== undefined);
  const paragraphs = [`### ${label}${title}`, status.join(" · ")];
  if (item.issue !== undefined) paragraphs.push(renderField("Finding", item.issue, style));
  paragraphs.push(renderField("Action", item.recommendation, style), renderField("Detail", item.rationale, style));
  return paragraphs.join("\n\n");
}

/** why a long look's report holds no write-ups, and what the approver can ask for where the set is still theirs to answer */
export function renderWriteUpNote(count: number, { groups, closer }: Pick<FindingsReportInput, "groups" | "closer">): string {
  const omitted = `This look has ${count} findings, so their write-ups are left out.`;
  if (closer === undefined) return omitted;
  return `${omitted} Ask for any of them by number${groups === undefined ? "" : ", a whole group"}, or all of them.`;
}

/**
 * render one finding set: header, a table when there is more than one finding, the finding sections, then, set off
 * from them, the trend and decisions that bear on what comes next, and the approval question last. a look with more
 * findings than are written up keeps every table and leaves the sections out.
 *
 * @returns one standalone Markdown report, without the evidence block
 */
export function renderFindingsReport(input: FindingsReportInput): string {
  const { entries, style, findingCount = entries.length } = input;
  const tail = [
    ...(findingCount > WRITE_UP_LIMIT ? [renderWriteUpNote(findingCount, input)] : []),
    ...(input.trend === undefined ? [] : [renderTrend(input.trend, style)]),
    ...(input.includeDecisions === false ? [] : renderDecisions(input)),
    ...(input.closer === undefined ? [] : [style.text(input.closer)]),
  ];
  return [
    ...(input.header === undefined ? [] : [renderHeader(input.header, style)]),
    ...renderFindingBlocks(input),
    ...(tail.length === 0 ? [] : ["---", ...tail]),
  ].join("\n\n");
}

/** the tables and write-ups of one read's findings, group by group where the author grouped them */
export function renderFindingBlocks({ entries, groups, style, findingCount = entries.length }: Pick<FindingsReportInput,
  "entries" | "groups" | "style" | "findingCount">): string[] {
  const withTrigger = entries.some(({ trigger }) => trigger !== undefined);
  const render = (members: readonly ReportEntry[]): string[] => renderFindingRows(members, { withTrigger, findingCount }, style);
  return groups === undefined ? render(entries) : groups.flatMap(group =>
    [`## Group ${group.groupId} — ${style.text(group.title)}`, ...render(groupMembers(entries, group))]);
}

function groupMembers(entries: readonly ReportEntry[], group: ReviewFindingGroup): ReportEntry[] {
  return entries.filter(({ findingId }) => findingId !== undefined && group.findingIds.includes(findingId));
}

/** a repeat is written up again when it was seen, ordinary use reaches it, or it is no longer declined */
function isWrittenUp({ declineHolds, trigger, item }: ReportEntry, findingCount: number): boolean {
  if (findingCount > WRITE_UP_LIMIT) return false;
  return declineHolds !== true || item.disposition !== "reject" || trigger === "seen" || trigger === "normal-use";
}

function renderFindingRows(entries: readonly ReportEntry[], { withTrigger, findingCount }: { withTrigger: boolean; findingCount: number },
  style: ReportStyle): string[] {
  const writtenUp = entries.filter(entry => isWrittenUp(entry, findingCount));
  return [
    // one finding's write-up says all its row would
    ...(entries.length < 2 && writtenUp.length === entries.length ? [] : [[...(withTrigger ? TRIGGER_TABLE_HEAD : TABLE_HEAD),
      ...entries.map(entry => renderRow(entry, { withTrigger, writtenUp: writtenUp.includes(entry) }, style))].join("\n")]),
    ...(writtenUp.length === 0 ? [] : [renderSections(writtenUp, style)]),
  ];
}

function renderSections(entries: readonly ReportEntry[], style: ReportStyle): string {
  return entries.map(entry => renderSection(entry, style)).join("\n\n---\n\n");
}

/**
 * print the write-ups a session asks for, word for word as a shorter report would show them
 *
 * @param reads - each read's findings in the order its report shows them, with its groups
 * @param names - finding labels or IDs, group IDs, or `all`
 */
export function renderWriteUps(reads: readonly Pick<FindingsReportInput, "entries" | "groups" | "style">[], names: readonly string[]): string {
  const known = new Set(["all", ...reads.flatMap(({ entries, groups = [] }) =>
    [...entries.flatMap(({ label, findingId }) => [label, findingId]), ...groups.map(({ groupId }) => groupId)])]);
  const unknown = names.filter(name => !known.has(name));
  if (unknown.length > 0) {
    throw new ReviewReportInputError(`This look has no finding or group named ${unknown.join(", ")}. In writeUps, give a finding by the `
      + "label its report shows, a group by its ID, or all, then retry.");
  }
  return reads.flatMap(({ entries, groups = [], style }) => {
    const asked = entries.filter(entry => names.some(name => name === "all" || name === entry.label || name === entry.findingId
      || groups.some(group => group.groupId === name && groupMembers([entry], group).length > 0)));
    return asked.length === 0 ? [] : [renderSections(asked, style)];
  }).join("\n\n---\n\n");
}

/**
 * render the evidence behind one finding set, labelled as its report labels each finding
 *
 * @returns one Markdown block with each finding's locus, its producer source where it has one, and what verified it
 */
export function renderFindingsEvidence({ entries, style }: Pick<FindingsReportInput, "entries" | "style">): string {
  return ["**Evidence**", ...entries.map(({ label, item, source }) => `- ${[label, style.text(item.locus),
    ...(source === undefined ? [] : [source]),
    `verified at ${item.verificationRefs.map(ref => style.text(ref)).join(", ")}`].join(" · ")}`)].join("\n");
}

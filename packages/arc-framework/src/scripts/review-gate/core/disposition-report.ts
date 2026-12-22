/** Deterministic human-facing reports over canonical dispositions and their exact producer findings. */

import type { DispositionReportItem, DispositionSet } from "./disposition-records.js";
import { validateDispositionSet } from "./dispositions.js";
import {
  escapeReviewFindingDisplayText,
  NormalizedReviewFindingsSchema,
  type NormalizedReviewFinding,
} from "./finding-records.js";
import type { ReviewFindingGroup, ReviewTriggers } from "./review-report-inputs.js";

function displaySeverity(severity: "critical" | "major" | "minor", nit: true | undefined): string {
  const symbol = { critical: "🔴", major: "🟠", minor: "🟡" }[severity];
  return `${symbol} ${severity}${nit === true ? " nit" : ""}`;
}

type TriggerClass = ReviewTriggers[number]["class"];

/** one rendered finding: its label, canonical item, and producer correspondence */
interface ReportEntry {
  label: string;
  item: DispositionReportItem;
  finding: NormalizedReviewFinding;
  fails?: string;
  tag?: "new-design" | "local-correction";
  trigger?: TriggerClass;
}

/** The report's subject, such as its review position, and the facts shown beside it. */
interface ReportHeader {
  title: string;
  details: readonly string[];
}

/** The caller's reading of the review loop, over one series of critical and major counts per complete pass, if any. */
interface ReportTrend {
  reading: string;
  series: readonly string[];
}

const TABLE_HEAD = ["| # | Grade | Finding | Action |", "|---|---|---|---|"];
const TRIGGER_TABLE_HEAD = ["| # | Grade | Trigger | Finding | Action |", "|---|---|---|---|---|"];

/** each trigger class in a status line, where it has no column heading to name it */
const TRIGGER_STATUS: Record<TriggerClass, string> = {
  seen: "trigger already seen",
  "normal-use": "triggered in normal use",
  unusual: "unusual trigger",
  contrived: "contrived trigger",
};

/** ARC grade rank, most severe first; an unsupported finding carries no ARC grade and ranks last. */
function gradeRank(item: DispositionReportItem): number {
  if (item.sourceVerification === "not-supported") return 4;
  if (item.verifiedSeverity === "minor") return item.verifiedNit === true ? 3 : 2;
  return item.verifiedSeverity === "critical" ? 0 : 1;
}

/** Order canonical findings for the decision: blocking first, then by ARC grade, then canonical order. */
function decisionOrder(items: readonly DispositionReportItem[]): DispositionReportItem[] {
  return items
    .map((item, canonicalIndex) => ({ item, canonicalIndex }))
    .sort((left, right) => Number(left.item.gating !== "blocking") - Number(right.item.gating !== "blocking")
      || gradeRank(left.item) - gradeRank(right.item)
      || left.canonicalIndex - right.canonicalIndex)
    .map(({ item }) => item);
}

/** What sets a finding apart from one confirmed at its reviewer's grade, which needs no verdict of its own. */
function renderException(item: DispositionReportItem): string | undefined {
  const reviewer = displaySeverity(item.reportedSeverity, item.reportedNit);
  if (item.sourceVerification === "not-supported") return `Not supported · reviewer graded ${reviewer}`;
  const sameGrade = item.verifiedSeverity === item.reportedSeverity && item.verifiedNit === item.reportedNit;
  return sameGrade ? undefined : `reviewer graded ${reviewer}`;
}

/** The rubric item a finding fails; a `none` anchor carries its reason in place of an item. */
function renderAnchor(fails: string): string {
  const anchor = escapeReviewFindingDisplayText(fails);
  return /^none\b/iu.test(fails.trim()) ? anchor : `fails ${anchor}`;
}

/** Display text for a table cell, where an unescaped `|` would open another cell. */
function tableCell(value: string): string {
  return escapeReviewFindingDisplayText(value).replaceAll("|", "\\|");
}

/** The verified grade; an unsupported finding carries none. */
function renderGrade(item: DispositionReportItem): string {
  return item.sourceVerification === "not-supported" ? "—" : displaySeverity(item.verifiedSeverity, item.verifiedNit);
}

/** A fix tag is an advisory display note, never a different disposition. */
function renderAction(item: DispositionReportItem, tag?: ReportEntry["tag"]): string {
  return item.disposition === "fix" && tag !== undefined
    ? `FIX (${tag.replaceAll("-", " ")})` : item.disposition.toUpperCase();
}

/** the finding's labelled grade, trigger class where the report takes one, title, and action */
function renderRow({ label, item, tag, trigger }: ReportEntry, withTrigger: boolean): string {
  const title = item.title === undefined ? "—" : tableCell(item.title);
  const cells = [label, renderGrade(item), ...(withTrigger ? [trigger?.replaceAll("-", " ") ?? "—"] : []), title,
    renderAction(item, tag)];
  return `| ${cells.join(" | ")} |`;
}

/** Gather caller-owned decisions and every labelled finding question in one block, or none when nothing remains. */
function renderDecisions(entries: readonly ReportEntry[], decisions: readonly string[] = []): string[] {
  const lines = [...decisions.map(line => `- ${escapeReviewFindingDisplayText(line)}`),
    ...entries.flatMap(({ label, item }) => item.openQuestions
      .map(question => `- ${label}: ${escapeReviewFindingDisplayText(question)}`))];
  return lines.length === 0 ? [] : [["**Decisions**", ...lines].join("\n")];
}

/** The bolded subject, then each detail beside it on one line. */
function renderHeader({ title, details }: ReportHeader): string {
  return [`**${escapeReviewFindingDisplayText(title)}**`, ...details.map(escapeReviewFindingDisplayText)].join(" · ");
}

/**
 * The reading leads, so where the review stands reads first; each complete pass's counts follow as a bullet, or one
 * line when no look found a critical or major finding.
 */
function renderTrend({ reading, series }: ReportTrend): string {
  const counts = series.length === 0 ? "No critical or major findings at any look."
    : ["Critical and major findings, those sharing a cause key counted once, each full pass then its fix checks:",
      ...series.map(line => `- ${escapeReviewFindingDisplayText(line)}`)].join("\n");
  return [`**Trend:** ${escapeReviewFindingDisplayText(reading)}`, counts].join("\n\n");
}

/** One paragraph per descriptor field, so each scans on its own line once rendered. */
function renderSection({ label, item, fails, tag, trigger }: ReportEntry): string {
  const title = item.title === undefined ? "" : ` — ${escapeReviewFindingDisplayText(item.title)}`;
  const cause = item.sourceVerification === "verified" && item.cause !== undefined ? `cause \`${item.cause}\`` : undefined;
  const status = [renderGrade(item), renderException(item), trigger === undefined ? undefined : TRIGGER_STATUS[trigger],
    renderAction(item, tag), cause,
    fails === undefined ? undefined : renderAnchor(fails)].filter(part => part !== undefined);
  const paragraphs = [`### ${label}${title}`, status.join(" · ")];
  if (item.issue !== undefined) paragraphs.push(`**Finding:** ${escapeReviewFindingDisplayText(item.issue)}`);
  paragraphs.push(
    `**Action:** ${escapeReviewFindingDisplayText(item.recommendation)}`,
    `**Detail:** ${escapeReviewFindingDisplayText(item.rationale)}`,
  );
  return paragraphs.join("\n\n");
}

/** The producer source, then ARC's own verification references, kept distinct on one line. */
function renderEvidence({ label, item, finding }: ReportEntry): string {
  const escapedLabel = finding.sourceLabel === undefined
    ? undefined
    : escapeReviewFindingDisplayText(finding.sourceLabel);
  const sourceLabel = escapedLabel === undefined
    ? ""
    : `${escapedLabel}${finding.sourceLabelTruncated === true ? "…" : ""} · `;
  return `- ${label} · ${escapeReviewFindingDisplayText(finding.locus)} · ${sourceLabel}`
    + `source #${finding.sourceOrdinal} · ${escapeReviewFindingDisplayText(finding.evidenceUrlOrId)}`
    + ` · verified at ${item.verificationRefs.map(escapeReviewFindingDisplayText).join(", ")}`;
}

function validateCorrespondence(item: DispositionReportItem, finding: NormalizedReviewFinding): void {
  if (item.locus !== finding.locus
    || item.reportedSeverity !== finding.severity
    || item.reportedNit !== finding.nit) {
    throw new Error(`disposition finding '${item.findingId}' does not match its producer finding`);
  }
}

/** A canonical disposition set and the exact normalized producer findings it covers. */
interface DispositionReportInput {
  dispositionSet: DispositionSet;
  producerFindings: readonly NormalizedReviewFinding[];
  header?: ReportHeader;
  decisions?: readonly string[];
  groups?: readonly ReviewFindingGroup[];
  includeDecisions?: boolean;
  trend?: ReportTrend;
  /** The one approval question, naming what approving the set releases. */
  closer?: string;
  fails?: readonly { findingId: string; fails: string }[];
  tags?: readonly { findingId: string; tag: "new-design" | "local-correction" }[];
  /** one class per verified finding; supplying them adds the trigger column */
  triggers?: ReviewTriggers;
}

/**
 * label each finding by the number its reviewer gave it, which ends the finding's identity. when any finding lacks one,
 * or two share one, the whole set takes the reviewer's order instead, so a label never means two things in one report.
 */
export function findingLabels(findings: readonly NormalizedReviewFinding[]): Map<string, string> {
  const own = findings.map(({ findingId }) => /(?:^|[^A-Za-z0-9])(F[1-9][0-9]*)$/u.exec(findingId)?.[1]);
  const numbered = own.every(label => label !== undefined) && new Set(own).size === own.length;
  return new Map(findings.map(({ findingId, sourceOrdinal }, index) =>
    [findingId, (numbered ? own[index] : undefined) ?? `F${sourceOrdinal}`]));
}

/** validate exact producer correspondence, then label the findings and order them for the decision */
function reportEntries(input: DispositionReportInput): ReportEntry[] {
  const dispositionSet = validateDispositionSet(input.dispositionSet);
  const producerFindings = NormalizedReviewFindingsSchema.parse(input.producerFindings);
  if (dispositionSet.findings.length !== producerFindings.length) {
    throw new Error("disposition report requires exact producer finding correspondence");
  }
  const byId = new Map(producerFindings.map((finding) => [finding.findingId, finding]));
  if (byId.size !== producerFindings.length) {
    throw new Error("disposition report requires unique producer finding identities");
  }
  const labels = findingLabels(producerFindings);
  const entries = decisionOrder(dispositionSet.findings).map((item): ReportEntry => {
    const finding = byId.get(item.findingId);
    if (finding === undefined) {
      throw new Error(`disposition finding '${item.findingId}' has no producer correspondence`);
    }
    validateCorrespondence(item, finding);
    const fails = input.fails?.find(anchor => anchor.findingId === item.findingId)?.fails;
    const tag = input.tags?.find(note => note.findingId === item.findingId)?.tag;
    const trigger = input.triggers?.find(note => note.findingId === item.findingId)?.class;
    return { label: labels.get(item.findingId) ?? `F${finding.sourceOrdinal}`, item, finding,
      ...(fails === undefined ? {} : { fails }), ...(tag === undefined ? {} : { tag }),
      ...(trigger === undefined ? {} : { trigger }) };
  });
  entries.sort((left, right) => Number(left.item.gating !== "blocking") - Number(right.item.gating !== "blocking")
    || gradeRank(left.item) - gradeRank(right.item)
    || Number(right.tag === "new-design") - Number(left.tag === "new-design"));
  return entries;
}

/**
 * Render one labelled disposition set: header, a table when there is more than one finding, the finding sections,
 * then, set off from them, the trend and decisions that bear on what comes next, and the approval question last.
 *
 * @param input - Canonical set, exact producer findings, and optional presentation inputs.
 * @returns One standalone deterministic Markdown report, without the evidence block.
 */
export function renderDispositionReport(input: DispositionReportInput): string {
  const entries = reportEntries(input);
  const withTrigger = entries.some(({ trigger }) => trigger !== undefined);
  const tail = [
    ...(input.trend === undefined ? [] : [renderTrend(input.trend)]),
    ...(input.includeDecisions === false ? [] : renderDecisions(entries, input.decisions)),
    ...(input.closer === undefined ? [] : [escapeReviewFindingDisplayText(input.closer)]),
  ];
  const findings = input.groups === undefined ? renderFindingRows(entries, withTrigger) : input.groups.flatMap(group => [
    `## Group ${group.groupId} — ${escapeReviewFindingDisplayText(group.title)}`,
    ...renderFindingRows(entries.filter(entry => group.findingIds.includes(entry.item.findingId)), withTrigger),
  ]);
  return [
    ...(input.header === undefined ? [] : [renderHeader(input.header)]),
    ...findings,
    ...(tail.length === 0 ? [] : ["---", ...tail]),
  ].join("\n\n");
}

function renderFindingRows(entries: readonly ReportEntry[], withTrigger: boolean): string[] {
  return [
    ...(entries.length < 2 ? [] : [[...(withTrigger ? TRIGGER_TABLE_HEAD : TABLE_HEAD),
      ...entries.map(entry => renderRow(entry, withTrigger))].join("\n")]),
    entries.map(renderSection).join("\n\n---\n\n"),
  ];
}

/**
 * Render the evidence behind one canonical disposition set, labelled as its report labels each finding.
 *
 * @param input - Canonical set, exact producer findings, and optional presentation inputs.
 * @returns One deterministic Markdown evidence block: locus, producer source, and ARC verification per finding.
 */
export function renderDispositionEvidence(input: DispositionReportInput): string {
  const entries = reportEntries(input);
  return ["**Evidence**", ...entries.map(renderEvidence)].join("\n");
}

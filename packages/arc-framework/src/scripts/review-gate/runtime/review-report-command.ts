/** write the findings report for a review that has no recorded result to answer */
import { approvalQuestion, findingLabels, gradeCounts, orderReportEntries, renderFindingsEvidence, renderFindingsReport,
  type ReportEntry, type ReportItem, type ReportStyle, type ReportTrend } from "../core/findings-report.js";
import { leavesNextLook, type ReportedFinding, type ReviewLoopPosition, type ReviewReportEnvelope,
  type ReviewReportRequest } from "../core/review-report-command-schema.js";
import { materialCount } from "../policy/next-pass-facts.js";
import { limitNote } from "./provisional-pass-assessment.js";
import { SHOW_REPORT_WHOLE } from "./response-report.js";

/** each review's name in the header, then the short name that starts its trend lines */
const REVIEW_NAMES: Record<ReviewLoopPosition["kind"], readonly [string, string]> = {
  design: ["Design review", "Design"],
  spec: ["Spec review", "Spec"],
  "task-list": ["Task-list review", "Task-list"],
  amendment: ["Amendment review", "Amendment"],
  criteria: ["Criteria verification", "Criteria"],
};

const STANDALONE_NAMES: Record<Extract<ReviewReportRequest["review"], { kind: "code" }>["run"], string> = {
  "author-self-review": "Author self-review",
  "author-run": "Standard code review — an author's run, not recorded",
  "unknown-runner": "Standard code review — a run whose runner was not established",
  "separation-failure": "Standard code review — a separation failure that was not accepted",
  "replaced-report": "Standard code review — a replaced chunk or seam report",
};

function positionText(review: ReviewReportRequest["review"]): string {
  if (review.kind === "code") return STANDALONE_NAMES[review.run];
  const { loop = 1, pass, round, passLimit, stopReason } = review;
  const look = round === undefined ? `pass ${pass}` : `fix check, round ${round} since pass ${pass}`;
  return `${REVIEW_NAMES[review.kind][0]} — ${loop === 1 ? "" : `loop ${loop}, `}${look}${limitNote(pass, passLimit)}`
    + (stopReason === undefined ? "" : `, ${stopReason}`);
}

/** the looks a fix leaves open, which a recommendation then chooses between; only a planning review has fix checks */
function nextLooks({ kind, pass, round = 0, passLimit }: ReviewLoopPosition): string {
  const fixCheck = kind === "criteria" ? "" : `fix check, round ${round + 1} since pass ${pass}, or `;
  return `${fixCheck}complete pass ${pass + 1}${pass < passLimit ? "" : ", which is over the limit"}`;
}

function decisionLines({ review, findings, recommendation, decisions = [] }: ReviewReportRequest): string[] {
  if (recommendation === undefined) return decisions;
  const next = leavesNextLook(review, findings) ? `After the fix: ${nextLooks(review)}. ` : "";
  return [`${next}Recommended: ${recommendation}`, ...decisions];
}

/** the caller's counts for earlier looks, then this look's own, counted from its findings */
function trendText({ review, findings, trend }: ReviewReportRequest): ReportTrend | undefined {
  if (trend === undefined || review.kind === "code") return undefined;
  const reading = `${trend.reading} — ${trend.rationale}`;
  const current = materialCount(findings.map(reportItem));
  const looks = trend.earlierLooks.map(({ pass, counts }) => ({ pass, counts: counts.map(count => String(count ?? "unknown")) }));
  if (current === 0 && trend.earlierLooks.every(({ counts }) => counts.every(count => count === 0))) return { reading, series: [] };
  const marked = `${current} (this look)`;
  const last = looks.at(-1);
  if (last?.pass === review.pass) last.counts.push(marked);
  else looks.push({ pass: review.pass, counts: [marked] });
  return { reading, series: looks.map(({ pass, counts }) => `${REVIEW_NAMES[review.kind][1]} pass ${pass}: ${counts.join(" → ")}`) };
}

function reportItem(finding: ReportedFinding): ReportItem & { findingId: string } {
  return finding.sourceVerification === "verified" ? finding : { ...finding, verifiedSeverity: null };
}

/**
 * compose a findings report and its evidence from the session's own judgments, reading and storing nothing
 *
 * @param request - the review's position, its judged findings, and what the approver decides beside them
 */
export function composeReviewReport(request: ReviewReportRequest): ReviewReportEnvelope {
  const { review, findings, releases = [] } = request;
  const labels = findingLabels(findings.map(({ findingId }, index) => ({ findingId, sourceOrdinal: index + 1 })));
  const entries = orderReportEntries(findings.map((finding, index): ReportEntry => ({
    label: labels.get(finding.findingId) ?? `F${index + 1}`,
    item: reportItem(finding),
    fails: finding.fails,
    ...(finding.sourceVerification === "verified" ? { tag: finding.tag, trigger: finding.trigger } : {}),
  })));
  const authorGraded = review.kind === "code" && (review.run === "author-self-review" || review.run === "author-run");
  // the session wrote this text itself, so its Markdown is shown rather than escaped
  const style: ReportStyle = { text: value => value, markdown: true, firstGrade: authorGraded ? "first graded" : "reviewer graded" };
  return {
    schemaVersion: 1, diagnostics: [], mode: "review-report", state: "rendered", nextAction: "show-report",
    payload: {
      showReportWhole: SHOW_REPORT_WHOLE,
      dispositionReportText: renderFindingsReport({ entries, style,
        header: { title: positionText(review), details: gradeCounts(entries.map(({ item }) => item)) },
        trend: trendText(request), decisions: decisionLines(request), closer: approvalQuestion(findings, releases) }),
      dispositionEvidenceText: renderFindingsEvidence({ entries, style }),
    },
  };
}

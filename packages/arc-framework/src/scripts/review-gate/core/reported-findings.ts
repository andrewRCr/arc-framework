/** findings a session judged itself, labelled and ordered as their report shows them */
import type { CriteriaResponseProposal } from "./adversarial-record-schema.js";
import { orderReportEntries, type FindingsReportInput, type ReportEntry, type ReportItem, type ReportStyle } from "./findings-report.js";
import type { ReviewFindingGroup } from "./review-report-inputs.js";
import type { ReportedFinding } from "./review-report-command-schema.js";

/** the session wrote this text itself, so its Markdown is shown rather than escaped */
export function sessionTextStyle(firstGrade: ReportStyle["firstGrade"]): ReportStyle {
  return { text: value => value, markdown: true, firstGrade };
}

/** give an unsupported finding the empty grade the report reads */
export function reportItem(finding: ReportedFinding): ReportItem & { findingId: string } {
  return finding.sourceVerification === "verified" ? finding : { ...finding, verifiedSeverity: null };
}

/** label each finding and order them for the decision */
export function reportedEntries(findings: readonly ReportedFinding[], label: (finding: ReportedFinding, index: number) => string): ReportEntry[] {
  return orderReportEntries(findings.map((finding, index): ReportEntry => ({
    findingId: finding.findingId,
    label: label(finding, index),
    item: reportItem(finding),
    fails: finding.fails,
    ...(finding.sourceVerification === "verified" ? { tag: finding.tag, trigger: finding.trigger } : {}),
  })));
}

/** the criteria read's findings under their own IDs, in the groups the author gave that read */
export function criteriaReportRead({ findings }: CriteriaResponseProposal,
  groups: readonly ReviewFindingGroup[] | undefined): Pick<FindingsReportInput, "entries" | "groups" | "style"> {
  const own = groups?.filter(group => group.read === "criteria");
  return { entries: reportedEntries(findings, ({ findingId }) => findingId), style: sessionTextStyle("reviewer graded"),
    ...(own === undefined ? {} : { groups: own }) };
}

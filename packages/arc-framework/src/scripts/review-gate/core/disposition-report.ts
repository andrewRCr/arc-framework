/** Deterministic human-facing reports over canonical dispositions and their exact producer findings. */

import type { DispositionReportItem, DispositionSet } from "./disposition-records.js";
import { validateDispositionSet } from "./dispositions.js";
import {
  escapeReviewFindingDisplayText,
  NormalizedReviewFindingsSchema,
  type NormalizedReviewFinding,
} from "./finding-records.js";
import { findingLabels, orderReportEntries, renderFindingsEvidence, renderFindingsReport, type FindingsReportInput,
  type ReportEntry, type ReportStyle } from "./findings-report.js";
import type { ReviewFindingGroup, ReviewFixTags, ReviewTriggers } from "./review-report-inputs.js";

/** a provider may have written any of a code review's text, so none of it is shown as Markdown */
export const CODE_REVIEW_STYLE: ReportStyle = { text: escapeReviewFindingDisplayText, markdown: false,
  firstGrade: "reviewer graded" };

function validateCorrespondence(item: DispositionReportItem, finding: NormalizedReviewFinding): void {
  if (item.locus !== finding.locus
    || item.reportedSeverity !== finding.severity
    || item.reportedNit !== finding.nit) {
    throw new Error(`disposition finding '${item.findingId}' does not match its producer finding`);
  }
}

/** A canonical disposition set and the exact normalized producer findings it covers. */
interface DispositionReportInput extends Omit<FindingsReportInput, "entries" | "style"> {
  dispositionSet: DispositionSet;
  producerFindings: readonly NormalizedReviewFinding[];
  groups?: readonly ReviewFindingGroup[];
  fails?: readonly { findingId: string; fails: string }[];
  tags?: ReviewFixTags;
  earlierFindingNotes?: ReadonlyMap<string, string>;
  /** the findings that repeat a decline whose reason still holds, over code that has not changed */
  heldDeclines?: ReadonlySet<string>;
  /** one class per verified finding; supplying them adds the trigger column */
  triggers?: ReviewTriggers;
}

/** the producer's own label and reference for a finding, kept apart from ARC's verification of it */
function producerSource(finding: NormalizedReviewFinding): string {
  const label = finding.sourceLabel === undefined ? []
    : [`${escapeReviewFindingDisplayText(finding.sourceLabel)}${finding.sourceLabelTruncated === true ? "…" : ""}`];
  return [...label, `source #${finding.sourceOrdinal}`, escapeReviewFindingDisplayText(finding.evidenceUrlOrId)].join(" · ");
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
  return orderReportEntries(dispositionSet.findings.map((item): ReportEntry => {
    const finding = byId.get(item.findingId);
    if (finding === undefined) {
      throw new Error(`disposition finding '${item.findingId}' has no producer correspondence`);
    }
    validateCorrespondence(item, finding);
    return {
      label: labels.get(item.findingId) ?? `F${finding.sourceOrdinal}`,
      item,
      findingId: item.findingId,
      source: producerSource(finding),
      fails: input.fails?.find(anchor => anchor.findingId === item.findingId)?.fails,
      tag: input.tags?.find(note => note.findingId === item.findingId)?.tag,
      trigger: input.triggers?.find(note => note.findingId === item.findingId)?.class,
      earlierFindingNote: input.earlierFindingNotes?.get(item.findingId),
      ...(input.heldDeclines?.has(item.findingId) === true ? { declineHolds: true as const } : {}),
    };
  }));
}

/**
 * Render one labelled disposition set: header, a table when there is more than one finding, the finding sections,
 * then, set off from them, the trend and decisions that bear on what comes next, and the approval question last.
 *
 * @param input - Canonical set, exact producer findings, and optional presentation inputs.
 * @returns One standalone deterministic Markdown report, without the evidence block.
 */
export function renderDispositionReport(input: DispositionReportInput): string {
  return renderFindingsReport({ ...input, entries: reportEntries(input), style: CODE_REVIEW_STYLE });
}

/** one code review's findings as its report shows them, for a write-up asked for afterward */
export function dispositionReportRead(input: DispositionReportInput): Pick<FindingsReportInput, "entries" | "groups" | "style"> {
  return { entries: reportEntries(input), style: CODE_REVIEW_STYLE, ...(input.groups === undefined ? {} : { groups: input.groups }) };
}

/**
 * Render the evidence behind one canonical disposition set, labelled as its report labels each finding.
 *
 * @param input - Canonical set, exact producer findings, and optional presentation inputs.
 * @returns One deterministic Markdown evidence block: locus, producer source, and ARC verification per finding.
 */
export function renderDispositionEvidence(input: DispositionReportInput): string {
  return renderFindingsEvidence({ entries: reportEntries(input), style: CODE_REVIEW_STYLE });
}

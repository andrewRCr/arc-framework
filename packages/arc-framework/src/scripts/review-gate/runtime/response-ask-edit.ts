/** apply an individual edit to a pending response and preserve the rest of the proposal */
import { ReviewAskReplyError, type ReviewAskEdit } from "../core/review-response-ask.js";
import type { CriteriaResponseProposal } from "../core/adversarial-record-schema.js";
import type { ReviewProposalRequest } from "./respond-command.js";

/** revise one criteria finding's answer without rebuilding the proposal */
export function editCriteriaFinding(criteria: CriteriaResponseProposal | undefined, change: Extract<ReviewAskEdit, { read: "criteria" }>):
CriteriaResponseProposal {
  const { findingId, disposition } = change;
  const finding = criteria?.findings.find(row => row.findingId === findingId);
  if (criteria === undefined || finding === undefined) {
    throw new ReviewAskReplyError(`The criteria read has no finding ${findingId}. Use its finding identity and retry the edit.`);
  }
  const recommendation = change.recommendation ?? finding.recommendation;
  if (finding.sourceVerification === "not-supported") {
    requireRejected(findingId, disposition);
    return replaceFinding(criteria, { ...finding, recommendation });
  }
  const { tag, ...untagged } = finding;
  return replaceFinding(criteria, { ...untagged, recommendation, disposition,
    ...(tag === undefined || disposition !== "fix" ? {} : { tag }) });
}

function replaceFinding(criteria: CriteriaResponseProposal, changed: CriteriaResponseProposal["findings"][number]): CriteriaResponseProposal {
  return { ...criteria, findings: criteria.findings.map(row => row.findingId === changed.findingId ? changed : row) };
}

function requireRejected(findingId: string, disposition: ReviewAskEdit["disposition"]): void {
  if (disposition === "reject") return;
  throw new ReviewAskReplyError(`The source does not support finding ${findingId}. Keep it rejected or re-propose it with source verification.`);
}

function editCode(request: ReviewProposalRequest, change: Extract<ReviewAskEdit, { read: "code" }>): ReviewProposalRequest {
  const { proposal, report } = request;
  const { findingId, disposition } = change;
  const finding = proposal.findings.find(row => row.findingId === findingId);
  if (finding === undefined) {
    throw new ReviewAskReplyError(`The code read has no finding ${findingId}. Use its finding identity and retry the edit.`);
  }
  if (finding.sourceVerification === "not-supported") requireRejected(findingId, disposition);
  const tags = report.tags.filter(tag => tag.findingId !== findingId);
  if (disposition === "fix") {
    const tag = change.tag ?? report.tags.find(item => item.findingId === findingId)?.tag;
    if (tag === undefined) throw new ReviewAskReplyError(`Fix ${findingId} has no tag. Supply change.tag and retry the edit.`);
    tags.push({ findingId, tag });
  }
  const changed = finding.sourceVerification === "verified" ? { ...finding, disposition } : finding;
  return { ...request, proposal: { ...proposal, findings: proposal.findings.map(row => row.findingId === findingId ? changed : row) },
    report: { ...report, tags } };
}

/** derive the current proposal from its original inputs and carried edits */
export function applyReviewAskEdits(request: ReviewProposalRequest): ReviewProposalRequest {
  return (request.edits ?? []).reduce((current, change) =>
    change.read === "code" ? editCode(current, change) : { ...current, criteria: editCriteriaFinding(current.criteria, change) }, request);
}

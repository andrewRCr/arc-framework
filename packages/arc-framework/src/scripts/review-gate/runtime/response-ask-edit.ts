/** apply an individual edit to a pending response and preserve the rest of the proposal */
import { ReviewAskReplyError, type ReviewAskEdit } from "../core/review-response-ask.js";
import type { CriteriaResponseProposal } from "../core/adversarial-record-schema.js";
import type { ReviewProposalRequest } from "./respond-command.js";

/** revise one criteria disposition without rebuilding the proposal */
export function editCriteriaDisposition(criteria: CriteriaResponseProposal | undefined, change: Extract<ReviewAskEdit, { read: "criteria" }>):
CriteriaResponseProposal {
  if (criteria === undefined || !criteria.dispositions.some(row => row.findingId === change.findingId)) {
    throw new ReviewAskReplyError(`The criteria read has no finding ${change.findingId}. Use its finding identity and retry the edit.`);
  }
  const dispositions = criteria.dispositions.map(row => row.findingId !== change.findingId ? row
    : { ...row, action: change.disposition, account: change.account ?? row.account });
  return { ...criteria, dispositions };
}

function editCode(request: ReviewProposalRequest, change: Extract<ReviewAskEdit, { read: "code" }>): ReviewProposalRequest {
  const { proposal, report } = request;
  const { findingId, disposition } = change;
  const finding = proposal.findings.find(row => row.findingId === findingId);
  if (finding === undefined) {
    throw new ReviewAskReplyError(`The code read has no finding ${findingId}. Use its finding identity and retry the edit.`);
  }
  if (finding.sourceVerification === "not-supported" && disposition !== "reject") {
    throw new ReviewAskReplyError(`The source does not support finding ${findingId}. Keep it rejected or re-propose it with source verification.`);
  }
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
    change.read === "code" ? editCode(current, change) : { ...current, criteria: editCriteriaDisposition(current.criteria, change) }, request);
}

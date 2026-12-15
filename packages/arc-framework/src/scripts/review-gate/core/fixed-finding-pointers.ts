/** Reviewer-facing pointers that carry no disposition rationale, lane verdict or wording of the author's. */
import { currentApprovedDispositionNode, type ApprovedDispositionRecord } from "./advisory-records.js";

/** Where an earlier finding was fixed, as its evaluator wrote the location. Its title is the author's and stays out. */
export interface FixedFindingPointer { readonly locus: string; }

/** Select the information a complete reviewer may receive from approved lineage records. */
export function projectFixedFindingPointers(records: readonly ApprovedDispositionRecord[]): readonly FixedFindingPointer[] {
  return records.flatMap(record => currentApprovedDispositionNode(record).approvedDisposition.dispositionSet.findings
    .filter(finding => finding.sourceVerification === "verified" && finding.disposition === "fix")
    .map(({ locus }) => ({ locus })));
}

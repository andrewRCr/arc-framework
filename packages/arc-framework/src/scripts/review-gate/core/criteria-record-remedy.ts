/** the record an unfinished criteria read owes once publication is claimed, wherever its closure is read */
import { reviewContinuation, type ReviewContinuation } from "./review-continuation.js";

/** the parts of a criteria read's record its caller composes, since its evaluator returns only a report */
export const CRITERIA_READ_SUPPLY = [
  { path: ["rubric"], detail: "The rubric the read ran under: a version that names it, and the SHA-256 digest of the criteria it was given." },
  { path: ["pass"], detail: "The criteria pass's number and its cap: 1 and 1 for the read that runs by default." },
  { path: ["stopReason"], detail: "Why the read stopped: converged where it found nothing, or cap-exhausted where its last pass found something." },
  { path: ["report"], detail: "The criteria evaluator's report, as it returned it." },
];

/** the same record inside a response that also carries the read's dispositions */
export const CRITERIA_RECORD_DETAIL = "The criteria read's record: the rubric it ran under, as a version that names it and the SHA-256 digest "
  + "of the criteria it was given; its pass number and cap; its stopReason; and its report, as the evaluator returned it.";

/** the marks a launch takes with approved fixes a read follows, which it keeps from the earlier launch wherever they still stand */
export const FIX_MARKS_SUPPLY = { path: ["marks"], detail: "A mark for every criterion where the fixes changed a criterion's "
  + "text or the design. Otherwise an empty list, since the launch keeps the earlier marks until the read ends. "
  + "If the launch refuses the empty list, it needs a mark for every criterion." };

/** record an unfinished criteria read's result once publication is claimed, with the Owner's approval of its look */
export function criteriaRecordRemedy(workUnit: string, blocker: { launchId: string; remedy: string }): ReviewContinuation {
  return reviewContinuation({ invariant: blocker.remedy, correction: "Record the criteria evaluator's result with the Owner's approval",
    argv: ["arc", "review", "adversarial", "record", "-"],
    stdin: { schemaVersion: 1, workUnit, activity: "criteria", launchId: blocker.launchId },
    supply: [...CRITERIA_READ_SUPPLY,
      { path: ["dispositions"], detail: "The disposition of each finding the read reports, empty where it found none." },
      { path: ["approvedBy"], detail: "Who approved the look's disposition at its ask." },
      { path: ["approvedAt"], detail: "When the Owner approved it." }] });
}

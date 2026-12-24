/** the record an unfinished criteria read owes once publication is claimed, wherever its closure is read */
import { reviewContinuation, type ReviewContinuation } from "./review-continuation.js";

/** record an unfinished criteria read's result once publication is claimed, with the Owner's approval of its look */
export function criteriaRecordRemedy(workUnit: string, blocker: { launchId: string; remedy: string }): ReviewContinuation {
  return reviewContinuation({ invariant: blocker.remedy, correction: "Record the criteria evaluator's result with the Owner's approval",
    argv: ["arc", "review", "adversarial", "record", "-"],
    stdin: { schemaVersion: 1, workUnit, activity: "criteria", launchId: blocker.launchId },
    supply: [{ path: ["rubric"], detail: "The rubric the criteria evaluator read under, as it returned it." },
      { path: ["pass"], detail: "The criteria pass's number and cap, as the evaluator returned them." },
      { path: ["stopReason"], detail: "Why the criteria read stopped, as the evaluator returned it." },
      { path: ["dispositions"], detail: "The disposition of each finding the read reports, empty where it found none." },
      { path: ["report"], detail: "The criteria evaluator's report." },
      { path: ["approvedBy"], detail: "Who approved the look's disposition at its ask." },
      { path: ["approvedAt"], detail: "When the Owner approved it." }] });
}

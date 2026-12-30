/** the content and key rules of the create-only launch kind */
import { defineKindRegistration } from "../../../registry.js";
import type { BrokenRule, WriteCheckInput } from "../../../write-check.js";
import { brokenRule, observeRecords } from "../../rule-support.js";
import { reviewRecordConflict } from "../check-conflicts.js";
import { decodeReviewLaunch, type CriteriaFixWitness } from "./schema.js";

async function checkLaunch(input: WriteCheckInput): Promise<readonly BrokenRule[]> {
  if (input.next === undefined) {
    return [brokenRule("review.launch.removal", "A review launch cannot be removed.",
      "Preserve this launch and create a new one to bind new inputs.")];
  }
  const decoded = decodeReviewLaunch(input.next.content);
  if (!decoded.success) return [];
  const { binding, id } = decoded.data;
  const owner = input.reference.owner;
  const exactOwner = owner.type === "work-item" && owner.uid !== undefined
    && (binding.kind === "errand" || binding.singleton.uid === owner.uid);
  if (!exactOwner || input.reference.key !== id) return [brokenRule("review.launch.identity",
    "The launch differs from its record key or owner generation.", "Write the launch under its own ID and work-item generation.")];
  const witness = "criteriaFixWitness" in decoded.data ? decoded.data.criteriaFixWitness : undefined;
  return witness === undefined ? [] : checkUnusedCriteriaFixes(input, witness);
}

async function checkUnusedCriteriaFixes(input: WriteCheckInput, witness: CriteriaFixWitness): Promise<readonly BrokenRule[]> {
  const rule = "review.launch.criteria-fix-history";
  const history = await observeRecords(input.after, { family: "review", kind: "review/launch", owner: input.reference.owner });
  if (history.status !== "known") return [brokenRule(rule, "The launch history is incomplete.",
    "Restore the complete launch history, then retry.")];
  for (const record of history.value) {
    if (record.reference.key === input.reference.key) continue;
    const conflict = reviewRecordConflict(record, rule);
    if (conflict !== null) return [conflict];
    const decoded = decodeReviewLaunch(record.content);
    if (!decoded.success || decoded.data.id !== record.reference.key) return [brokenRule(rule,
      "The launch history contains an unreadable or miskeyed record.", "Restore the original launch, then retry.")];
    const prior = "criteriaFixWitness" in decoded.data ? decoded.data.criteriaFixWitness : undefined;
    if (prior?.pass === witness.pass && prior.findingIds.some(id => witness.findingIds.includes(id))) {
      return [brokenRule("review.launch.criteria-fix-used", `The criteria fix was already witnessed by launch ${decoded.data.id}.`,
        "Use the recorded fix witness, or start a bounded read without claiming its fixes again.")];
    }
  }
  return [];
}

export const REVIEW_LAUNCH_REGISTRATION = defineKindRegistration({
  kind: "review/launch", parser: decodeReviewLaunch, check: checkLaunch,
});

/** Key binding for immutable advisory adversarial passes. */
import { isDeepStrictEqual } from "node:util";
import type { BrokenRule, WriteCheckInput } from "../../../write-check.js";
import { recordReferences } from "../../../identity.js";
import { brokenRule } from "../../rule-support.js";
import { decodeReviewLaunch } from "../launch/schema.js";
import { parseReviewAdversarialPass } from "./parser.js";
import { requiresAdversarialOverCapApproval, type ReviewAdversarialPass } from "./schema.js";

/** Check the activity in the global pass key independently of the within-loop pass ordinal. */
export async function checkReviewAdversarialPass(input: WriteCheckInput): Promise<readonly BrokenRule[]> {
  if (input.next === undefined) return [brokenRule("review.adversarial-pass.removal",
    "Adversarial passes cannot be removed.", "Preserve this pass and record the activity's next pass instead.")];
  const value = parseReviewAdversarialPass(input.next.content);
  if (value === null) return [];
  const key = input.reference.key;
  if (typeof key !== "object" || key.activity !== value.activity) return [brokenRule("review.adversarial-pass.key",
    "The pass key's activity differs from its recorded review activity.", "Store the pass under this activity's next global pass number.")];
  return "launchId" in value ? checkCriteriaSource(input, value) : [];
}

async function checkCriteriaSource(input: WriteCheckInput, value: Extract<ReviewAdversarialPass, { launchId: string }>): Promise<BrokenRule[]> {
  const { owner } = input.reference;
  const saved = await input.after.read({ reference: recordReferences["review/launch"](owner, value.launchId) });
  const decoded = saved.status === "ok" && saved.result.conflicts.length === 0 ? decodeReviewLaunch(saved.result.content) : null;
  const launch = decoded?.success === true ? decoded.data : null;
  if (owner.type !== "work-item" || launch === null || !("artifacts" in launch) || launch.id !== value.launchId
    || launch.binding.singleton.uid !== owner.uid || launch.binding.singleton.headSha !== value.codeHead
    || !isDeepStrictEqual(launch.artifacts, value.artifacts)) {
    return [brokenRule("review.adversarial-pass.launch", "The pass does not match its owning criteria launch.",
      "Use the launch and the exact inputs that began this design unit's criteria read.")];
  }
  if (launch.criteriaRead?.fixesOf === undefined && requiresAdversarialOverCapApproval(value)) {
    return [brokenRule("review.adversarial-pass.cap", "A criteria pass over the cap requires its own approval.",
      "Supply the approval for the over-cap read or record the pass within the cap.")];
  }
  return [];
}

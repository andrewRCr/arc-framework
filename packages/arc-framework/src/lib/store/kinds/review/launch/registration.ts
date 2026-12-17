/** the content and key rules of the create-only launch kind */
import { defineKindRegistration } from "../../../registry.js";
import type { BrokenRule, WriteCheckInput } from "../../../write-check.js";
import { brokenRule } from "../../rule-support.js";
import { decodeReviewLaunch } from "./schema.js";

function checkLaunch(input: WriteCheckInput): Promise<readonly BrokenRule[]> {
  if (input.next === undefined) {
    return Promise.resolve([brokenRule("review.launch.removal", "A review launch cannot be removed.",
      "Preserve this launch and create a new one to bind new inputs.")]);
  }
  const decoded = decodeReviewLaunch(input.next.content);
  if (!decoded.success) return Promise.resolve([]);
  const { binding, id } = decoded.data;
  const owner = input.reference.owner;
  const exactOwner = owner.type === "work-item" && owner.uid !== undefined
    && (binding.kind === "errand" || binding.singleton.uid === owner.uid);
  return Promise.resolve(exactOwner && input.reference.key === id ? [] : [
    brokenRule("review.launch.identity", "The launch differs from its record key or owner generation.",
      "Write the launch under its own ID and work-item generation."),
  ]);
}

export const REVIEW_LAUNCH_REGISTRATION = defineKindRegistration({
  kind: "review/launch", parser: decodeReviewLaunch, check: checkLaunch,
});

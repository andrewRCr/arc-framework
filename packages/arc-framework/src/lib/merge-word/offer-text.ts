/** what a person is shown with an ask that can give the merge ahead. it speaks of the merge alone, and never of how the approval is kept. */
import type { GivingAsk } from "./give-step.js";
import type { WordOffered } from "./offer.js";

// an answer about fixes approves what nobody has seen yet, so those two asks say what it reaches
const WITH_FIXES = "The approval covers the whole change with these fixes in it, and anything committed since you last approved the change. "
  + "You have seen the proposed fixes, not the fixed change. Review still has to settle at the commit the fixes leave.";

/** say how to give the merge, what a plain yes does, that no later ask may come, and what has to hold for the merge to go ahead */
export function describeOffer(at: GivingAsk, { errand: { slug }, base, terms: { excludedPaths, maxLines } }: WordOffered): string {
  const paths = excludedPaths.length === 0 ? " (this project excludes no path)" : ` and touches no excluded path (${excludedPaths.map(pattern => `\`${pattern}\``).join(", ")})`;
  return [
    `You can also approve the merge of ${slug} into ${base} now. To do that, answer \`yes, and merge\`. A plain yes answers only the question asked.`,
    ...(at === "change-gate" ? [] : [WITH_FIXES]),
    `This may be the last time you are asked about ${slug}, unless its branch gains another commit. The merge goes ahead once all of this holds:`,
    [`- the change is at most ${maxLines} lines${paths}`, "- review is complete", "- the required checks pass",
      "- no review on its pull request blocks it", "- no other work in progress touches the same files",
      `- the settings and rules for a merge into ${base} have not changed`].join("\n"),
    "If any of these fails, you are asked about the merge as usual.",
  ].join("\n\n");
}

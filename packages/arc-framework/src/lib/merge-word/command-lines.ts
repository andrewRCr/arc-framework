/** the commands that write an Errand's log, as the steps and repairs that name them print them */

/** where a person is asked something about an Errand: an ask that can give its merge ahead, or any other */
export type MergeWordAsk = "change-gate" | "findings" | "author-check" | "other";

/** record that the person is being asked, which ends every approval given before */
export function mergeWordAskArgv(slug: string, at: MergeWordAsk): string[] {
  return ["arc", "errand", "merge-word", "ask", slug, "--at", at, "--json"];
}

/** take back an approval given ahead */
export function mergeWordWithdrawArgv(slug: string): string[] {
  return ["arc", "errand", "merge-word", "withdraw", slug, "--json"];
}

/** store an approval given ahead, once its answer is carried out. what it approves is read from stdin. */
export function mergeWordGiveArgv(slug: string): string[] {
  return ["arc", "errand", "merge-word", "give", slug, "-", "--json"];
}

/** Git's scripted answers when a branch is checked against the commit recorded as having landed it. */
const landedTree = "1".repeat(40), laterTree = "2".repeat(40), parent = "3".repeat(40);

/**
 * the answer to one command of the recorded-landing check, or undefined for any other command
 *
 * `whole` says whether the landing holds everything on the branch or only part of it.
 */
export function answerLandingCheck(args: readonly string[], whole: boolean): { stdout: string } | undefined {
  if (args[0] === "merge-base") return { stdout: "" };
  if (args[0] === "rev-list" && args[1] === "--max-count=1") return { stdout: `${landedTree} ${parent}\n` };
  if (args.includes("merge-tree")) return { stdout: `1\0${whole ? landedTree : laterTree}\0\0` };
  return undefined;
}

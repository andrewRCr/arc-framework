import { expect, it } from "vitest";

import type { ReviewComparisonVerdict } from "../../../src/lib/git/review-comparison.js";
import { buildLocalCompleteReviewInput, buildReviewDifferenceInput } from "../../../src/lib/git/review-read-input.js";
import { history } from "../../helpers/review-history.js";

function readVerdict(verdict: ReviewComparisonVerdict) {
  if (verdict.kind === "difference" || verdict.kind === "conflicted-reapplication") return verdict;
  throw new Error(`Expected a read, received ${JSON.stringify(verdict)}`);
}

it("covers both conflicted paths when keeping the reviewed files leaves no diff hunk", async () => {
  const { initialBase, commit, git, compare } = await history({ policy: "old\n", "policy note": "old\n" });
  const reviewed = await commit("edit two policies", { policy: "topic\n", "policy note": "topic\n" });
  await git("switch", "main");
  const tip = await commit("remove both policies from base", { policy: null, "policy note": null });
  await git("switch", "topic");
  await expect(git("merge", "--no-edit", tip)).rejects.toMatchObject({ exitCode: 1 });
  const resolved = await commit("keep both policies");
  const startingPoint = { diffBaseSha: initialBase, headSha: reviewed };
  const verdict = readVerdict(await compare(startingPoint, tip, resolved));

  const input = buildReviewDifferenceInput(verdict);
  expect(await git("diff", "--name-status", ...input.trees)).toBe("");
  expect(input.conflictedPaths).toEqual(["policy", "policy note"]);
});

it("gives the commits after the reviewed head as context", async () => {
  const { initialBase, commit, git, compare } = await history();
  const reviewed = await commit("add feature", { feature: "reviewed\n" });
  const first = await commit("add correction", { correction: "added\n" });
  const current = await commit("refine correction", { correction: "refined\n" });
  const startingPoint = { diffBaseSha: initialBase, headSha: reviewed };
  const verdict = readVerdict(await compare(startingPoint, initialBase, current));

  const input = buildReviewDifferenceInput(verdict);
  expect(await git("log", "--format=%H", "--reverse", input.commits.join(".."))).toBe(`${first}\n${current}`);
});

it("gives only tree coordinates and context for a difference spanning 257 files", async () => {
  const { initialBase, commit, git, compare } = await history();
  const reviewed = await commit("add feature", { feature: "reviewed\n" });
  const changes = Object.fromEntries(Array.from({ length: 257 }, (_, index) =>
    [`addition-${String(index).padStart(3, "0")}`, "unread\n"]));
  const current = await commit("add all files", changes);
  const startingPoint = { diffBaseSha: initialBase, headSha: reviewed };
  const verdict = readVerdict(await compare(startingPoint, initialBase, current));

  const input = buildReviewDifferenceInput(verdict);
  expect((await git("diff", "--name-only", ...input.trees)).split("\n")).toEqual(Object.keys(changes));
  expect(input).toEqual({
    trees: [await git("rev-parse", `${reviewed}^{tree}`), await git("rev-parse", `${current}^{tree}`)],
    commits: [reviewed, current],
    conflictedPaths: [],
  });
});

it("gives a complete pass the whole change from the observed tip's merge base", async () => {
  const { initialBase, commit, git } = await history();
  await git("switch", "main");
  const commonBase = await commit("add policy to base", { policy: "base\n" });
  await git("switch", "topic");
  await git("merge", "--ff-only", commonBase);
  await commit("add feature", { feature: "new\n" });
  const current = await commit("add correction", { correction: "new\n" });
  await git("switch", "main");
  const observedTip = await commit("advance upstream independently", { upstream: "base\n" });
  await git("switch", "topic");
  await git("branch", "-f", "main", initialBase);
  const mergeBase = await git("merge-base", "--all", observedTip, current);
  expect(mergeBase).toBe(commonBase);

  const input = buildLocalCompleteReviewInput(mergeBase, current);
  expect(input).toEqual({ wholeChange: [commonBase, current] });
  expect(await git("diff", "--name-status", ...input.wholeChange)).toBe("A\tcorrection\nA\tfeature");
});

it("gives a first complete pass both the whole change and the loss after an accepted stop", async () => {
  const { initialBase, commit, git, compare } = await history();
  const required = await commit("add required file", { required: "accepted\n" });
  const accepted = await commit("add feature", { feature: "accepted\n" });
  const askTip = initialBase;
  const startingPoint = { diffBaseSha: await git("merge-base", "--all", askTip, accepted), headSha: accepted };
  await git("switch", "main");
  await git("merge", "--ff-only", required);
  const tip = await commit("base removes the adopted file", { required: null });
  const verdict = readVerdict(await compare(startingPoint, tip, accepted));
  const mergeBase = await git("merge-base", "--all", tip, accepted);
  expect(mergeBase).toBe(required);

  const input = buildLocalCompleteReviewInput(mergeBase, verdict);
  const whole = await git("diff", "--name-status", ...input.wholeChange);
  const difference = input.difference === undefined
    ? undefined
    : await git("diff", "--name-status", ...input.difference.trees);
  expect({ whole, difference }).toEqual({ whole: "A\tfeature", difference: "D\trequired" });
  expect(input.difference).toEqual(buildReviewDifferenceInput(verdict));
});

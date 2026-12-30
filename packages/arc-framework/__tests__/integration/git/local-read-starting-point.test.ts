import { expect, it } from "vitest";

import { deriveLocalReadStartingPoint } from "../../../src/lib/git/local-read-starting-point.js";
import { buildLocalCompleteReviewInput, buildReviewDifferenceInput } from "../../../src/lib/git/review-read-input.js";
import { history } from "../../helpers/review-history.js";

it("credits the admitted head and its merge base with the tip observed at admission", async () => {
  const { cwd, commit, git } = await history();
  await git("switch", "main");
  const common = await commit("base adds a dependency", { dependency: "base\n" });
  await git("switch", "topic");
  await git("merge", "--ff-only", common);
  const admittedHeadSha = await commit("add the feature", { feature: "reviewed\n" });
  await git("switch", "main");
  const observedBaseTipSha = await commit("base adds independent work", { outside: "base\n" });
  await git("switch", "topic");
  await commit("move the checkout after the read concluded", { later: "unread\n" });

  await expect(deriveLocalReadStartingPoint({
    cwd, admittedHeadSha, observedBaseTipSha,
    read: { kind: "code-complete", comparison: null, input: buildLocalCompleteReviewInput(common, admittedHeadSha) },
  })).resolves.toEqual({
    kind: "credited", startingPoint: { diffBaseSha: common, headSha: admittedHeadSha },
  });
});

it("uses the observed tip when the local base branch lags behind a resolved merge", async () => {
  const { cwd, initialBase, commit, git, compare } = await history({ policy: "initial\n" });
  await commit("topic changes policy", { policy: "topic\n" });
  await git("switch", "-c", "upstream", initialBase);
  const upstream = await commit("upstream changes policy", { policy: "upstream\n" });
  await git("update-ref", "refs/remotes/origin/main", upstream);
  const observedTip = await git("rev-parse", "refs/remotes/origin/main");
  await git("switch", "topic");
  await expect(git("merge", "--no-edit", observedTip)).rejects.toMatchObject({ exitCode: 1 });
  const resolved = await commit("resolve policy by hand", { policy: "combined\n" });

  const result = await deriveLocalReadStartingPoint({
    cwd, admittedHeadSha: resolved, observedBaseTipSha: observedTip,
    read: { kind: "code-complete", comparison: null, input: buildLocalCompleteReviewInput(observedTip, resolved) },
  });
  if (result.kind !== "credited") throw new Error(`Expected a credited read: ${JSON.stringify(result)}`);
  await expect(compare(result.startingPoint, observedTip, resolved)).resolves.toEqual({ kind: "carries" });
  expect(result.startingPoint.diffBaseSha).toBe(observedTip);
});

type History = Awaited<ReturnType<typeof history>>;

async function creditCompleteRead(repo: History, tip: string, head: string, diffBase: string) {
  const result = await deriveLocalReadStartingPoint({
    cwd: repo.cwd, admittedHeadSha: head, observedBaseTipSha: tip,
    read: { kind: "code-complete", comparison: null, input: buildLocalCompleteReviewInput(diffBase, head) },
  });
  if (result.kind !== "credited") throw new Error(`Expected a credited read: ${JSON.stringify(result)}`);
  return result.startingPoint;
}

it("carries on the second look after a clean read of a hand-resolved conflict", async () => {
  const repo = await history({ policy: "initial\n" });
  const { cwd, initialBase, commit, git, compare } = repo;
  const reviewed = await commit("topic changes policy", { policy: "topic\n" });
  const prior = await creditCompleteRead(repo, initialBase, reviewed, initialBase);
  await git("switch", "main");
  const tip = await commit("base changes policy", { policy: "base\n" });
  await git("switch", "topic");
  await expect(git("merge", "--no-edit", tip)).rejects.toMatchObject({ exitCode: 1 });
  const resolved = await commit("resolve policy by hand", { policy: "combined\n" });
  const comparison = await compare(prior, tip, resolved);
  expect(comparison.kind).toBe("conflicted-reapplication");
  if (comparison.kind !== "conflicted-reapplication") return;
  const input = buildReviewDifferenceInput(comparison);
  expect(input.conflictedPaths).toEqual(["policy"]);
  expect(await git("diff", "--name-status", ...input.trees)).toBe("M\tpolicy");

  const result = await deriveLocalReadStartingPoint({
    cwd, admittedHeadSha: resolved, observedBaseTipSha: tip, read: { kind: "code-difference", comparison, input },
  });
  if (result.kind !== "credited") throw new Error(`Expected a credited read: ${JSON.stringify(result)}`);
  await expect(compare(result.startingPoint, tip, resolved)).resolves.toEqual({ kind: "carries" });
});

it("carries on the second look after a read accepts a fix restoring the first-base value", async () => {
  const repo = await history({ config: "original\n" });
  const { cwd, initialBase, commit, git, compare } = repo;
  const reviewed = await commit("add the feature", { feature: "reviewed\n" });
  const prior = await creditCompleteRead(repo, initialBase, reviewed, initialBase);
  await git("switch", "main");
  const tip = await commit("base changes config", { config: "base\n" });
  await git("switch", "topic");
  await git("merge", "--no-edit", tip);
  const fixed = await commit("restore original config", { config: "original\n" });
  const comparison = await compare(prior, tip, fixed);
  expect(comparison.kind).toBe("difference");
  if (comparison.kind !== "difference") return;
  const input = buildLocalCompleteReviewInput(tip, comparison);
  expect(input.difference).toEqual(buildReviewDifferenceInput(comparison));
  expect(await git("diff", "--name-status", ...input.wholeChange)).toBe("M\tconfig\nA\tfeature");

  const result = await deriveLocalReadStartingPoint({
    cwd, admittedHeadSha: fixed, observedBaseTipSha: tip, read: { kind: "code-complete", comparison, input },
  });
  if (result.kind !== "credited") throw new Error(`Expected a credited read: ${JSON.stringify(result)}`);
  await expect(compare(result.startingPoint, tip, fixed)).resolves.toEqual({ kind: "carries" });
});

it("reads the deletion when base adopts and removes a path during the read", async () => {
  const repo = await history();
  const { cwd, initialBase, commit, git, compare } = repo;
  const required = await commit("add required file", { required: "reviewed\n" });
  const admitted = await commit("add feature", { feature: "reviewed\n" });
  const input = buildLocalCompleteReviewInput(initialBase, admitted);
  await git("switch", "main");
  await git("merge", "--ff-only", required);
  const tip = await commit("base removes the adopted file", { required: null });
  await git("switch", "topic");

  const result = await deriveLocalReadStartingPoint({
    cwd, admittedHeadSha: admitted, observedBaseTipSha: initialBase, read: { kind: "code-complete", comparison: null, input },
  });
  if (result.kind !== "credited") throw new Error(`Expected a credited read: ${JSON.stringify(result)}`);
  const comparison = await compare(result.startingPoint, tip, admitted);
  expect(comparison.kind).toBe("difference");
  if (comparison.kind !== "difference") return;
  const freshInput = buildReviewDifferenceInput(comparison);
  expect(await git("diff", "--name-status", ...freshInput.trees)).toBe("D\trequired");
});

it("keeps the prior code pair when a bounded criteria read concludes at the fixed head", async () => {
  const repo = await history();
  const { cwd, initialBase, commit, git, compare } = repo;
  const required = await commit("add required file", { required: "reviewed\n" });
  const fixed = await commit("apply the criteria fix", { criterion: "fixed\n" });
  const prior = await creditCompleteRead(repo, initialBase, fixed, initialBase);
  await git("switch", "main");
  await git("merge", "--ff-only", required);
  const tip = await commit("base removes the adopted file", { required: null });

  const result = await deriveLocalReadStartingPoint({
    cwd, admittedHeadSha: fixed, observedBaseTipSha: tip, read: { kind: "criteria" },
  });
  expect(result).toEqual({ kind: "not-credited", reason: "criteria" });
  const comparison = await compare(prior, tip, fixed);
  expect(comparison.kind).toBe("difference");
  if (comparison.kind !== "difference") return;
  expect(await git("diff", "--name-status", ...buildReviewDifferenceInput(comparison).trees)).toBe("D\trequired");
});

it("declines credit for a difference read given a shortened input", async () => {
  const repo = await history({ policy: "initial\n" });
  const { cwd, initialBase, commit, git, compare } = repo;
  const reviewed = await commit("topic changes policy", { policy: "topic\n" });
  const prior = await creditCompleteRead(repo, initialBase, reviewed, initialBase);
  await git("switch", "main");
  const tip = await commit("base removes the policy", { policy: null });
  await git("switch", "topic");
  await expect(git("merge", "--no-edit", tip)).rejects.toMatchObject({ exitCode: 1 });
  const resolved = await commit("keep the topic policy");
  const comparison = await compare(prior, tip, resolved);
  expect(comparison.kind).toBe("conflicted-reapplication");
  if (comparison.kind !== "conflicted-reapplication") return;
  const expected = buildReviewDifferenceInput(comparison);
  expect(await git("diff", "--name-status", ...expected.trees)).toBe("");
  expect(expected.conflictedPaths).toEqual(["policy"]);

  await expect(deriveLocalReadStartingPoint({
    cwd, admittedHeadSha: resolved, observedBaseTipSha: tip,
    read: { kind: "code-difference", comparison, input: { ...expected, conflictedPaths: [] } },
  })).resolves.toEqual({ kind: "not-credited", reason: "input-mismatch" });
});

it("declines credit for a complete pass given the whole change without the required difference", async () => {
  const repo = await history();
  const { cwd, initialBase, commit, compare } = repo;
  const reviewed = await commit("add feature", { feature: "reviewed\n" });
  const prior = await creditCompleteRead(repo, initialBase, reviewed, initialBase);
  const fixed = await commit("add correction", { correction: "new\n" });
  const comparison = await compare(prior, initialBase, fixed);
  expect(comparison.kind).toBe("difference");
  if (comparison.kind !== "difference") return;

  await expect(deriveLocalReadStartingPoint({
    cwd, admittedHeadSha: fixed, observedBaseTipSha: initialBase,
    read: { kind: "code-complete", comparison, input: buildLocalCompleteReviewInput(initialBase, fixed) },
  })).resolves.toEqual({ kind: "not-credited", reason: "input-mismatch" });
});

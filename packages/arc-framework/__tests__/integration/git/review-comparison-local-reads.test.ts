import { describe, expect, it } from "vitest";

import type { compareReviewToHead } from "../../../src/lib/git/review-comparison.js";
import { buildReviewDifferenceInput } from "../../../src/lib/git/review-read-input.js";
import { history } from "../../helpers/review-history.js";

type Changes = NonNullable<Parameters<typeof history>[0]>;

async function reviewedAddition() {
  const repo = await history();
  const required = await repo.commit("add required behavior", { required: "required\n" });
  const reviewed = await repo.commit("add feature", { feature: "reviewed\n" });
  return { ...repo, required, reviewed };
}

async function adoptThenRevert(git: Awaited<ReturnType<typeof history>>["git"], required: string) {
  await git("switch", "main");
  await git("merge", "--ff-only", required);
  await git("revert", "--no-edit", required);
  return git("rev-parse", "HEAD");
}

const policy = "one\npermit legacy\nthree\nfour\nfive\nsix\nseven\nend\n";
const retiredPolicy = policy.replace("permit legacy\n", "");

describe("Equal would-land trees", () => {
  it("carries when base reverts a commit already in the read's diff base", async () => {
    const { git, compare, required, reviewed } = await reviewedAddition();
    await git("switch", "main");
    await git("merge", "--ff-only", required);
    const startingPoint = { diffBaseSha: required, headSha: reviewed };
    await git("revert", "--no-edit", required);
    const tip = await git("rev-parse", "HEAD");

    await expect(compare(startingPoint, tip, reviewed)).resolves.toEqual({ kind: "carries" });
  });

  it("carries when base moves a line the read deleted", async () => {
    const { initialBase, commit, git, compare } = await history({ policy });
    const reviewed = await commit("retire legacy policy", { policy: retiredPolicy });
    await git("switch", "main");
    const tip = await commit("move legacy policy to the end", { policy: retiredPolicy + "permit legacy\n" });

    await expect(compare({ diffBaseSha: initialBase, headSha: reviewed }, tip, reviewed))
      .resolves.toEqual({ kind: "carries" });
  });

  it("carries when both sides edit a path with the union merge attribute", async () => {
    const { initialBase, commit, git, compare } = await history({
      policy: "permit legacy\n",
      ".gitattributes": "policy merge=union\n",
    });
    const reviewed = await commit("replace the policy", { policy: "permit current\n" });
    await git("switch", "main");
    const tip = await commit("annotate the old policy", { policy: "permit legacy\nbase note\n" });

    await expect(compare({ diffBaseSha: initialBase, headSha: reviewed }, tip, reviewed))
      .resolves.toEqual({ kind: "carries" });
  });

  it("carries when a configured merge driver combines both sides' edits", async () => {
    const { initialBase, commit, git, compare } = await history({
      policy: "old policy\n",
      ".gitattributes": "policy merge=appendSide\n",
    });
    await git("config", "merge.appendSide.driver", 'cat "%B" >> "%A"');
    const reviewed = await commit("replace policy in topic", { policy: "topic policy\n" });
    await git("switch", "main");
    const tip = await commit("replace policy in base", { policy: "base policy\n" });

    await expect(compare({ diffBaseSha: initialBase, headSha: reviewed }, tip, reviewed))
      .resolves.toEqual({ kind: "carries" });
  });

  it("carries when base absorbs a reviewed edit and also edits the same path", async () => {
    const { initialBase, commit, git, compare } = await history({ policy });
    const removed = await commit("retire legacy policy", { policy: retiredPolicy });
    const reviewed = await commit("add feature", { feature: "reviewed\n" });
    await git("switch", "main");
    await git("merge", "--ff-only", removed);
    const tip = await commit("add legacy policy at the end", { policy: retiredPolicy + "permit legacy\n" });

    await expect(compare({ diffBaseSha: initialBase, headSha: reviewed }, tip, reviewed))
      .resolves.toEqual({ kind: "carries" });
  });

  it("carries when compared again after a clean read of a hand-resolved merge", async () => {
    const { commit, git, compare } = await history({ policy: "initial\n" });
    await commit("topic edits policy", { policy: "topic\n" });
    await git("switch", "main");
    const tip = await commit("base edits policy", { policy: "base\n" });
    await git("switch", "topic");
    await expect(git("merge", "--no-edit", "main")).rejects.toMatchObject({ exitCode: 1 });
    const resolved = await commit("combine the two policies by hand", { policy: "base and topic\n" });

    await expect(compare({ diffBaseSha: tip, headSha: resolved }, tip, resolved))
      .resolves.toEqual({ kind: "carries" });
  });

  it("carries on the second look after a read accepts a fix restoring the first-base value", async () => {
    const { commit, git, compare } = await history({ config: "original\n" });
    await commit("add feature", { feature: "reviewed\n" });
    await git("switch", "main");
    const tip = await commit("base changes the config", { config: "base value\n" });
    await git("switch", "topic");
    await git("merge", "--no-edit", "main");
    const fixed = await commit("restore the original config", { config: "original\n" });

    await expect(compare({ diffBaseSha: tip, headSha: fixed }, tip, fixed))
      .resolves.toEqual({ kind: "carries" });
  });

  it("carries a change rebased onto unrelated work", async () => {
    const { initialBase, commit, git, head, compare } = await history();
    const reviewed = await commit("add feature", { feature: "reviewed\n" });
    await git("switch", "main");
    const tip = await commit("add unrelated work", { unrelated: "base\n" });
    await git("switch", "topic");
    await git("rebase", "main");

    await expect(compare({ diffBaseSha: initialBase, headSha: reviewed }, tip, await head()))
      .resolves.toEqual({ kind: "carries" });
  });

  it("carries a history unchanged since its read", async () => {
    const { initialBase, reviewed, compare } = await reviewedAddition();

    await expect(compare({ diffBaseSha: initialBase, headSha: reviewed }, initialBase, reviewed))
      .resolves.toEqual({ kind: "carries" });
  });

  it("carries the same reviewed edits after squashing the topic commits", async () => {
    const { initialBase, reviewed, git, commit, compare } = await reviewedAddition();
    await git("reset", "--soft", initialBase);
    const squashed = await commit("squash reviewed work");

    await expect(compare({ diffBaseSha: initialBase, headSha: reviewed }, initialBase, squashed))
      .resolves.toEqual({ kind: "carries" });
  });

  it("carries a reviewed edit after base renames its file", async () => {
    const { initialBase, commit, git, head, compare } = await history({ policy });
    const reviewed = await commit("edit the first line", { policy: policy.replace("one", "ONE") });
    await git("switch", "main");
    await git("mv", "policy", "manual");
    const tip = await commit("rename the policy file");
    await git("switch", "topic");
    await git("merge", "--no-edit", "main");

    await expect(compare({ diffBaseSha: initialBase, headSha: reviewed }, tip, await head()))
      .resolves.toEqual({ kind: "carries" });
  });

  it.each(["duplicates", "adopts"])("carries when base %s a reviewed commit", async (movement) => {
    const { initialBase, required, reviewed, git, commit, compare } = await reviewedAddition();
    await git("switch", "main");
    if (movement === "duplicates") {
      await commit("advance base before cherry-picking", { unrelated: "base\n" });
      await git("cherry-pick", required);
    } else {
      await git("merge", "--ff-only", required);
    }
    const tip = await git("rev-parse", "HEAD");

    await expect(compare({ diffBaseSha: initialBase, headSha: reviewed }, tip, reviewed))
      .resolves.toEqual({ kind: "carries" });
  });

  it("carries when base is rebuilt with an equivalent tree", async () => {
    const { initialBase, commit, git, compare } = await history();
    await git("switch", "main");
    const oldBase = await commit("add base policy", { policy: "base\n" });
    await git("switch", "topic");
    await git("merge", "--ff-only", "main");
    const reviewed = await commit("add feature", { feature: "reviewed\n" });
    await git("switch", "-c", "rebuilt-base", initialBase);
    const rebuiltBase = await commit("rebuild the base policy", { policy: "base\n" });

    await expect(compare({ diffBaseSha: oldBase, headSha: reviewed }, rebuiltBase, reviewed))
      .resolves.toEqual({ kind: "carries" });
  });

  it("carries when only the local merge driver makes the compositions agree", async () => {
    const { initialBase, commit, git, compare } = await history({
      policy,
      ".gitattributes": "policy merge=keepBase\n",
    });
    const reviewed = await commit("edit first line in topic", { policy: policy.replace("one", "reviewed") });
    const fixed = await commit("change the first line again", { policy: policy.replace("one", "unread") });
    await git("switch", "main");
    const tip = await commit("base edits the last line", { policy: policy.replace("end", "END") });
    const startingPoint = { diffBaseSha: initialBase, headSha: reviewed };
    await expectRead(compare(startingPoint, tip, fixed));
    await git("config", "--local", "merge.keepBase.driver", "true");

    await expect(compare(startingPoint, tip, fixed)).resolves.toEqual({ kind: "carries" });
  });

  const sharedFileFixes: { title: string; initial: Changes; review: Changes; base: Changes; fix: Changes }[] = [
    {
      title: "adds a file base already holds and base then removes it",
      initial: {}, review: {}, base: { shared: "same\n" }, fix: { shared: "same\n" },
    },
    {
      title: "deletes a file base also deleted and base then restores it",
      initial: { shared: "same\n" }, review: {}, base: { shared: null }, fix: { shared: null },
    },
    {
      title: "removes a reviewed file base also added and base then removes it",
      initial: {}, review: { shared: "same\n" }, base: { shared: "same\n" }, fix: { shared: null },
    },
  ];
  it.each(sharedFileFixes)("carries when a read fix $title", async ({ initial, review, base, fix }) => {
    const { initialBase, commit, git, compare } = await history(initial);
    await commit("reviewed edits", { feature: "reviewed\n", ...review });
    await git("switch", "main");
    const baseEdit = await commit("base changes the shared path independently", base);
    await git("switch", "topic");
    const fixed = await commit("fix the shared path and a second file", { ...fix, correction: "corrected\n" });
    const startingPoint = { diffBaseSha: initialBase, headSha: fixed };
    await git("switch", "main");
    await git("revert", "--no-edit", baseEdit);
    const tip = await git("rev-parse", "HEAD");

    await expect(compare(startingPoint, tip, fixed)).resolves.toEqual({ kind: "carries" });
  });

  it("carries an approved fix that base already made independently", async () => {
    const { startingPoint, fixed, baseEdit, compare } = await independentlyFixedPath();

    await expect(compare(startingPoint, baseEdit, fixed)).resolves.toEqual({ kind: "carries" });
  });

  it("carries when base undoes a hunk it already held when the fix was read", async () => {
    const { initialBase, commit, git, compare } = await history({ policy });
    await commit("add feature", { feature: "reviewed\n" });
    await git("switch", "main");
    const firstHunk = policy.replace("one", "ONE");
    const baseEdit = await commit("base makes the first edit on its own", { policy: firstHunk });
    await git("switch", "topic");
    const fixed = await commit("fix the first and last lines", { policy: firstHunk.replace("end", "END") });
    const startingPoint = { diffBaseSha: initialBase, headSha: fixed };
    await git("switch", "main");
    await git("revert", "--no-edit", baseEdit);
    const tip = await git("rev-parse", "HEAD");

    await expect(compare(startingPoint, tip, fixed)).resolves.toEqual({ kind: "carries" });
  });
});

async function independentlyFixedPath() {
  const repo = await history();
  const reviewed = await repo.commit("add feature", { feature: "reviewed\n" });
  await repo.git("switch", "main");
  const sameFix = { correction: "fixed\n" };
  const baseEdit = await repo.commit("base makes its own fix", sameFix);
  await repo.git("switch", "topic");
  const fixed = await repo.commit("make approved fix", sameFix);
  return { ...repo, startingPoint: { diffBaseSha: repo.initialBase, headSha: reviewed }, fixed, baseEdit };
}

async function expectRead(result: ReturnType<typeof compareReviewToHead>) {
  expect(["difference", "conflicted-reapplication"]).toContain((await result).kind);
}

describe("The difference a read receives", () => {
  it("reads the difference for a later fix after base adoption, two further reads, and a base revert", async () => {
    const { git, commit, compare, required } = await reviewedAddition();
    await git("switch", "main");
    await git("merge", "--ff-only", required);
    await git("switch", "topic");
    await commit("first further read's fix", { first: "read\n" });
    const lastRead = await commit("second further read's fix", { second: "read\n" });
    const startingPoint = { diffBaseSha: required, headSha: lastRead };
    await git("switch", "main");
    await git("revert", "--no-edit", required);
    const tip = await git("rev-parse", "HEAD");
    await git("switch", "topic");
    const fixed = await commit("make the last fix", { correction: "unread\n" });

    await expectDifference(git, compare(startingPoint, tip, fixed), "A\tcorrection");
  });

  it("reads the difference at the unchanged head when base adopts and reverts its first commit", async () => {
    const { initialBase, required, reviewed, git, compare } = await reviewedAddition();
    const tip = await adoptThenRevert(git, required);

    await expectDifference(git, compare({ diffBaseSha: initialBase, headSha: reviewed }, tip, reviewed), "D\trequired");
  });

  it("reads the difference after base adopts and reverts a reviewed commit and the topic adds an approved fix", async () => {
    const { initialBase, required, reviewed, git, commit, compare } = await reviewedAddition();
    const tip = await adoptThenRevert(git, required);
    await git("switch", "topic");
    const fixed = await commit("make the approved fix", { correction: "unread\n" });

    await expectDifference(git, compare({ diffBaseSha: initialBase, headSha: reviewed }, tip, fixed), "A\tcorrection\nD\trequired");
  });

  it("reads the code difference after a criteria read at the fixed head when base reverts a reviewed commit", async () => {
    const { initialBase, required, git, commit, compare } = await reviewedAddition();
    const fixed = await commit("fix included in the concluded code pass", { correction: "read\n" });
    const codePair = { diffBaseSha: initialBase, headSha: fixed };
    const tip = await adoptThenRevert(git, required);
    const criteriaHead = fixed;

    await expectDifference(git, compare(codePair, tip, criteriaHead), "D\trequired");
  });

  it("reads the difference when base adopts a mid-branch deletion the reviewed head had restored", async () => {
    const { initialBase, commit, git, compare } = await history({ policy: "original\n" });
    const deletion = await commit("remove the policy temporarily", { policy: null });
    const reviewed = await commit("restore the policy and add the feature", {
      policy: "original\n",
      feature: "reviewed\n",
    });
    await git("switch", "main");
    await git("merge", "--ff-only", deletion);

    await expectDifference(git, compare({ diffBaseSha: initialBase, headSha: reviewed }, deletion, reviewed), "A\tpolicy");
  });

  it("reads the difference when base rewinds behind a file held by the read's diff base", async () => {
    const { initialBase, commit, git, compare } = await history();
    await git("switch", "main");
    const readBase = await commit("base adds policy", { policy: "base\n" });
    await git("switch", "topic");
    await git("merge", "--ff-only", "main");
    const reviewed = await commit("add feature", { feature: "reviewed\n" });
    await git("branch", "-f", "main", initialBase);

    await expectDifference(git, compare({ diffBaseSha: readBase, headSha: reviewed }, initialBase, reviewed), "A\tpolicy");
  });

  it("reads the difference when the topic reverts its own reviewed addition", async () => {
    const { initialBase, required, reviewed, git, head, compare } = await reviewedAddition();
    await git("revert", "--no-edit", required);

    await expectDifference(git, compare({ diffBaseSha: initialBase, headSha: reviewed }, initialBase, await head()), "D\trequired");
  });

  it("reads the deletion after base adopts and removes a path during the previous read", async () => {
    const { initialBase, required, reviewed, git, commit, compare } = await reviewedAddition();
    const readHead = await commit("fix the feature", { feature: "fixed\n" });
    const earlierPair = { diffBaseSha: initialBase, headSha: reviewed };
    const startingPoint = { diffBaseSha: await git("merge-base", initialBase, readHead), headSha: readHead };
    await expect(compare(earlierPair, initialBase, readHead)).resolves.toMatchObject({ kind: "difference" });

    const tip = await adoptThenRevert(git, required);
    await expectDifference(git, compare(startingPoint, tip, readHead), "D\trequired");
  });

  it("reads the difference at landing when base removes reviewed content after the merge was planned", async () => {
    const { initialBase, required, reviewed, git, compare } = await reviewedAddition();
    await git("switch", "main");
    await git("merge", "--ff-only", required);
    const startingPoint = { diffBaseSha: initialBase, headSha: reviewed };

    await expect(compare(startingPoint, required, reviewed)).resolves.toEqual({ kind: "carries" });

    await git("revert", "--no-edit", required);
    const landingTip = await git("rev-parse", "HEAD");
    await expectDifference(git, compare(startingPoint, landingTip, reviewed), "D\trequired");
  });

  it("reads the difference when an otherwise unchanged history adds one fix", async () => {
    const { initialBase, reviewed, commit, git, compare } = await reviewedAddition();
    const fixed = await commit("add a fix", { fix: "unread\n" });

    await expectDifference(git, compare({ diffBaseSha: initialBase, headSha: reviewed }, initialBase, fixed), "A\tfix");
  });

  it("reads the difference when base undoes its copy of a fix that carried unread", async () => {
    const { startingPoint, fixed, baseEdit, git, compare } = await independentlyFixedPath();
    await expect(compare(startingPoint, baseEdit, fixed)).resolves.toEqual({ kind: "carries" });

    await git("switch", "main");
    await git("revert", "--no-edit", baseEdit);
    const tip = await git("rev-parse", "HEAD");
    await expectDifference(git, compare(startingPoint, tip, fixed), "A\tcorrection");
  });

  it("reads only the correction when a fix also adds a file base already held at the read", async () => {
    const { commit, git, compare } = await history({ correction: "initial\n" });
    const reviewed = await commit("add feature", { feature: "reviewed\n" });
    await git("switch", "main");
    const observedTip = await commit("base adds the shared file", { shared: "same\n" });
    const startingPoint = { diffBaseSha: await git("merge-base", observedTip, reviewed), headSha: reviewed };
    await git("switch", "topic");
    const fixed = await commit("add the shared file and correct a second file", {
      shared: "same\n",
      correction: "fixed\n",
    });

    await expectDifference(git, compare(startingPoint, observedTip, fixed), "M\tcorrection");
  });

  it("reads the loss from the original pair even though base adoption and revert carry hop by hop", async () => {
    const { initialBase, required, reviewed, git, commit, head, compare } = await reviewedAddition();
    const startingPoint = { diffBaseSha: initialBase, headSha: reviewed };
    await git("switch", "main");
    await git("merge", "--ff-only", required);
    const adoptedTip = await commit("advance base after adoption", { unrelated: "base\n" });
    await git("switch", "topic");
    await git("merge", "--no-edit", "main");
    const carriedHead = await head();
    await expect(compare(startingPoint, adoptedTip, carriedHead)).resolves.toEqual({ kind: "carries" });

    await git("switch", "main");
    await git("revert", "--no-edit", required);
    const revertedTip = await head();
    await git("switch", "topic");
    await git("merge", "--no-edit", "main");
    const finalHead = await head();

    const intermediate = { diffBaseSha: adoptedTip, headSha: carriedHead };
    await expect(compare(intermediate, revertedTip, finalHead)).resolves.toEqual({ kind: "carries" });
    await expectDifference(git, compare(startingPoint, revertedTip, finalHead), "D\trequired");
  });
});

describe("The difference after an accepted stop", () => {
  it("reads the deletion when base adopts and removes the accepted change's file after the ask", async () => {
    const { required, reviewed, git, commit, compare } = await reviewedAddition();
    await git("switch", "main");
    const askTip = await commit("advance base before the ask", { outside: "base\n" });
    const startingPoint = { diffBaseSha: await git("merge-base", askTip, reviewed), headSha: reviewed };
    await git("merge", "--no-edit", required);
    const tip = await commit("remove the adopted file", { required: null });

    await expectDifference(git, compare(startingPoint, tip, reviewed), "D\trequired");
  });

  it("reads the manually resolved conflict after the ask", async () => {
    const { initialBase, reviewed, git, commit, compare } = await reviewedAddition();
    const askTip = initialBase;
    const startingPoint = { diffBaseSha: await git("merge-base", askTip, reviewed), headSha: reviewed };
    await git("switch", "main");
    const tip = await commit("base adds its own required file", { required: "base\n" });
    await git("switch", "topic");
    await expect(git("merge", "--no-edit", tip)).rejects.toMatchObject({ exitCode: 1 });
    const resolved = await commit("resolve the required file by hand", { required: "combined\n" });

    await expectDifference(git, compare(startingPoint, tip, resolved), "M\trequired", ["required"]);
  });
});

async function expectDifference(
  git: Awaited<ReturnType<typeof history>>["git"],
  result: ReturnType<typeof compareReviewToHead>,
  expected: string,
  conflictedPaths: readonly string[] = [],
) {
  const verdict = await result;
  expect(verdict.kind).toBe(conflictedPaths.length === 0 ? "difference" : "conflicted-reapplication");
  if (verdict.kind !== "difference" && verdict.kind !== "conflicted-reapplication") return;
  const input = buildReviewDifferenceInput(verdict);
  expect(await git("diff", "--name-status", "--no-renames", ...input.trees)).toBe(expected);
  expect(input.conflictedPaths).toEqual(conflictedPaths);
}

describe("The current head cannot be compared", () => {
  it("requires reconciliation when the current head no longer merges cleanly into base", async () => {
    const { initialBase, commit, git, compare } = await history({ policy: "initial\n" });
    const reviewed = await commit("topic replaces the policy", { policy: "topic\n" });
    await git("switch", "main");
    const tip = await commit("base replaces the policy differently", { policy: "base\n" });

    await expect(compare({ diffBaseSha: initialBase, headSha: reviewed }, tip, reviewed))
      .resolves.toMatchObject({ kind: "reconcile-first" });
  });

  it("cannot compare a head with two best merge bases", async () => {
    const { initialBase, commit, git, head, compare } = await history();
    const reviewed = await commit("topic adds a feature", { feature: "reviewed\n" });
    await git("switch", "main");
    const baseChange = await commit("base adds a policy", { policy: "base\n" });
    await git("merge", "--no-edit", reviewed);
    const tip = await head();
    await git("switch", "topic");
    await git("merge", "--no-edit", baseChange);

    await expect(compare({ diffBaseSha: initialBase, headSha: reviewed }, tip, await head()))
      .resolves.toMatchObject({ kind: "could-not-run" });
  });
});

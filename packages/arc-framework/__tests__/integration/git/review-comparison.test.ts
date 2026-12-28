import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, it, onTestFinished } from "vitest";

import { compareReviewToHead } from "../../../src/lib/git/review-comparison.js";
import { cleanupTempDir, commitAll, createTempRepo, makeGitExec } from "../../helpers/integration.js";
import { makeTempRoot } from "../../helpers/temp-repo.js";

async function reviewRepo() {
  const cwd = await createTempRepo();
  onTestFinished(() => cleanupTempDir(cwd));
  const exec = makeGitExec(cwd);
  const git = async (...args: string[]) => (await exec("git", args)).stdout;
  const commit = async (path: string, content: string) => {
    await writeFile(join(cwd, path), content);
    await commitAll(cwd, path);
    return git("rev-parse", "HEAD");
  };
  const diffBaseSha = await commit("anchor", "base\n");
  await git("switch", "-c", "topic");
  const headSha = await commit("feature", "reviewed\n");
  const options = { cwd, startingPoint: { diffBaseSha, headSha }, baseTipSha: diffBaseSha, currentHeadSha: headSha };
  return { git, commit, options };
}

it("carries equal clean trees without recording a verdict or altering the checkout", async () => {
  const { git, options } = await reviewRepo();
  const refs = await git("show-ref");
  const index = await readFile(join(options.cwd, ".git", "index"));

  await expect(compareReviewToHead(options)).resolves.toEqual({ kind: "carries" });
  await expect(compareReviewToHead(options)).resolves.toEqual({ kind: "carries" });
  expect(await git("show-ref")).toBe(refs);
  expect(await readFile(join(options.cwd, ".git", "index"))).toEqual(index);
  expect(await git("status", "--porcelain", "--untracked-files=all")).toBe("");
  expect(await git("rev-parse", "HEAD")).toBe(options.currentHeadSha);
});

it("returns the two clean differing trees in read order with both heads as context", async () => {
  const { git, commit, options } = await reviewRepo();
  const currentHeadSha = await commit("fix", "unread\n");
  const reviewedTree = await git("rev-parse", `${options.startingPoint.headSha}^{tree}`);
  const currentTree = await git("rev-parse", `${currentHeadSha}^{tree}`);

  await expect(compareReviewToHead({ ...options, currentHeadSha })).resolves.toEqual({
    kind: "difference",
    trees: [reviewedTree, currentTree],
    conflictedPaths: [],
    startingHeadSha: options.startingPoint.headSha,
    currentHeadSha,
  });
});

async function conflictingReview() {
  const cwd = await createTempRepo();
  onTestFinished(() => cleanupTempDir(cwd));
  const exec = makeGitExec(cwd);
  const git = async (...args: string[]) => (await exec("git", args)).stdout;
  const paths = ["anchor", "policy note"];
  for (const path of paths) await writeFile(join(cwd, path), "original\n");
  await commitAll(cwd, "base with both files");
  const diffBaseSha = await git("rev-parse", "HEAD");
  await git("switch", "-c", "topic");
  for (const path of paths) await writeFile(join(cwd, path), "reviewed\n");
  await commitAll(cwd, "edit both files");
  const headSha = await git("rev-parse", "HEAD");
  await git("switch", "main");
  await git("rm", ...paths);
  await commitAll(cwd, "base deletes both files");
  const baseTipSha = await git("rev-parse", "HEAD");
  await git("switch", "topic");
  return { git, paths, options: { cwd, startingPoint: { diffBaseSha, headSha }, baseTipSha, currentHeadSha: headSha } };
}

it("names every conflicted path when the trees from a re-application and resolved head are equal", async () => {
  const { git, options, paths } = await conflictingReview();
  await expect(git("merge", "--no-edit", "main")).rejects.toMatchObject({ exitCode: 1 });
  await commitAll(options.cwd, "resolve by keeping both reviewed files");
  const currentHeadSha = await git("rev-parse", "HEAD");
  const tree = await git("rev-parse", "HEAD^{tree}");

  await expect(compareReviewToHead({ ...options, currentHeadSha }))
    .resolves.toEqual({
      kind: "conflicted-reapplication",
      trees: [tree, tree],
      conflictedPaths: paths,
      startingHeadSha: options.startingPoint.headSha,
      currentHeadSha,
    });
});

it("requires reconciliation before comparing trees when the current head conflicts", async () => {
  const { git, options } = await conflictingReview();

  await expect(compareReviewToHead(options)).resolves.toEqual({
    kind: "reconcile-first",
    detail: expect.stringMatching(/current head.*conflict/iu),
    remedy: expect.stringContaining(`git merge ${options.baseTipSha}`),
  });

  await expect(git("merge", "--no-edit", "main")).rejects.toMatchObject({ exitCode: 1 });
  await commitAll(options.cwd, "resolve by keeping both reviewed files");
  const currentHeadSha = await git("rev-parse", "HEAD");
  await expect(compareReviewToHead({ ...options, currentHeadSha })).resolves.toMatchObject({
    kind: "conflicted-reapplication",
  });
});

it("asks to deepen a shallow clone and carries once its history is complete", async () => {
  const { options } = await reviewRepo();
  const cwd = await makeTempRoot("arc-shallow-review-");
  onTestFinished(() => cleanupTempDir(cwd));
  const git = makeGitExec(cwd);
  await git("git", ["clone", "--depth=1", "--branch", "topic", pathToFileURL(options.cwd).href, "."]);
  const shallow = { ...options, cwd };

  await expect(compareReviewToHead(shallow)).resolves.toMatchObject({
    kind: "could-not-run",
    reason: "incomplete-history",
    detail: expect.stringMatching(/shallow/iu),
    recovery: { kind: "repair", remedy: expect.stringMatching(/fetch.*unshallow|deepen/iu) },
  });
  await git("git", ["fetch", "--unshallow"]);
  await expect(compareReviewToHead(shallow)).resolves.toEqual({ kind: "carries" });
});

it("compares a moved head the same way as an unmoved head after base reverts a reviewed edit", async () => {
  const { git, commit, options } = await reviewRepo();
  const adopted = options.currentHeadSha;
  const reviewed = await commit("another-feature", "also reviewed\n");
  await git("switch", "main");
  await git("merge", "--ff-only", adopted);
  await git("revert", "--no-edit", adopted);
  const baseTipSha = await git("rev-parse", "HEAD");
  await git("switch", "topic");
  await git("commit", "--amend", "--no-edit", "--author", "Another Author <author@example.invalid>");
  const moved = await git("rev-parse", "HEAD");
  expect(moved).not.toBe(reviewed);
  const input = { ...options, startingPoint: { diffBaseSha: options.startingPoint.diffBaseSha, headSha: reviewed }, baseTipSha };
  const unmovedVerdict = await compareReviewToHead({ ...input, currentHeadSha: reviewed });
  const movedVerdict = await compareReviewToHead({ ...input, currentHeadSha: moved });

  expect(unmovedVerdict).toMatchObject({ kind: "difference", currentHeadSha: reviewed });
  expect(movedVerdict).toEqual({ ...unmovedVerdict, currentHeadSha: moved });
});

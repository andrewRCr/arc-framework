import { expect, it } from "vitest";

import {
  applyAcceptedStopFix,
  compareAcceptedStopToHead,
  deriveAcceptedStopStartingPoint,
} from "../../../src/lib/git/accepted-stop-starting-point.js";
import { deriveLocalReadStartingPoint } from "../../../src/lib/git/local-read-starting-point.js";
import { buildLocalCompleteReviewInput, buildReviewDifferenceInput } from "../../../src/lib/git/review-read-input.js";
import { makeGitProcessError } from "../../helpers/git-exec-fake.js";
import { makeGitExec } from "../../helpers/integration.js";
import { history } from "../../helpers/review-history.js";

it("offers the head at the ask and its merge base with the tip observed for the ask", async () => {
  const { cwd, git, commit } = await history();
  const adopted = await commit("add required file", { required: "accepted\n" });
  const headSha = await commit("add feature", { feature: "accepted\n" });
  await git("switch", "-c", "upstream", adopted);
  const baseTipSha = await commit("base revises the adopted file", { required: "base revision\n" });

  await expect(deriveAcceptedStopStartingPoint({ cwd, baseTipSha, headSha })).resolves.toEqual({
    kind: "offered", startingPoint: { diffBaseSha: adopted, headSha },
  });
});

type History = Awaited<ReturnType<typeof history>>;

async function offer(repo: History, baseTipSha: string, headSha: string) {
  const result = await deriveAcceptedStopStartingPoint({ cwd: repo.cwd, baseTipSha, headSha });
  if (result.kind !== "offered") throw new Error(`Expected an offered stop: ${JSON.stringify(result)}`);
  return result.startingPoint;
}

it.each(["code", "criteria"])("takes only the %s fix head and keeps the base observed for the ask", async (kind) => {
  const repo = await history();
  const { initialBase, commit, git } = repo;
  const required = await commit("add required file", { required: "accepted\n" });
  const accepted = await commit("add feature", { feature: "accepted\n" });
  const stop = await offer(repo, required, accepted);
  await git("branch", "-f", "main", accepted);
  const fixed = await commit("apply the approved fix", { correction: "fixed\n" });
  const codeResponse = { newTarget: { headSha: fixed, diffBaseSha: initialBase } };
  const criteriaLaunch = { headSha: fixed };
  const fixedHead = kind === "code" ? codeResponse.newTarget.headSha : criteriaLaunch.headSha;

  expect(applyAcceptedStopFix(stop, fixedHead)).toEqual({ diffBaseSha: required, headSha: fixed });
});

it("refuses to offer a stop while the head conflicts with the observed tip", async () => {
  const { cwd, commit, git } = await history({ policy: "initial\n" });
  const headSha = await commit("topic changes policy", { policy: "topic\n" });
  await git("switch", "main");
  const baseTipSha = await commit("base changes policy", { policy: "base\n" });

  await expect(deriveAcceptedStopStartingPoint({ cwd, baseTipSha, headSha })).resolves.toMatchObject({
    kind: "reconcile-first", reason: "conflict", remedy: expect.stringContaining(`git merge ${baseTipSha}`),
  });
});

async function afterAskDeletion() {
  const repo = await history();
  const { initialBase, commit, git } = repo;
  const required = await commit("add required file", { required: "accepted\n" });
  const accepted = await commit("add feature", { feature: "accepted\n" });
  const ask = await offer(repo, initialBase, accepted);
  const fixed = await commit("apply the approved fix", { correction: "fixed\n" });
  const startingPoint = applyAcceptedStopFix(ask, fixed);
  await git("switch", "main");
  await git("merge", "--ff-only", required);
  const baseTipSha = await commit("base removes the adopted file", { required: null });
  return { ...repo, startingPoint, required, baseTipSha, currentHeadSha: fixed };
}

it("ends the stop and reads the deletion when base adopts and removes a path after the ask", async () => {
  const { cwd, git, startingPoint, baseTipSha, currentHeadSha } = await afterAskDeletion();
  const result = await compareAcceptedStopToHead({
    cwd, startingPoint, baseTipSha, currentHeadSha, hasConcludedRead: true,
  });
  expect(result).toMatchObject({ kind: "ended", next: "difference", comparison: { kind: "difference" } });
  if (result.kind !== "ended" || result.next === "new-starting-point") return;
  const input = buildReviewDifferenceInput(result.comparison);
  expect(await git("diff", "--name-status", ...input.trees)).toBe("D\trequired");
  expect(input.conflictedPaths).toEqual([]);
});

it("owes a complete pass when the same deletion ends a stop given before any pass", async () => {
  const { cwd, git, startingPoint, required, baseTipSha, currentHeadSha } = await afterAskDeletion();
  const result = await compareAcceptedStopToHead({
    cwd, startingPoint, baseTipSha, currentHeadSha, hasConcludedRead: false,
  });
  expect(result).toMatchObject({ kind: "ended", next: "complete-pass", comparison: { kind: "difference" } });
  if (result.kind !== "ended" || result.next !== "complete-pass") return;

  const input = buildLocalCompleteReviewInput(required, result.comparison);
  expect(input.difference).toEqual(buildReviewDifferenceInput(result.comparison));
  expect(await git("diff", "--name-status", ...input.wholeChange)).toBe("A\tcorrection\nA\tfeature");
  expect(await git("diff", "--name-status", ...buildReviewDifferenceInput(result.comparison).trees)).toBe("D\trequired");
});

it("carries a stop given with a fix when the local base branch lags the observed tip", async () => {
  const repo = await history({ policy: "initial\n" });
  const { cwd, initialBase, commit, git } = repo;
  await commit("topic changes policy", { policy: "topic\n" });
  await git("switch", "-c", "upstream", initialBase);
  const upstream = await commit("upstream changes policy", { policy: "upstream\n" });
  await git("update-ref", "refs/remotes/origin/main", upstream);
  const baseTipSha = await git("rev-parse", "refs/remotes/origin/main");
  await git("switch", "topic");
  await expect(git("merge", "--no-edit", baseTipSha)).rejects.toMatchObject({ exitCode: 1 });
  const accepted = await commit("resolve policy by hand", { policy: "combined\n" });
  const ask = await offer(repo, baseTipSha, accepted);
  const fixed = await commit("apply the approved fix", { correction: "fixed\n" });
  const startingPoint = applyAcceptedStopFix(ask, fixed);

  await expect(compareAcceptedStopToHead({
    cwd, startingPoint, baseTipSha, currentHeadSha: fixed, hasConcludedRead: true,
  })).resolves.toEqual({ kind: "holds" });
  expect(startingPoint).toEqual({ diffBaseSha: baseTipSha, headSha: fixed });
});

it("carries when base adopted the required path before the ask and removes it afterwards", async () => {
  const repo = await history();
  const { cwd, commit, git } = repo;
  const required = await commit("add required file", { required: "accepted\n" });
  const accepted = await commit("add feature", { feature: "accepted\n" });
  await git("switch", "main");
  await git("merge", "--ff-only", required);
  const startingPoint = await offer(repo, required, accepted);
  const baseTipSha = await commit("base removes its adopted file", { required: null });

  await expect(compareAcceptedStopToHead({
    cwd, startingPoint, baseTipSha, currentHeadSha: accepted, hasConcludedRead: true,
  })).resolves.toEqual({ kind: "holds" });
});

async function codePair(repo: History, headSha: string) {
  const result = await deriveLocalReadStartingPoint({
    cwd: repo.cwd, admittedHeadSha: headSha, observedBaseTipSha: repo.initialBase,
    read: { kind: "code-complete", comparison: null, input: buildLocalCompleteReviewInput(repo.initialBase, headSha) },
  });
  if (result.kind !== "credited") throw new Error(`Expected a credited read: ${JSON.stringify(result)}`);
  return result.startingPoint;
}

it("holds at the ask after a refused hosted pass at a hand-resolved merge", async () => {
  const repo = await history({ policy: "initial\n" });
  const { cwd, initialBase, commit, git, compare } = repo;
  const reviewed = await commit("topic changes policy", { policy: "topic\n" });
  const earlier = await codePair(repo, reviewed);
  await git("switch", "main");
  const tip = await commit("base changes policy", { policy: "base\n" });
  await git("switch", "topic");
  await expect(git("merge", "--no-edit", tip)).rejects.toMatchObject({ exitCode: 1 });
  const resolved = await commit("resolve policy by hand", { policy: "combined\n" });
  await git("update-ref", "refs/remotes/origin/main", initialBase);
  const requestTip = await git("rev-parse", "refs/remotes/origin/main");
  await git("update-ref", "refs/remotes/origin/main", tip);
  const completionTip = await git("rev-parse", "refs/remotes/origin/main");
  expect(await git("merge-base", requestTip, resolved)).toBe(initialBase);
  expect(await git("merge-base", completionTip, resolved)).toBe(tip);
  await expect(compare(earlier, tip, resolved)).resolves.toMatchObject({ kind: "conflicted-reapplication" });

  const startingPoint = await offer(repo, completionTip, resolved);
  await expect(compareAcceptedStopToHead({
    cwd, startingPoint, baseTipSha: tip, currentHeadSha: resolved, hasConcludedRead: true,
  })).resolves.toEqual({ kind: "holds" });
});

it("holds at the earlier read's head when base has adopted and revised the first path", async () => {
  const repo = await history();
  const { cwd, commit, git, compare } = repo;
  const required = await commit("add required file", { required: "reviewed\n" });
  const reviewed = await commit("add feature", { feature: "reviewed\n" });
  const earlier = await codePair(repo, reviewed);
  await git("switch", "main");
  await commit("advance base independently", { outside: "base\n" });
  await git("merge", "--no-edit", required);
  const tip = await commit("revise adopted file", { required: "base revision\n" });
  await expect(compare(earlier, tip, reviewed)).resolves.toMatchObject({ kind: "conflicted-reapplication" });

  const startingPoint = await offer(repo, tip, reviewed);
  expect(startingPoint.diffBaseSha).toBe(required);
  await expect(compareAcceptedStopToHead({
    cwd, startingPoint, baseTipSha: tip, currentHeadSha: reviewed, hasConcludedRead: true,
  })).resolves.toEqual({ kind: "holds" });
});

it("ends the stop and reads the conflict when a base merge is resolved by hand after the ask", async () => {
  const repo = await history();
  const { cwd, initialBase, commit, git } = repo;
  const accepted = await commit("add required file", { required: "accepted\n" });
  const startingPoint = await offer(repo, initialBase, accepted);
  await git("switch", "main");
  const baseTipSha = await commit("base adds its own required file", { required: "base\n" });
  await git("switch", "topic");
  await expect(git("merge", "--no-edit", baseTipSha)).rejects.toMatchObject({ exitCode: 1 });
  const currentHeadSha = await commit("resolve the required file by hand", { required: "combined\n" });

  const result = await compareAcceptedStopToHead({
    cwd, startingPoint, baseTipSha, currentHeadSha, hasConcludedRead: true,
  });
  expect(result).toMatchObject({
    kind: "ended", next: "difference", comparison: { kind: "conflicted-reapplication" },
  });
  if (result.kind !== "ended" || result.next === "new-starting-point") return;
  const input = buildReviewDifferenceInput(result.comparison);
  expect(await git("diff", "--name-status", ...input.trees)).toBe("M\trequired");
  expect(input.conflictedPaths).toEqual(["required"]);
});

async function crisscross() {
  const repo = await history();
  const { commit, git, head } = repo;
  const left = await commit("topic adds feature", { feature: "topic\n" });
  await git("switch", "main");
  const right = await commit("base adds policy", { policy: "base\n" });
  await git("merge", "--no-edit", left);
  const baseTipSha = await head();
  await git("switch", "-c", "opposite", left);
  await git("merge", "--no-edit", right);
  return { ...repo, baseTipSha, headSha: await head() };
}

it("offers no stop for two merge bases at the ask and calls for a base merge", async () => {
  const { cwd, baseTipSha, headSha } = await crisscross();

  await expect(deriveAcceptedStopStartingPoint({ cwd, baseTipSha, headSha })).resolves.toMatchObject({
    kind: "reconcile-first", reason: "ambiguous-merge-base", remedy: expect.stringContaining(`git merge ${baseTipSha}`),
  });
});

it("offers no stop for an unrelated head and asks to confirm the branch's base", async () => {
  const repo = await history();
  const { cwd, commit, git, head } = repo;
  const headSha = await commit("topic adds feature", { feature: "topic\n" });
  await git("switch", "--orphan", "unrelated");
  const baseTipSha = await commit("create an unrelated root", { policy: "other history\n" });

  await expect(deriveAcceptedStopStartingPoint({ cwd, baseTipSha, headSha })).resolves.toMatchObject({
    kind: "reconcile-first", reason: "base-unrelated", remedy: expect.stringMatching(/confirm the branch's base/iu),
  });
  await git("switch", "topic");
  await git("merge", "--allow-unrelated-histories", "--no-edit", baseTipSha);
  const reconciled = await head();
  const startingPoint = await offer(repo, baseTipSha, reconciled);
  expect(startingPoint).toEqual({ diffBaseSha: baseTipSha, headSha: reconciled });
});

it("owes a first complete pass when base ends a stop accepted after a refused first hosted pass", async () => {
  const repo = await history();
  const { cwd, initialBase, commit, git } = repo;
  const required = await commit("add required file", { required: "accepted\n" });
  const accepted = await commit("add feature", { feature: "accepted\n" });
  await git("branch", "-f", "main", required);
  const requestTip = await git("rev-parse", "main");
  await git("branch", "-f", "main", initialBase);
  const completionTip = await git("rev-parse", "main");
  expect(await git("merge-base", accepted, requestTip)).toBe(required);
  expect(await git("merge-base", accepted, completionTip)).toBe(initialBase);
  const startingPoint = await offer(repo, completionTip, accepted);
  await git("switch", "main");
  await git("merge", "--ff-only", required);
  const baseTipSha = await commit("base removes the re-adopted file", { required: null });

  const result = await compareAcceptedStopToHead({
    cwd, startingPoint, baseTipSha, currentHeadSha: accepted, hasConcludedRead: false,
  });
  expect(result).toMatchObject({ kind: "ended", next: "complete-pass", comparison: { kind: "difference" } });
  if (result.kind !== "ended" || result.next !== "complete-pass") return;
  const input = buildLocalCompleteReviewInput(required, result.comparison);
  expect(input.difference).toEqual(buildReviewDifferenceInput(result.comparison));
  expect(await git("diff", "--name-status", ...input.wholeChange)).toBe("A\tfeature");
  expect(await git("diff", "--name-status", ...buildReviewDifferenceInput(result.comparison).trees)).toBe("D\trequired");
});

it("holds at the ask after the head with two merge bases merges in base", async () => {
  const repo = await crisscross();
  const { cwd, baseTipSha, git, head } = repo;
  await git("merge", "--no-edit", baseTipSha);
  const reconciled = await head();
  const startingPoint = await offer(repo, baseTipSha, reconciled);

  expect(startingPoint).toEqual({ diffBaseSha: baseTipSha, headSha: reconciled });
  await expect(compareAcceptedStopToHead({
    cwd, startingPoint, baseTipSha, currentHeadSha: reconciled, hasConcludedRead: false,
  })).resolves.toEqual({ kind: "holds" });
});

it("offers a new look or stop only after the missing accepted head is confirmed unrecoverable", async () => {
  const repo = await history();
  const { cwd, initialBase, commit, git } = repo;
  const tree = await git("rev-parse", `${initialBase}^{tree}`);
  const accepted = await git("commit-tree", tree, "-p", initialBase, "-m", "unreferenced accepted head");
  const startingPoint = await offer(repo, initialBase, accepted);
  const currentHeadSha = await commit("add current feature", { feature: "current\n" });
  await git("prune", "--expire=now");
  await expect(git("cat-file", "-e", accepted)).rejects.toThrow();
  const options = { cwd, startingPoint, baseTipSha: initialBase, currentHeadSha, hasConcludedRead: false };

  await expect(compareAcceptedStopToHead(options)).resolves.toMatchObject({
    kind: "blocked", comparison: { kind: "could-not-run", recovery: { kind: "repair" } },
  });
  await expect(compareAcceptedStopToHead({ ...options, confirmedLostStartingPoint: true })).resolves.toMatchObject({
    kind: "ended", next: "new-starting-point", detail: expect.stringContaining(accepted),
    remedy: expect.stringMatching(/new look.*accepted stop/iu),
  });
});

it("leaves the stop standing when Git cannot verify commits and holds on retry", async () => {
  const repo = await history();
  const { cwd, initialBase, commit } = repo;
  const currentHeadSha = await commit("add accepted feature", { feature: "accepted\n" });
  const startingPoint = await offer(repo, initialBase, currentHeadSha);
  const git = makeGitExec(cwd);
  let failVerification = true;
  const options = {
    cwd, startingPoint, baseTipSha: initialBase, currentHeadSha,
    hasConcludedRead: false, confirmedLostStartingPoint: true,
  } as const;

  const first = await compareAcceptedStopToHead({
    ...options,
    exec: (command, args, controls) => {
      if (failVerification && args[0] === "cat-file") {
        failVerification = false;
        throw makeGitProcessError({ command, args, timedOut: true });
      }
      return git(command, args, controls);
    },
  });
  expect(first).toMatchObject({
    kind: "blocked", comparison: { kind: "could-not-run", recovery: { kind: "retry" } },
  });
  await expect(compareAcceptedStopToHead(options)).resolves.toEqual({ kind: "holds" });
});

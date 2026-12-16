import { expect, it } from "vitest";

import { workUnitPathTreatmentContext } from "../../../src/lib/base-drift/current-adapters.js";
import { compareReviewToHead } from "../../../src/lib/git/review-comparison.js";
import { resolveArcPath, resolveWorkUnitSpecExportPath } from "../../../src/lib/layout/index.js";
import { resolveCandidateRecordRelativePath } from "../../../src/lib/store/kinds/review/paths.js";
import { history } from "../../helpers/review-history.js";

const workUnit = "review-work";
const roadmap = resolveArcPath({ kind: "project-document", document: "roadmap" });
const specCopy = resolveWorkUnitSpecExportPath(workUnit);
const context = workUnitPathTreatmentContext(workUnit);

async function reviewedHistory(initial?: Parameters<typeof history>[0]) {
  const repo = await history(initial);
  const reviewed = await repo.commit("add reviewed feature", { feature: "reviewed\n" });
  const startingPoint = { diffBaseSha: repo.initialBase, headSha: reviewed };
  return { ...repo, startingPoint };
}

it("carries a difference containing only the roadmap and the owning unit's committed spec copy", async () => {
  const { cwd, initialBase, commit, startingPoint } = await reviewedHistory();
  const fixed = await commit("write the roadmap and the spec copy", {
    [roadmap]: "regenerated\n",
    [specCopy]: "exported\n",
  });

  await expect(compareReviewToHead({
    cwd, startingPoint, baseTipSha: initialBase, currentHeadSha: fixed, treatmentContext: context,
  })).resolves.toEqual({ kind: "carries" });
});

it("reads the whole difference when one reviewable file changes along with the exempt files", async () => {
  const { cwd, git, initialBase, commit, startingPoint } = await reviewedHistory();
  const fixed = await commit("update the feature, roadmap and spec copy", {
    feature: "corrected\n",
    [roadmap]: "regenerated\n",
    [specCopy]: "exported\n",
  });

  const verdict = await compareReviewToHead({
    cwd, startingPoint, baseTipSha: initialBase, currentHeadSha: fixed, treatmentContext: context,
  });
  expect(verdict.kind).toBe("difference");
  if (verdict.kind !== "difference") return;
  expect((await git("diff", "--name-only", ...verdict.trees)).split("\n").sort())
    .toEqual(["feature", roadmap, specCopy].sort());
});

it("reads a move from a reviewable file to the exempt spec copy", async () => {
  const text = "the same content at each path\n";
  const { cwd, git, initialBase, commit, startingPoint } = await reviewedHistory({ draft: text });
  const fixed = await commit("move the draft into the committed spec copy", { draft: null, [specCopy]: text });
  expect(await git("diff", "--find-renames", "--diff-filter=R", "--name-only", startingPoint.headSha, fixed))
    .toBe(specCopy);

  const verdict = await compareReviewToHead({
    cwd, startingPoint, baseTipSha: initialBase, currentHeadSha: fixed, treatmentContext: context,
  });
  expect(verdict.kind).toBe("difference");
  if (verdict.kind !== "difference") return;
  expect((await git("diff", "--name-status", "--no-renames", ...verdict.trees)).split("\n").sort())
    .toEqual([`A\t${specCopy}`, "D\tdraft"]);
});

it.each([
  ["the exempt roadmap", [roadmap]],
  ["the exempt roadmap and a reviewable file", [roadmap, "feature"]],
] as const)("reads every conflict when base deletes %s", async (_description, paths) => {
  const initial = Object.fromEntries(paths.map((path) => [path, "initial\n"]));
  const { cwd, git, initialBase, commit } = await history(initial);
  const reviewed = await commit("edit the paths on the topic", Object.fromEntries(
    paths.map((path) => [path, "topic\n"]),
  ));
  await git("switch", "main");
  const tip = await commit("remove the paths on base", Object.fromEntries(paths.map((path) => [path, null])));
  await git("switch", "topic");
  await expect(git("merge", "--no-edit", tip)).rejects.toMatchObject({ exitCode: 1 });
  const resolved = await commit("keep the edited paths");
  const startingPoint = { diffBaseSha: initialBase, headSha: reviewed };

  await expect(compareReviewToHead({
    cwd, startingPoint, baseTipSha: tip, currentHeadSha: resolved, treatmentContext: context,
  })).resolves.toMatchObject({ kind: "conflicted-reapplication", conflictedPaths: paths });
});

it("reads a projected record without its owning unit's context and carries with it", async () => {
  const { cwd, initialBase, commit, startingPoint } = await reviewedHistory();
  const projectedRecord = resolveCandidateRecordRelativePath(workUnit);
  const fixed = await commit("update a projected record", { [projectedRecord]: "updated\n" });
  const options = { cwd, startingPoint, baseTipSha: initialBase, currentHeadSha: fixed };

  await expect(compareReviewToHead(options)).resolves.toMatchObject({ kind: "difference" });
  await expect(compareReviewToHead({ ...options, treatmentContext: context })).resolves.toEqual({ kind: "carries" });
});

it("carries a roadmap-only difference with and without a work unit context", async () => {
  const { cwd, initialBase, commit, startingPoint } = await reviewedHistory();
  const fixed = await commit("regenerate the roadmap", { [roadmap]: "regenerated\n" });
  const options = { cwd, startingPoint, baseTipSha: initialBase, currentHeadSha: fixed };

  await expect(compareReviewToHead({ ...options, treatmentContext: context })).resolves.toEqual({ kind: "carries" });
  await expect(compareReviewToHead(options)).resolves.toEqual({ kind: "carries" });
});

it("carries a projected path with a literal Unicode replacement character in its name", async () => {
  const { cwd, initialBase, commit, startingPoint } = await reviewedHistory();
  const projectedPath = "projected-\ufffd";
  const fixed = await commit("update the projected record", { [projectedPath]: "updated\n" });
  const treatmentContext = { workUnit, projectionPaths: new Set([projectedPath]) };

  await expect(compareReviewToHead({
    cwd, startingPoint, baseTipSha: initialBase, currentHeadSha: fixed, treatmentContext,
  })).resolves.toEqual({ kind: "carries" });
});

import { expect, it } from "vitest";

import {
  admitHostedReview,
  completeHostedReview,
  type HostedReviewObservation,
} from "../../../src/lib/git/hosted-review-starting-point.js";
import { resolveArcPath, resolveWorkUnitSpecExportPath } from "../../../src/lib/layout/index.js";
import { workUnitPathTreatmentContext } from "../../../src/lib/base-drift/current-adapters.js";
import { scriptGitExec, scriptRawGitExec, type GitExecScriptEntry } from "../../helpers/git-exec-fake.js";

const diffBase = "1".repeat(40);
const head = "2".repeat(40);
const requestTip = "3".repeat(40);
const completionTip = "4".repeat(40);
const request = { headSha: head, admittedBase: "main", earlierStartingPoint: null };

function observed(baseTipSha = requestTip, mergeBase = diffBase, pullRequestBase = "main"): HostedReviewObservation {
  return { kind: "observed", baseTipSha, mergeBase: { status: "resolved", mergeBase }, pullRequestBase };
}

function gitOptions(entries: GitExecScriptEntry[] = []) {
  const exec = scriptGitExec([
    ...entries,
    { match: ["rev-parse", "--is-shallow-repository"], responses: [{ stdout: "false" }] },
    { match: { prefix: ["merge-base", "--all"] }, responses: [{ stdout: diffBase }] },
    { match: ["merge-base", "--is-ancestor", requestTip, completionTip], responses: [{ stdout: "" }] },
  ]).exec;
  return { cwd: "/fixture", exec };
}

async function admitted(options = gitOptions(), observation = observed()) {
  const result = await admitHostedReview(options, request, observation);
  if (result.kind !== "admitted") throw new Error(`Expected admission, received ${JSON.stringify(result)}`);
  return result.request;
}

it("refuses completion when the request head's sole merge base changes", async () => {
  const options = gitOptions([
    { match: ["merge-base", "--all", completionTip, head], responses: [{ stdout: head }] },
  ]);
  const open = await admitted(options);
  await expect(completeHostedReview(options, open, observed(completionTip, head))).resolves.toMatchObject({
    kind: "refused-completion",
    reason: "merge-base-changed",
  });
});

it("refuses a non-descendant completion tip with the same merge base", async () => {
  const options = gitOptions([
    { match: ["merge-base", "--is-ancestor", requestTip, completionTip], responses: [{ failure: { exitCode: 1 } }] },
  ]);
  const open = await admitted(options);
  await expect(completeHostedReview(options, open, observed(completionTip))).resolves.toMatchObject({
    kind: "refused-completion",
    reason: "base-tip-not-descendant",
  });
});

it("refuses a retarget at an identical base tip", async () => {
  const options = gitOptions();
  const open = await admitted(options);
  await expect(completeHostedReview(options, open, observed(requestTip, diffBase, "another-base"))).resolves.toMatchObject({
    kind: "refused-completion",
    reason: "pull-request-base-changed",
  });
});

const earlierHead = "5".repeat(40);
const reviewTree = "6".repeat(40);
const baseTree = "7".repeat(40);
const rerequest = { ...request, earlierStartingPoint: { diffBaseSha: diffBase, headSha: earlierHead } };

function comparisonOptions(changedTip: string, path = "feature", conflicted = false) {
  const options = gitOptions([
    {
      match: ["cat-file", "--batch-check"],
      responses: [({ options }) => ({
        stdout: String(options?.input).trim().split("\n").map((oid) => `${oid} commit 200`).join("\n"),
      })],
    },
    { match: { prefix: ["merge-tree", "--write-tree"] }, responses: [{ stdout: baseTree }] },
    { match: { prefix: ["diff", "--name-only"] }, responses: [{ stdout: `${path}\0` }] },
  ]);
  const rawExec = scriptRawGitExec([
    {
      match: { prefix: ["merge-tree", "--write-tree"] },
      responses: [({ args }) => {
        const [tip, comparedHead] = args.slice(-2);
        if (comparedHead !== earlierHead) throw new Error("The fake has no composition for any other head");
        const tree = tip === changedTip && args.includes("--merge-base") ? reviewTree : baseTree;
        if (conflicted && tree === reviewTree) {
          return { failure: { exitCode: 1, stdout: Buffer.from(`${baseTree}\0${path}\0`) } };
        }
        return { stdout: Buffer.from(`${tree}\0`) };
      }],
    },
  ]).exec;
  return { ...options, rawExec };
}

it("checks the earlier pair against the request tip, using its own head", async () => {
  await expect(admitHostedReview(comparisonOptions(requestTip), rerequest, observed())).resolves.toMatchObject({
    kind: "not-admitted",
    reason: "earlier-coverage-changed",
  });
});

it("checks the earlier pair again against the completion tip, using its own head", async () => {
  const options = comparisonOptions(completionTip);
  const admission = await admitHostedReview(options, rerequest, observed());
  if (admission.kind !== "admitted") throw new Error(`Expected admission, received ${JSON.stringify(admission)}`);
  await expect(completeHostedReview(options, admission.request, observed(completionTip))).resolves.toMatchObject({
    kind: "refused-completion",
    reason: "earlier-coverage-changed",
  });
});

it("admits a request when only the roadmap and the owning unit's spec copy differ", async () => {
  const roadmap = resolveArcPath({ kind: "project-document", document: "roadmap" });
  const specCopy = resolveWorkUnitSpecExportPath("review-work");
  const options = {
    ...comparisonOptions(requestTip, `${roadmap}\0${specCopy}`),
    treatmentContext: workUnitPathTreatmentContext("review-work"),
  };
  await expect(admitHostedReview(options, rerequest, observed())).resolves.toMatchObject({ kind: "admitted" });
});

it("credits the request's merge base and exact head after a forward base advance", async () => {
  const options = gitOptions();
  const open = await admitted(options);
  await expect(completeHostedReview(options, open, observed(completionTip))).resolves.toEqual({
    kind: "starting-point",
    startingPoint: { diffBaseSha: diffBase, headSha: head },
    countsPass: true,
  });
});

it("blocks an exempt roadmap conflict even when the merge trees match", async () => {
  const roadmap = resolveArcPath({ kind: "project-document", document: "roadmap" });
  const options = comparisonOptions(requestTip, roadmap, true);
  await expect(admitHostedReview(options, rerequest, observed())).resolves.toMatchObject({
    kind: "not-admitted",
    reason: "earlier-coverage-changed",
  });
});

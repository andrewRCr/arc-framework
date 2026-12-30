import { expect, it, vi } from "vitest";

import {
  admitHostedReview,
  completeHostedReview,
  type HostedReviewObservation,
} from "../../../src/lib/git/hosted-review-starting-point.js";
import type { SoleMergeBaseResult } from "../../../src/lib/git/base-overlap.js";
import { checkpointUnrelatedBaseRemedy } from "../../../src/scripts/integration/spine-refusal.js";
import { scriptGitExec, scriptRawGitExec, type GitExecScriptEntry } from "../../helpers/git-exec-fake.js";

const mergeBase = "1".repeat(40);
const headSha = "2".repeat(40);
const requestTip = "3".repeat(40);
const laterTip = "4".repeat(40);
const request = { headSha, admittedBase: "main", earlierStartingPoint: null };

const ambiguous = {
  status: "ambiguous", count: 2, detail: "The revisions have more than one best merge base.",
} as const;
const unrelated = { status: "unrelated", detail: "The revisions have no common ancestor." } as const;

function observed(
  baseTipSha = requestTip,
  base: SoleMergeBaseResult = { status: "resolved", mergeBase },
): HostedReviewObservation {
  return { kind: "observed", baseTipSha, mergeBase: base, pullRequestBase: "main" };
}

function gitOptions(entries: GitExecScriptEntry[] = []) {
  const exec = scriptGitExec([
    ...entries,
    { match: ["rev-parse", "--is-shallow-repository"], responses: [{ stdout: "false" }] },
    { match: { prefix: ["merge-base", "--all"] }, responses: [{ stdout: mergeBase }] },
    { match: ["merge-base", "--is-ancestor", requestTip, laterTip], responses: [{ stdout: "" }] },
  ]).exec;
  return { cwd: "/fixture", exec };
}

async function admitted(options = gitOptions()) {
  const admission = await admitHostedReview(options, request, observed());
  if (admission.kind !== "admitted") throw new Error(`Expected admission, received ${JSON.stringify(admission)}`);
  return admission.request;
}

it("spends and records nothing when request observation fails, then admits after retry", async () => {
  const options = gitOptions();
  await expect(admitHostedReview(options, request, { kind: "unavailable", detail: "Could not read the remote tip." }))
    .resolves.toMatchObject({
      kind: "not-admitted", countsPass: false, recordRequest: false, reason: "observation-unavailable",
      remedy: { kind: "retry" },
    });
  await expect(admitHostedReview(options, request, observed())).resolves.toMatchObject({ kind: "admitted" });
});

it("asks for a base merge with two merge bases and admits after reconciliation", async () => {
  const options = gitOptions([
    { match: ["merge-base", "--all", requestTip, headSha], responses: [{ stdout: `${mergeBase}\n${laterTip}` }] },
  ]);
  await expect(admitHostedReview(options, request, observed(requestTip, ambiguous))).resolves.toMatchObject({
    kind: "not-admitted", countsPass: false, recordRequest: false, reason: "ambiguous-merge-base",
    remedy: { kind: "reconcile-base", base: "main", baseTipSha: requestTip },
  });
  await expect(admitHostedReview(options, { ...request, headSha: laterTip }, observed()))
    .resolves.toMatchObject({ kind: "admitted" });
});

it("asks to confirm the branch base when the histories have no common ancestor", async () => {
  const options = gitOptions([
    { match: ["merge-base", "--all", requestTip, headSha], responses: [{ failure: { exitCode: 1 } }] },
  ]);
  await expect(admitHostedReview(options, request, observed(requestTip, unrelated))).resolves.toMatchObject({
    kind: "not-admitted", countsPass: false, recordRequest: false, reason: "base-unrelated",
    remedy: { kind: "confirm-branch-base", instruction: checkpointUnrelatedBaseRemedy(requestTip) },
  });
});

it.each([
  [ambiguous, { stdout: `${mergeBase}\n${headSha}` }],
  [unrelated, { failure: { exitCode: 1 } }],
] as const)("refuses an observed $status merge base at completion and spends the pass", async (base, response) => {
  const options = gitOptions([
    { match: ["merge-base", "--all", laterTip, headSha], responses: [response] },
  ]);
  const open = await admitted(options);
  await expect(completeHostedReview(options, open, observed(laterTip, base))).resolves.toMatchObject({
    kind: "refused-completion", reason: "merge-base-changed", detail: base.detail, countsPass: true,
    remedy: { kind: "fresh-read" },
  });
});

it("leaves an unobserved completion open without counting a pass and settles it on retry", async () => {
  const options = gitOptions([
    { match: ["merge-base", "--is-ancestor", requestTip, laterTip], responses: [
      { failure: { exitCode: 128 } }, { stdout: "" },
    ] },
  ]);
  const open = await admitted(options);
  await expect(completeHostedReview(options, open, observed(laterTip))).resolves.toMatchObject({
    kind: "completion-not-observed", countsPass: false, requestOpen: true, providerRunSpent: true,
    remedy: { kind: "retry-completion" },
  });
  await expect(completeHostedReview(options, open, observed(laterTip))).resolves.toMatchObject({
    kind: "starting-point", countsPass: true, startingPoint: { diffBaseSha: mergeBase, headSha },
  });
});

it("refuses a retarget without reading the original base tip", async () => {
  const options = gitOptions();
  const open = await admitted(options);
  const observation = { pullRequestHeadSha: headSha, pullRequestBase: "release" };
  const readBaseTip = vi.fn().mockRejectedValue(new Error("The original base is unavailable."));
  await expect(completeHostedReview(options, open, { kind: "live", ...observation, readBaseTip }))
    .resolves.toMatchObject({ kind: "refused-completion", reason: "pull-request-base-changed", observation,
      countsPass: true, remedy: { kind: "fresh-read" } });
  expect(readBaseTip).not.toHaveBeenCalled();
});

it("waits for a complete graph before deciding that a completion's base changed", async () => {
  const options = gitOptions([
    { match: ["rev-parse", "--is-shallow-repository"], responses: [
      { stdout: "false" }, { stdout: "true" }, { stdout: "false" },
    ] },
    { match: ["merge-base", "--all", laterTip, headSha], responses: [{ stdout: laterTip }] },
  ]);
  const open = await admitted(options);
  await expect(completeHostedReview(options, open, observed(laterTip, { status: "resolved", mergeBase: laterTip })))
    .resolves.toMatchObject({ kind: "completion-not-observed", detail: expect.stringContaining("--unshallow") });
  await expect(completeHostedReview(options, open, observed(laterTip, { status: "resolved", mergeBase: laterTip })))
    .resolves.toMatchObject({ kind: "refused-completion", reason: "merge-base-changed" });
});

it("keeps the request open when the completion's merge base does not verify for its exact head", async () => {
  const options = gitOptions();
  const open = await admitted(options);
  await expect(completeHostedReview(options, open, observed(laterTip, { status: "resolved", mergeBase: laterTip })))
    .resolves.toMatchObject({ kind: "completion-not-observed", requestOpen: true });
  await expect(completeHostedReview(options, open, observed(laterTip))).resolves.toMatchObject({
    kind: "starting-point", startingPoint: { diffBaseSha: mergeBase, headSha },
  });
});

it("offers a local read or accepted stop when the new base conflicts with an earlier pair", async () => {
  const earlierHead = "5".repeat(40);
  const tree = "6".repeat(40);
  const options = gitOptions([
    {
      match: ["cat-file", "--batch-check"],
      responses: [({ options }) => ({
        stdout: String(options?.input).trim().split("\n").map((oid) => `${oid} commit 200`).join("\n"),
      })],
    },
    { match: { prefix: ["merge-tree", "--write-tree"] }, responses: [{ stdout: tree }] },
  ]);
  const rawExec = scriptRawGitExec([{
    match: ["merge-tree", "--write-tree", "--name-only", "-z", "--no-messages", requestTip, earlierHead],
    responses: [{ failure: { exitCode: 1, stdout: Buffer.from(`${tree}\0policy\0`) } }],
  }]).exec;
  const withEarlierRead = { ...request, earlierStartingPoint: { diffBaseSha: mergeBase, headSha: earlierHead } };
  await expect(admitHostedReview({ ...options, rawExec }, withEarlierRead, observed())).resolves.toMatchObject({
    kind: "not-admitted", countsPass: false, recordRequest: false, reason: "earlier-coverage-changed",
    remedy: { kind: "local-read-or-accepted-stop" },
  });
});

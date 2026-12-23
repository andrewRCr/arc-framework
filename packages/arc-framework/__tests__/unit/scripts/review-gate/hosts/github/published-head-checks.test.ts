/** The required rollup and pull request's own run at an exact head. */
import { expect, it } from "vitest";
import { createGhRequiredChecksPort } from "../../../../../../src/scripts/review-gate/hosts/github/checks-await.js";
import { observeRequiredChecks } from "../../../../../../src/scripts/review-gate/checks-await.js";
import { publishedCheckHost, publishedTarget, pullRequestRun } from "../../../../../helpers/github-published-checks.js";

const witness = { ...publishedTarget, event: "pull_request", runId: 151, workflowId: 73, attempt: 1 };

function observe(host: ReturnType<typeof publishedCheckHost>) {
  return observeRequiredChecks(publishedTarget, { signal: new AbortController().signal,
    port: createGhRequiredChecksPort(host, publishedTarget.headSha), waitForFirstReport: async () => {} });
}

it("retains the named required check and the run that reported it", async () => {
  const host = publishedCheckHost({
    rows: () => [{ name: "Lint", state: "SUCCESS", bucket: "pass", link: "https://github.com/owner/repo/actions/runs/151/job/123" }],
    runs: () => [pullRequestRun()],
  });
  await expect(observe(host)).resolves.toMatchObject({ state: "green", checks: [{ name: "Lint", witness }] });
});

it("uses the pull request's own workflow run when the required rollup is empty", async () => {
  const host = publishedCheckHost({ runs: () => [pullRequestRun()] });
  await expect(observe(host)).resolves.toMatchObject({ state: "green", checks: [{ name: "CI", witness }] });
});

it("waits once for a first report and accepts the second read", async () => {
  let observations = 0;
  const host = publishedCheckHost({ runs: () => ++observations === 1 ? [] : [pullRequestRun()] });
  await expect(observe(host)).resolves.toMatchObject({ state: "green", checks: [{ name: "CI", witness }] });
});

const unreported = "ARC found no required status check in the base branch's protection or rulesets, and this head's "
  + "checks have not reported. ARC reads no other merge rule, so the host still decides the merge.";

it("waits once, then notes that it found no required status check and the head's checks have not reported", async () => {
  let observations = 0;
  const host = publishedCheckHost({ runs: () => { observations++; return []; } });
  await expect(observe(host)).resolves.toEqual({
    schemaVersion: 1, mode: "review-checks-observe", ...publishedTarget,
    state: "unreported", nextAction: "complete", checks: [], detail: unreported,
  });
  expect(observations).toBe(2);
});

it("holds a configured required context that has not reported after the reread", async () => {
  let observations = 0;
  const host = publishedCheckHost({ contexts: ["ci-ok"], runs: () => { observations++; return []; } });
  await expect(observe(host)).resolves.toEqual({
    schemaVersion: 1, mode: "review-checks-observe", ...publishedTarget,
    state: "pending", nextAction: "retry", checks: [{ name: "ci-ok", state: "pending" }], diagnosticFailures: [],
  });
  expect(observations).toBe(0);
});


it.each([
  ["diagnostic dispatch", { event: "workflow_dispatch" }],
  ["branch push", { event: "push" }],
  ["different repository", { repository: { id: 49, full_name: "owner/other" } }],
  ["different pull request", { pull_requests: [{ number: 43, head: { sha: publishedTarget.headSha }, base: { repo: { id: 49 } } }] }],
  ["different head", { head_sha: "b".repeat(40) }],
  ["missing association", { pull_requests: [] }],
] as const)("excludes a %s run from the fallback", async (_label, overrides) => {
  const host = publishedCheckHost({ runs: () => [pullRequestRun(overrides)] });
  await expect(observe(host)).resolves.toMatchObject({ state: "unreported", checks: [], detail: unreported });
});

it("does not treat a required row linked to a diagnostic dispatch as green", async () => {
  const host = publishedCheckHost({
    rows: () => [{ name: "Lint", state: "SUCCESS", bucket: "pass", link: "https://github.com/owner/repo/actions/runs/151/job/123" }],
    runs: () => [pullRequestRun({ event: "workflow_dispatch" })],
  });
  await expect(observe(host)).resolves.toMatchObject({ state: "pending", checks: [{ name: "Lint", state: "pending" }] });
});


it("keeps the eligible run after the base branch advances without a new pull-request head", async () => {
  let base = "a".repeat(40);
  const run = pullRequestRun({ pull_requests: [{ number: publishedTarget.pullRequest, head: { sha: publishedTarget.headSha },
    base: { sha: base, repo: { id: 49 } } }] });
  const host = publishedCheckHost({ base: () => base, runs: () => [run] });
  await expect(observe(host)).resolves.toMatchObject({ state: "green", checks: [{ name: "CI", witness }] });
  base = "b".repeat(40);
  await expect(observe(host)).resolves.toMatchObject({ state: "green", checks: [{ name: "CI", witness }] });
});

it("does not reuse a green required row from an earlier attempt of the run", async () => {
  const host = publishedCheckHost({
    rows: () => [{ name: "Lint", state: "SUCCESS", bucket: "pass", link: "https://github.com/owner/repo/actions/runs/151/job/123" }],
    runs: () => [pullRequestRun({ status: "in_progress", conclusion: null, run_attempt: 2 })],
  });
  await expect(observe(host)).resolves.toMatchObject({ state: "pending", checks: [{ name: "Lint", state: "pending" }] });
});

it("does not count a required row linked to an Actions job in another repository", async () => {
  const host = publishedCheckHost({
    rows: () => [{ name: "Lint", state: "SUCCESS", bucket: "pass", link: "https://github.com/other/repo/actions/runs/151/job/123" }],
    runs: () => [pullRequestRun()],
  });
  await expect(observe(host)).resolves.toMatchObject({ state: "pending", checks: [{ name: "Lint", state: "pending" }] });
});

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

const buckets = { pass: "SUCCESS", fail: "FAILURE", pending: "IN_PROGRESS" } as const;

function lintRow(run: number, job: number, bucket: keyof typeof buckets = "pass") {
  return { name: "Lint", state: buckets[bucket], bucket, link: `https://github.com/owner/repo/actions/runs/${run}/job/${job}` };
}

// a newer run number than the pull request's own run, so only a key that includes the trigger keeps both
const pushRun = (overrides: Record<string, unknown> = {}) => pullRequestRun({
  id: 152, run_number: 9, event: "push", pull_requests: [], ...overrides,
});

it("counts a required check that a pull request run and a push run of one workflow both passed", async () => {
  const host = publishedCheckHost({ rows: () => [lintRow(151, 123), lintRow(152, 124)], runs: () => [pullRequestRun(), pushRun()] });
  await expect(observe(host)).resolves.toMatchObject({ state: "green", checks: [{ name: "Lint", state: "green", witness }] });
});

it("counts a required check that runs only on push", async () => {
  const host = publishedCheckHost({ rows: () => [lintRow(152, 124)], runs: () => [pushRun()] });
  await expect(observe(host)).resolves.toEqual({
    schemaVersion: 1, mode: "review-checks-observe", ...publishedTarget,
    state: "green", nextAction: "complete", checks: [{ name: "Lint", state: "green" }], succeeded: ["Lint"],
  });
});

it.each([
  ["a run that a newer run of the same workflow and trigger replaced", [lintRow(150, 120, "fail"), lintRow(151, 123)],
    [pullRequestRun({ id: 150, run_number: 7, conclusion: "failure" }), pullRequestRun()]],
  ["an attempt that a newer attempt of the same run replaced", [lintRow(151, 120, "fail"), lintRow(151, 123)], [pullRequestRun({ run_attempt: 2 })]],
  ["a hand dispatch", [lintRow(153, 125, "fail"), lintRow(151, 123)],
    [pullRequestRun({ id: 153, run_number: 10, event: "workflow_dispatch", pull_requests: [], conclusion: "failure" }),
      pullRequestRun()]],
] as const)("leaves out a row from %s", async (_label, rows, runs) => {
  const host = publishedCheckHost({ rows: () => [...rows], runs: () => [...runs], attemptJobs: [123] });
  await expect(observe(host)).resolves.toMatchObject({
    state: "green", checks: [{ name: "Lint", state: "green", witness: { runId: 151 } }],
  });
});

const runOutcome = (bucket: keyof typeof buckets) => bucket === "pending" ? { status: "in_progress", conclusion: null }
  : { conclusion: bucket === "pass" ? "success" : "failure" };

it.each([
  ["fail", "pass", "failed"],
  ["fail", "pending", "failed"],
  ["pass", "pending", "pending"],
] as const)("reads a push run's %s beside the pull request run's %s as %s", async (push, own, state) => {
  // the push run is the older one, so it stays counted only while the trigger keeps the two apart
  const host = publishedCheckHost({
    rows: () => [lintRow(152, 124, push), lintRow(151, 123, own)],
    runs: () => [pushRun({ run_number: 7, ...runOutcome(push) }), pullRequestRun(runOutcome(own))],
  });
  await expect(observe(host)).resolves.toMatchObject({ state, checks: [{ name: "Lint", state }] });
});

const successRow = (run: number, job: number) => lintRow(run, job);
const skippedRow = (run: number, job: number) => ({ ...lintRow(run, job), state: "SKIPPED", bucket: "skipping" });
const neutralRow = (run: number, job: number) => ({ ...lintRow(run, job), state: "NEUTRAL", bucket: null });

it.each([
  ["successful", successRow(151, 123), ["Lint"]],
  ["skipped", skippedRow(151, 123), []],
  ["neutral", neutralRow(151, 123), []],
] as const)("reads a %s check as passed, and as a success only where the host calls it one", async (_label, row, succeeded) => {
  const host = publishedCheckHost({ rows: () => [row], runs: () => [pullRequestRun()] });
  await expect(observe(host)).resolves.toMatchObject({ state: "green", checks: [{ name: "Lint", state: "green" }], succeeded });
});

it("reads a check as a success where one of its counting rows is skipped and another succeeded", async () => {
  const host = publishedCheckHost({
    rows: () => [skippedRow(151, 123), successRow(152, 124)], runs: () => [pullRequestRun(), pushRun()],
  });
  await expect(observe(host)).resolves.toMatchObject({ state: "green", checks: [{ name: "Lint", state: "green" }], succeeded: ["Lint"] });
});

it.each([
  ["a run that a newer one replaced", [successRow(150, 120), skippedRow(151, 123)],
    [pullRequestRun({ id: 150, run_number: 7 }), pullRequestRun()]],
  ["an attempt that a newer one replaced", [successRow(151, 120), skippedRow(151, 123)], [pullRequestRun({ run_attempt: 2 })]],
  ["a run started by hand", [successRow(153, 125), skippedRow(151, 123)],
    [pullRequestRun({ id: 153, run_number: 10, event: "workflow_dispatch", pull_requests: [] }), pullRequestRun()]],
] as const)("reads a check its current run skipped as no success beside a successful row from %s", async (_label, rows, runs) => {
  const host = publishedCheckHost({ rows: () => [...rows], runs: () => [...runs], attemptJobs: [123] });
  await expect(observe(host)).resolves.toMatchObject({ state: "green", checks: [{ name: "Lint", state: "green" }], succeeded: [] });
});

it("counts required rows outside GitHub Actions by the same rule", async () => {
  const row = (bucket: "pass" | "fail", build: number) => ({
    name: "Lint", state: buckets[bucket], bucket, link: `https://ci.example.com/build/${build}`,
  });
  const host = publishedCheckHost({ rows: () => [row("fail", 1), row("pass", 2)] });
  await expect(observe(host)).resolves.toMatchObject({ state: "failed", checks: [{ name: "Lint", state: "failed" }] });
});

it("uses the pull request's own workflow run when the required rollup is empty", async () => {
  const host = publishedCheckHost({ runs: () => [pullRequestRun()] });
  await expect(observe(host)).resolves.toMatchObject({ state: "green", checks: [{ name: "CI", witness }] });
});

it("never reads the pull request's own successful run as a required check's success", async () => {
  const reading = await observe(publishedCheckHost({ runs: () => [pullRequestRun()] }));
  expect(reading).toMatchObject({ state: "green", checks: [{ name: "CI", state: "green" }] });
  expect(reading).not.toHaveProperty("succeeded");
});

it("waits once for a first report and accepts the second read", async () => {
  let observations = 0;
  const host = publishedCheckHost({ runs: () => ++observations === 1 ? [] : [pullRequestRun()] });
  await expect(observe(host)).resolves.toMatchObject({ state: "green", checks: [{ name: "CI", witness }] });
});

const unreported = "ARC found no required status check in the base branch's protection or rulesets, and this head's "
  + "checks have not reported. The host decides the merge.";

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

it("carries the base revision the run's pull-request entry names, and none where the entry names none", async () => {
  const base = "b".repeat(40);
  const entry = { number: publishedTarget.pullRequest, head: { sha: publishedTarget.headSha }, base: { sha: base, repo: { id: 49 } } };
  const row = { name: "Lint", state: "SUCCESS", bucket: "pass", link: "https://github.com/owner/repo/actions/runs/151/job/123" };
  for (const rows of [[row], []]) {
    const named = publishedCheckHost({ rows: () => rows, runs: () => [pullRequestRun({ pull_requests: [entry] })] });
    await expect(observe(named)).resolves.toMatchObject({ state: "green", checks: [{ witness: { ...witness, baseSha: base } }] });
    const unnamed = await observe(publishedCheckHost({ rows: () => rows, runs: () => [pullRequestRun()] }));
    expect(unnamed.state === "green" && unnamed.checks[0]?.witness).not.toHaveProperty("baseSha");
  }
});

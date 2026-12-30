/** ask to merge an Errand through the built CLI with a scripted GitHub, and run each command the answer prints */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import {
  approval, errand, merge, resolveArgv, reviewedPath, scenarioTimeout, standardReview, type Fixture,
} from "../helpers/errand-review-closure-e2e.js";
import { pullRequest, repository, slug } from "../helpers/hosted-admission-e2e.js";
import type { MergeHold } from "../helpers/github-branch-rules.js";
import { suppliedInput, type Continuation } from "../helpers/review-continuation-walk.js";
import { landOnBase, moveReviewBase, readResult } from "../helpers/review-closure-e2e.js";
import { expectReading, withResultJson } from "../helpers/review-result-reading.js";

const sent = ["arc", ...resolveArgv];

function askInput(headSha: string) {
  return { schemaVersion: 1, errandAct: "merge", lane: "standard", frontlineActive: false, standardReview, completedPasses: 0,
    attempts: [], target: { repository, pullRequest, headSha }, localCodeReaderUnavailable: true };
}

const ask = async (f: Fixture, headSha: string) => readResult(await f.cli([...resolveArgv, "--json"], askInput(headSha)), 0);

/** run a printed command as it is printed, with the values it asks its caller for */
async function follow(f: Fixture, printed: Continuation, values: Record<string, unknown> = {}, exit = 0) {
  expect(printed.argv[0]).toBe("arc");
  return readResult(await f.cli(withResultJson(printed.argv.slice(1)), suppliedInput(printed, values)), exit);
}

/** an Errand that owes no review, whose merge the host allows until a test holds it */
const readyErrand = (extra = "") => errand(false, undefined, undefined, false, 8, {
  reviewOff: true, extra: `review.checks_await_initial_poll_interval_seconds: 1\n${extra}`,
});

/** land another version of the reviewed file on the base, which conflicts with the pull request's own */
async function conflictOnBase(f: Fixture) {
  await f.git("switch", "--detach", f.base);
  await writeFile(join(f.cwd, reviewedPath), "export const value = false;\n");
  await f.git("add", reviewedPath);
  await f.git("commit", "-m", "Add the base's version of the reviewed file");
  await f.git("push", "origin", "HEAD:main");
  await f.git("switch", f.branch);
}

it("waits for the pull request's own run and stops for its failure where the branch requires no check", async () => {
  const f = await readyErrand();
  const run = (facts: object) => f.host.reportRuns([facts as Record<string, unknown>]);
  await run({ status: "in_progress", conclusion: null });
  const waiting = await ask(f, f.head);
  expect(waiting, JSON.stringify(waiting)).toMatchObject({ state: "merge-not-ready", nextAction: "await", reason: "checks-pending",
    verdict: "allowed", findings: [{ kind: "check-unfinished", check: { name: "CI" } }], baseTipSha: f.base, closure: { blockers: [] },
    continuation: { argv: ["arc", "review", "checks", "await", "--repository", repository, "--pull-request", String(pullRequest),
      "--head-sha", f.head, "--for-merge"] },
    retry: { argv: sent, stdin: askInput(f.head) } });
  const reading = expectReading(await f.cli(resolveArgv, askInput(f.head)), waiting, 0, "a merge that waits");
  expect(reading).toEqual(expect.arrayContaining(["Host verdict: allowed", expect.stringMatching(/^Then run: .*arc review resolve -$/u)]));

  await run({ conclusion: "failure" });
  expect(await follow(f, waiting.continuation)).toMatchObject({ state: "failed", nextAction: "stop" });
  const failed = await follow(f, waiting.retry);
  expect(failed).toMatchObject({ state: "merge-not-ready", nextAction: "stop", reason: "checks-failed",
    findings: [{ kind: "check-failed", check: { name: "CI" } }], continuation: { argv: sent, stdin: askInput(f.head) } });

  await run({ conclusion: "success", run_attempt: 2 });
  expect(await follow(f, waiting.continuation)).toMatchObject({ state: "settled", verdict: "allowed" });
  const ready = await follow(f, failed.continuation);
  expect(ready).toMatchObject({ state: "act-ready", nextAction: "request-approval", verdict: "allowed", baseTipSha: f.base });
  const { mergeMethod } = await approval(f);
  expect(await follow(f, ready.continuation, { mergeMethod })).toMatchObject({ state: "merged" });
}, scenarioTimeout);

it("says that no check has reported where it lets the merge through", async () => {
  const f = await readyErrand();
  await f.host.reportRuns([]);
  const ready = await ask(f, f.head);
  expect(ready).toMatchObject({ state: "act-ready", verdict: "allowed", note: expect.stringContaining("found no required status check") });
  expect(expectReading(await f.cli(resolveArgv, askInput(f.head)), ready, 0, "a merge with a note"))
    .toEqual(expect.arrayContaining(["Host verdict: allowed", `Note: ${ready.note}`]));
}, scenarioTimeout);

const thread = "https://github.com/owner/repo/pull/42#discussion_r1";
const HOLDS: { name: string; hold: MergeHold; answer: object }[] = [
  { name: "an unresolved thread the branch wants resolved", hold: { pull: { mergeable_state: "blocked" }, threads: { urls: [thread] } },
    answer: { nextAction: "stop", reason: "host-rules-unmet", findings: [{ kind: "threads-open", count: 1 }] } },
  { name: "a refusal Git did not foresee", hold: { pull: { mergeable: false, mergeable_state: "dirty" } },
    answer: { nextAction: "stop", reason: "host-refused", detail: expect.stringContaining("cannot merge cleanly") } },
  { name: "a verdict GitHub is still computing", hold: { pull: { mergeable_state: "unknown" } },
    answer: { nextAction: "retry", reason: "host-pending", detail: expect.stringContaining("still computing") } },
  { name: "a draft with no lock", hold: { pull: { mergeable_state: "blocked", draft: true } },
    answer: { nextAction: "stop", reason: "pull-request-draft" } },
];

it("asks again by the command each hold prints, and lets the merge through once the hold is gone", async () => {
  const f = await readyErrand();
  for (const { name, hold, answer } of HOLDS) {
    await f.host.hold(hold);
    const held = await ask(f, f.head);
    expect(held, `${name}: ${JSON.stringify(held)}`).toMatchObject({ state: "merge-not-ready", ...answer,
      continuation: { argv: sent, stdin: askInput(f.head) } });
    await f.host.hold({});
    expect(await follow(f, held.continuation), name).toMatchObject({ state: "act-ready", verdict: "allowed" });
  }
  await f.host.hold({ threads: { urls: [thread], mustBeResolved: false } });
  expect(await ask(f, f.head)).toMatchObject({ state: "act-ready" });
}, scenarioTimeout);

it("offers the release alone where a required review is missing under the draft lock", async () => {
  const f = await readyErrand("merge.lock: draft\n");
  await f.host.hold({ pull: { mergeable_state: "blocked", draft: true }, reviewRequired: true });
  const missing = await ask(f, f.head);
  expect(missing, JSON.stringify(missing)).toMatchObject({ state: "merge-not-ready", nextAction: "stop", reason: "host-rules-unmet", verdict: "held",
    findings: [{ kind: "review-required" }], continuation: { argv: sent, stdin: askInput(f.head),
      text: expect.stringMatching(/may bypass the branch's rules can merge.*closes the Errand fully/u) },
    release: { argv: ["arc", "merge", "lock", "release", "-"], choiceCondition: expect.stringContaining("approver directs") } });
  const reading = expectReading(await f.cli(resolveArgv, askInput(f.head)), missing, 0, "a merge without its review");
  expect(reading).toEqual(expect.arrayContaining([`Choice: ${missing.release.choiceCondition}`,
    expect.stringMatching(/^Release: .*arc merge lock release -$/u)]));

  expect(await follow(f, missing.release)).toMatchObject({ state: "released", nextAction: "proceed", payload: { headSha: f.head } });
  expect(await follow(f, missing.continuation)).toMatchObject({ state: "merge-not-ready", reason: "host-rules-unmet" });
  await f.host.hold({});
  expect(await follow(f, missing.continuation)).toMatchObject({ state: "act-ready" });
}, scenarioTimeout);

interface BaseCase {
  name: string;
  arrange(f: Fixture): Promise<unknown>;
  answer: object;
  started: object;
}

it.each<BaseCase>([
  { name: "a conflict, by hand", answer: { nextAction: "stop", reason: "substantive-conflict", detail: expect.stringContaining(reviewedPath) },
    started: { state: "conflict", conflictedPaths: [reviewedPath] },
    arrange: conflictOnBase },
  { name: "overlapping changes", answer: { nextAction: "reconcile-base", reason: "base-reconcile-required", detail: expect.stringContaining("overlapping") },
    started: { state: "merged", overlappingReconcile: { status: "observed", value: 1, plan: { rule: "overlapping", movement: "overlapping" } } },
    arrange: f => landOnBase(f, [reviewedPath]) },
  { name: "a head the host calls behind", answer: { nextAction: "reconcile-base", reason: "base-reconcile-required", verdict: "behind" },
    started: { state: "merged", overlappingReconcile: { status: "observed", value: 0,
      plan: { rule: "base-currentness-required", movement: "disjoint" } } },
    arrange: async (f) => { await moveReviewBase(f, f.base); await f.host.hold({ pull: { mergeable_state: "behind" } }); } },
])("starts the base merge it prints for $name", async ({ arrange, answer, started }) => {
  const f = await readyErrand();
  await arrange(f);
  const base = await f.git("ls-remote", "origin", "refs/heads/main").then(line => line.split(/\s/u)[0]);
  const owed = await ask(f, f.head);
  expect(owed, JSON.stringify(owed)).toMatchObject({ state: "merge-not-ready", baseTipSha: base, ...answer,
    continuation: { argv: ["arc", "errand", "merge", slug, "-", "--json"], supply: [{ path: ["request", "mergeMethod"] }] } });
  const approved = await approval(f);
  const { mergeMethod } = approved;
  if (!("verdict" in answer)) {
    // the merge command stops at the same step, and names the same command for it
    const stopped = readResult(await merge(f, approved), 0);
    expect(await f.host.merges()).toEqual([]);
    expect(stopped.continuation.remedy).toMatchObject({ argv: owed.continuation.argv,
      stdin: suppliedInput(owed.continuation, { "request.mergeMethod": mergeMethod }) });
  }
  const merging = await follow(f, owed.continuation, { "request.mergeMethod": mergeMethod });
  expect(merging, JSON.stringify(merging)).toMatchObject({ mode: "base-merge", expectedBase: base, expectedHead: f.head, ...started });
  if (merging.state !== "merged") {
    expect(await f.git("rev-parse", "MERGE_HEAD")).toBe(base);
    return;
  }
  await f.git("push", "origin", "HEAD");
  await f.host.hold({});
  expect(await ask(f, merging.actualHead)).toMatchObject({ state: "act-ready", verdict: "allowed", baseTipSha: base });
}, scenarioTimeout);

/** ask to merge an Errand through the built CLI with a scripted GitHub, and run each command the answer prints */
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { recordReferences } from "../../src/lib/store/identity.js";
import { getOrCreateMachineId } from "../../src/lib/store/machine-id.js";
import { errandLog, foreignEntry, MERGE_ENTRIES, withLogged } from "../fixtures/merge-word-log.js";
import {
  approval, errand, merge, resolveArgv, reviewedPath, reviewRequest, scenarioTimeout, standardReview, type Fixture,
} from "../helpers/errand-review-closure-e2e.js";
import { createCrisscross, identity, pullRequest, repository, slug } from "../helpers/hosted-admission-e2e.js";
import type { MergeHold } from "../helpers/github-branch-rules.js";
import { suppliedInput, type Continuation } from "../helpers/review-continuation-walk.js";
import { additionalRead, attestRead, landOnBase, moveReviewBase, prepareRead, readResult } from "../helpers/review-closure-e2e.js";
import { expectReading, withResultJson } from "../helpers/review-result-reading.js";
import { readStoreRecord, seedStore } from "../helpers/store/seed-store.js";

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

const baseTip = (f: Fixture) => f.git("ls-remote", "origin", "refs/heads/main").then(line => line.split(/\s/u)[0]);

/** run a printed base merge while the configured identity cannot be read, and return the command its refusal prints */
async function refusedForIdentity(f: Fixture, printed: Continuation, values: Record<string, unknown>): Promise<Continuation> {
  await f.git("config", "arc.identity", "Not An Identity");
  const refused = await follow(f, printed, values, 1);
  await f.git("config", "arc.identity", identity);
  expect(refused, JSON.stringify(refused)).toMatchObject({ mode: "base-merge", state: "blocked", detail: expect.stringContaining("identity is invalid"),
    continuation: { remedy: { argv: printed.argv, stdin: suppliedInput(printed, values) } } });
  return refused.continuation.remedy;
}

const neverAskedAgain = { producer: "arc errand merge", status: "observed", value: 0, changed: [] };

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
    started: { state: "merged", approvalAskedAgain: neverAskedAgain,
      overlappingReconcile: { status: "observed", value: 1, plan: { rule: "overlapping", movement: "overlapping" } } },
    arrange: f => landOnBase(f, [reviewedPath]) },
  { name: "a head the host calls behind", answer: { nextAction: "reconcile-base", reason: "base-reconcile-required", verdict: "behind" },
    started: { state: "merged", approvalAskedAgain: neverAskedAgain, overlappingReconcile: { status: "observed", value: 0,
      plan: { rule: "base-currentness-required", movement: "disjoint" } } },
    arrange: async (f) => { await moveReviewBase(f, f.base); await f.host.hold({ pull: { mergeable_state: "behind" } }); } },
])("starts the base merge it prints for $name", async ({ arrange, answer, started }) => {
  const f = await readyErrand();
  await arrange(f);
  const base = await baseTip(f);
  const owed = await ask(f, f.head);
  expect(owed, JSON.stringify(owed)).toMatchObject({ state: "merge-not-ready", baseTipSha: base, ...answer,
    continuation: { argv: ["arc", "errand", "merge", slug, "-", "--json"], supply: [{ path: ["request", "mergeMethod"] }] } });
  const approved = await approval(f);
  const values = { "request.mergeMethod": approved.mergeMethod };
  if (!("verdict" in answer)) {
    // the merge command stops at the same step, and names the same command for it once an approval was given
    const stopped = readResult(await merge(f, approved), 0);
    expect(await f.host.merges()).toEqual([]);
    const { argv, stdin } = stopped.continuation.remedy;
    expect(argv).toEqual(owed.continuation.argv);
    expect(suppliedInput(owed.continuation, values)).toEqual({ ...stdin, beforeApproval: true,
      ...(owed.nextAction === "reconcile-base" && { mergeAct: askInput(f.head) }) });
  }
  let merging = await follow(f, owed.continuation, values);
  expect(merging, JSON.stringify(merging)).toMatchObject({ mode: "base-merge", expectedBase: base, expectedHead: f.head, ...started });
  if (merging.state === "conflict") {
    expect(await f.git("rev-parse", "MERGE_HEAD")).toBe(base);
    await f.git("checkout", "--theirs", reviewedPath);
    await f.git("add", reviewedPath);
    await f.git("commit", "-m", "Resolve the base conflict");
    merging = await follow(f, await refusedForIdentity(f, merging.continuation.remedy, { localCodeReaderUnavailable: true }));
    expect(merging, JSON.stringify(merging)).toMatchObject({ state: "merged", expectedHead: f.head, approvalAskedAgain: neverAskedAgain });
  }
  await f.git("push", "origin", "HEAD");
  await f.host.hold({});
  expect(await ask(f, merging.actualHead)).toMatchObject({ state: "act-ready", verdict: "allowed", baseTipSha: base });
}, scenarioTimeout);

it("merges an overlapping base first, waits for the check on its new head, is asked once and lands", async () => {
  const f = await readyErrand();
  const run = (facts: Record<string, unknown>) => f.host.reportRuns([facts]);
  await run({ status: "in_progress", conclusion: null });
  await landOnBase(f, [reviewedPath]);
  const owed = await ask(f, f.head);
  expect(owed, JSON.stringify(owed)).toMatchObject({ state: "merge-not-ready", nextAction: "reconcile-base" });
  const { mergeMethod } = await approval(f);
  const merged = await follow(f, owed.continuation, { "request.mergeMethod": mergeMethod });
  expect(merged, JSON.stringify(merged)).toMatchObject({ state: "merged", expectedHead: f.head, approvalAskedAgain: neverAskedAgain });
  await f.git("push", "origin", "HEAD");

  const waiting = await ask(f, merged.actualHead);
  expect(waiting, JSON.stringify(waiting)).toMatchObject({ state: "merge-not-ready", nextAction: "await", reason: "checks-pending" });
  await run({ conclusion: "success" });
  expect(await follow(f, waiting.continuation)).toMatchObject({ state: "settled", verdict: "allowed" });
  const ready = await follow(f, waiting.retry);
  expect(ready, JSON.stringify(ready)).toMatchObject({ state: "act-ready", nextAction: "request-approval", headSha: merged.actualHead });
  expect(await f.host.merges()).toEqual([]);

  const landed = await follow(f, ready.continuation, { mergeMethod });
  expect(landed, JSON.stringify(landed)).toMatchObject({ state: "merged", approvedTarget: { headSha: merged.actualHead },
    approvalAskedAgain: neverAskedAgain });
  expect(await f.host.merges()).toHaveLength(1);
}, scenarioTimeout);

it("names an open review before a clean base merge, then starts that merge once the review concludes", async () => {
  const f = await errand();
  const pending = await prepareRead(f.review, { ...reviewRequest,
    policyJudgment: additionalRead(f.head, f.prior.attemptId).policyJudgment }, "complete");
  await landOnBase(f, [reviewedPath]);
  const base = await baseTip(f);
  const open = await ask(f, f.head);
  expect(open, JSON.stringify(open)).toMatchObject({ state: "closure-open", nextAction: "finish-review", baseTipSha: base,
    closure: { blockers: [{ kind: "code-read-pending", headSha: f.head }, { kind: "additional-pass-owed" }] },
    continuation: { argv: sent, stdin: askInput(f.head), text: expect.stringContaining("Finish the pending local look") } });

  await attestRead(f.review, pending, "errand-before-base-merge");
  const owed = await follow(f, open.continuation);
  expect(owed, JSON.stringify(owed)).toMatchObject({ state: "merge-not-ready", nextAction: "reconcile-base", reason: "base-reconcile-required",
    baseTipSha: base, closure: { blockers: [] } });
  const { mergeMethod } = await approval(f);
  const again = await refusedForIdentity(f, owed.continuation, { "request.mergeMethod": mergeMethod });
  expect(await f.git("rev-parse", "HEAD")).toBe(f.head);
  const merged = await follow(f, again);
  expect(merged, JSON.stringify(merged)).toMatchObject({ state: "merged", expectedBase: base, expectedHead: f.head,
    approvalAskedAgain: neverAskedAgain });
  await f.git("push", "origin", "HEAD");
  expect(await ask(f, merged.actualHead)).toMatchObject({ state: "act-ready", verdict: "allowed", baseTipSha: base });
}, scenarioTimeout);

it("prints the base merge for a reviewed head with two merge bases, once no other review is open", async () => {
  const f = await errand();
  const tip = await createCrisscross(f.git, f.base, f.head);
  await f.git("push", "origin", "HEAD");
  const head = await f.git("rev-parse", "HEAD");
  const pending = await prepareRead(f.review, { ...reviewRequest,
    policyJudgment: additionalRead(head, f.prior.attemptId).policyJudgment }, "complete");
  await f.git("push", "origin", `${tip}:refs/heads/main`);
  const comparison = { kind: "could-not-run", reason: "ambiguous-merge-base" };
  const open = await ask(f, head);
  expect(open, JSON.stringify(open)).toMatchObject({ state: "closure-open", baseTipSha: tip, closure: { comparison,
    blockers: [{ kind: "code-read-pending", headSha: head }, { kind: "additional-pass-owed" }] } });

  await attestRead(f.review, pending, "errand-with-two-merge-bases");
  const owed = await follow(f, open.continuation);
  expect(owed, JSON.stringify(owed)).toMatchObject({ state: "merge-not-ready", nextAction: "reconcile-base", baseTipSha: tip,
    closure: { comparison, blockers: [{ kind: "code-comparison-unavailable" }] } });
  const { mergeMethod } = await approval(f, head);
  const merged = await follow(f, owed.continuation, { "request.mergeMethod": mergeMethod });
  expect(merged, JSON.stringify(merged)).toMatchObject({ state: "merged", expectedBase: tip, expectedHead: head, approvalAskedAgain: neverAskedAgain,
    overlappingReconcile: { plan: { rule: "ambiguous-merge-base", movement: "unknown" } } });
  await f.git("push", "origin", "HEAD");
  expect(await ask(f, merged.actualHead)).toMatchObject({ state: "act-ready", closure: { comparison: { kind: "carries" }, blockers: [] } });
}, scenarioTimeout);

/** keep logs for the Errand under this clone's own ID, each in place of the one before */
async function errandLogs(f: Fixture) {
  const clone = await getOrCreateMachineId({ commonGitDir: join(f.primary, ".git"), identity, fs: { readFile: path => readFile(path, "utf8") } });
  const reference = recordReferences["work-item/autonomy-log"](f.owner), ending = { ...MERGE_ENTRIES.ending, clone };
  const standing = errandLog(["1a2b3c4d", ending], ["4d5e6f70", { ...MERGE_ENTRIES.word, clone, head: f.head, branch: f.branch, endings: ["1a2b3c4d"] }]);
  let stored = false;
  const keep = async (content: string) => {
    const expected = stored ? (await readStoreRecord(f.cwd, identity, reference)).version : null;
    await seedStore(f.cwd, identity, [{ reference, content, expected }]);
    stored = true;
  };
  return { ending, standing, keep };
}

it("hands over the merge that an approval given ahead covers, until the person is asked something else", async () => {
  const f = await readyErrand(), log = await errandLogs(f);
  const draft: MergeHold = { pull: { mergeable_state: "blocked", draft: true } };
  const asked = await ask(f, f.head);
  expect(asked, JSON.stringify(asked)).toMatchObject({ state: "act-ready", nextAction: "request-approval",
    continuation: { supply: [{ path: ["mergeMethod"] }] } });
  await f.host.hold(draft);
  const held = await ask(f, f.head);
  await f.host.hold({});

  await log.keep(log.standing);
  const given = await ask(f, f.head), request = { ...asked.continuation.stdin, kind: "given-ahead" };
  expect(given, JSON.stringify(given)).toEqual({ ...asked, nextAction: "merge-given", continuation: {
    invariant: expect.stringContaining("an approval given ahead"), text: expect.stringContaining("checks everything again"),
    argv: asked.continuation.argv, stdin: request } });
  expectReading(await f.cli(resolveArgv, askInput(f.head)), given, 0, "a merge given ahead");
  const merging = await follow(f, given.continuation);
  expect(merging, JSON.stringify(merging)).toMatchObject({ mode: "errand-merge", approvedTarget: request.approvedTarget });
  // the request was taken and its approval found, so nothing the merge still names is about the approval
  expect(merging.conditions.map(({ condition }: { condition: string }) => condition)).not.toContain("word");
  await f.host.hold(draft);
  expect(await ask(f, f.head)).toEqual(held);
  await f.host.hold({});

  // an entry a newer build wrote could stop the approval, so the merge command is the one to halt on it
  await log.keep(`${log.standing}\n${foreignEntry("5e6f7081", '{"type":"stop","kind":"design"}')}`);
  const unsure = await ask(f, f.head);
  expect(unsure).toEqual(given);
  expect(await follow(f, unsure.continuation)).toMatchObject({ state: "conditions-unread", nextAction: "retry",
    conditions: [{ condition: "word", reason: "unknown-entry", repair: expect.any(String) }], continuation: { remedy: { stdin: request } } });

  await log.keep(withLogged(log.standing, "5e6f7081", log.ending));
  expect(await ask(f, f.head)).toEqual(asked);
  expect(await f.host.merges()).toEqual([]);
}, scenarioTimeout);

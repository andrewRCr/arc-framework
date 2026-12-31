/** exercise review closure through the singleton's publication and landing commands */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";

import { SlugSchema } from "../../src/lib/kernel/index.js";
import { readStoredSubmissionBoundaryVersioned } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { readCandidateRecord } from "../../src/lib/store/kinds/review/candidate/access.js";
import { composeReviewDispositionRecord } from "../../src/lib/store/kinds/review/evidence/composed-record.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { listReviewLaunches } from "../../src/lib/store/kinds/review/launch/access.js";
import { createReviewDecisionPort } from "../../src/lib/store/kinds/review/decision/access.js";
import { readLatestReviewStartingPoint } from "../../src/lib/store/kinds/review/launch/starting-point.js";
import { deriveLocalReviewTarget } from "../../src/scripts/review-gate/hosts/local/repository-target.js";
import { publishNativeReviewApproval } from "../../src/scripts/review-gate/runtime/native-review-approval.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { HEAD_CHECKS_UNREPORTED_NOTE as unreported } from "../../src/scripts/review-gate/checks-await.js";
import { adversarialPassFixture } from "../fixtures/review-adversarial-pass.js";
import { reviewEvidenceFixture } from "../fixtures/review-evidence.js";
import { approveDispositionState, createDispositionSet, proposeDispositionSet } from "../../src/scripts/review-gate/core/dispositions.js";
import { localOutcome } from "../fixtures/review-outcome.js";
import { withReviewReport } from "../fixtures/review-report-input.js";
import { verificationTaskList } from "../fixtures/verification-task.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { makeGitExec } from "../helpers/integration.js";
import { launchSizing, localPrepareRequest } from "../helpers/review-protocol.js";
import { additionalRead, approveScenarioFinding, approveScenarioFindings, approveScenarioFix, attestRead, installReviewScenarioHost, landOnBase,
  moveReviewBase, prepareRead, readResult, revertAdoptedReview, saveDuringHostMerge, stopReason, stopWithFix, watchCandidate, type OrderedInput } from "../helpers/review-closure-e2e.js";
import { seedCriteriaWalk, seedLocalReviewLaunch } from "../helpers/store/review-launch.js";
import { seedProjectIdentity } from "../helpers/store/seed-store.js";
import { seedWorkUnit } from "../helpers/store/seed-work-unit.js";
import { cleanupTempDir, createTempRepo, git, runArc, runArcWithStdin } from "./helpers.js";
import { withResultJson } from "../helpers/review-result-reading.js";
import { timeLimit } from "../helpers/time-limit.js";

const slug = "reviewed-unit";
const branch = `feat/${slug}`;
const repository = "owner/repo";
const pull = 42;
// hosted Windows runs these about six times slower than Linux, whose slowest case takes 25 s
const testTimeout = timeLimit("derived498789ms");
const adoptionTimeout = timeLimit("derived498789ms");
const reviewedPath = "src/reviewed.ts";

async function singleton(options: { adopt?: boolean; seed?: boolean; incremental?: boolean; watch?: boolean; binary?: boolean; ceiling?: number;
  config?: string; } = {}) {
  const cwd = await createTempRepo("arc-singleton-closure-");
  onTestFinished(() => cleanupTempDir(cwd));
  const runGit = (...args: string[]) => git(cwd, args);
  const origin = join(cwd, ".git", "fixture-origin.git");
  const url = `https://github.com/${repository}.git`;
  await mkdir(join(cwd, ".arc", "system"), { recursive: true });
  await writeFile(join(cwd, ".arc", "system", "arc-config.yml"),
    `branch.base: main\narchive.cadence: manual\nstorage.track_design_docs: none\nreview.standard_sources: [delegated-agent]\nreview.standard_max_passes: ${options.ceiling ?? 8}\n${options.config ?? ""}`);
  await writeFile(join(cwd, ".arc", "system", "arc-checks.yml"), JSON.stringify({
    checks: { verification: { command: [process.execPath, "-e", "process.exit(0)"], inputs: ["src/**"], gate: "merge" } },
  }));
  await mkdir(join(cwd, ".arc", "user"));
  await writeFile(join(cwd, ".arc", "user", ".npmignore"), "*\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/user/*\n!.arc/user/.npmignore\n.arc/system/.internal/\n");
  await runGit("add", "-A");
  await runGit("commit", "-m", "Configure review and checks");
  await runGit("init", "--bare", "--initial-branch=main", origin);
  await runGit("remote", "add", "origin", url);
  await runGit("config", `url.${origin}.insteadOf`, url);
  await runGit("push", "origin", "main");
  const base = await runGit("rev-parse", "refs/remotes/origin/main");
  await runGit("switch", "-c", branch);
  await seedProjectIdentity(cwd, SlugSchema.parse("test-user"));
  const { meta: { reference: { owner } } } = await seedWorkUnit(cwd, slug, {
    identity: "test-user", branch, bind: cwd,
    content: `${makeMetaFixture(slug, { owner: "test-user", branch, workClass: "Light", priority: "P2",
      design: [`spec-${slug}.md`], taskList: `tasks-${slug}.md`, lastCompleted: "verification",
      nextAction: "verification complete" })}\n## Completion Notes\n\nAdded reviewed and retained content.\n`,
    taskList: verificationTaskList("x").replace("## **Phase", "## Success Criteria\n\n- [x] Keep the separate contribution.\n\n## **Phase"), records: [{ kind: "work-item/spec", content: "# Reviewed unit\n" }],
  });
  await mkdir(join(cwd, "src"));
  await writeFile(join(cwd, reviewedPath), options.binary ? "branch\0" : "export const reviewed = true;\n");
  await runGit("add", reviewedPath);
  await runGit("commit", "-m", "Add the reviewed content");
  const adopted = await runGit("rev-parse", "HEAD");
  await writeFile(join(cwd, "src", "retained.ts"), "export const retained = true;\n");
  await runGit("add", "src/retained.ts");
  await runGit("commit", "-m", "Keep a separate contribution on the branch");
  const host = await installReviewScenarioHost({ directory: join(cwd, ".git", "scenario-host"),
    origin, branch, repository, pull });
  const routing = { ...localPrepareRequest().routingFacts, reviewRisk: options.incremental ? "routine" : "sensitive" };
  const changeSet = join(cwd, ".git", "change-set.json");
  const lanes = join(cwd, ".git", "lanes.json");
  await writeFile(changeSet, JSON.stringify({ changeSetState: "known", ...routing }));
  await writeFile(lanes, JSON.stringify({ standard: { scopeMode: "whole-target" } }));
  const guard = options.watch ? await watchCandidate(join(cwd, ".git")) : undefined;
  const cli = async (args: string[], env?: NodeJS.ProcessEnv) => {
    const result = await runArc(withResultJson(args), cwd, { env: { ...host.env, ...env, ...guard?.env } });
    return guard ? guard.check(args, result) : result;
  };
  const withInput = async (args: string[], request: unknown) => {
    const result = await runArcWithStdin(args, cwd, `${JSON.stringify(request)}\n`, { env: { ...host.env, ...guard?.env } });
    return guard ? guard.check(args, result) : result;
  };
  const review = (args: string[], request: unknown) => withInput(["review", ...withResultJson(args), "-"], request);
  const exec = makeGitExec(cwd);
  const { family, store, projectId } = createReviewCompositionContext({ cwd, exec, workItem: owner });
  if (family.mode !== "stored") throw new Error("Expected stored review records");
  const repositoryId = await projectId();
  const target = await deriveLocalReviewTarget({ cwd, exec, baseRef: "main", repositoryId });
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected an exact design unit");
  const prior = ReviewOutcomeSchema.parse(localOutcome({ target,
    lineage: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: owner.uid, headSha: target.headSha },
    vehicle: { kind: "work-unit", identity: slug }, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest,
    reasons: [options.incremental ? "routine-code" : "sensitive-change-set"],
    retrigger: options.incremental ? "incremental" : "full-final",
  }));
  if (options.seed !== false) {
    await seedCriteriaWalk(cwd, owner, [{ read: "criteria", reason: "no-reader" }]);
    await family.ports.outcomes.create(prior);
    await seedLocalReviewLaunch(store, owner, prior);
  }
  if (options.adopt !== false) {
    await runGit("push", "origin", `${adopted}:main`);
  }
  return { cwd, branch, git: runGit, cli, review, host, base, adopted, prior, changeSet, lanes, routing, head: target.headSha, store, owner, exec, repositoryId,
    open: async () => { await runGit("push", "-u", "origin", branch); await host.open(); },
    point: () => readLatestReviewStartingPoint({ cwd, exec, store, owner, repositoryId, outcomes: family.ports.outcomes }),
    outcome: (id: string) => family.ports.outcomes.read(id),
    launches: () => listReviewLaunches(store, owner), decisions: () => createReviewDecisionPort(store, owner).list(),
    dispositions: () => family.ports.dispositions.list(),
  };
}

type Fixture = Awaited<ReturnType<typeof singleton>>;
const localPrepareArgv = ["arc", "review", "local", "prepare", "-"];
const publish = (f: Fixture) => f.cli(["publish", slug, "--action", "open the PR", "--json"]);
const readiness = (f: Fixture) => f.cli(["review", "pre-publication", slug, "--self-review", "settled",
  "--change-set", f.changeSet, "--lanes", f.lanes, "--json"]);
const replayReadiness = (f: Fixture) => f.cli(["review", "pre-publication", slug, "--json"]);
const checkpoint = (f: Fixture) => f.cli(["integrate", "checkpoint", slug, "--json"]);
const merge = (f: Fixture, handle: string, refuse = false) => f.cli(["integrate", "merge", slug, "--checkpoint", handle, "--json"],
  refuse ? { ARC_TEST_HOST_REFUSAL: "1" } : undefined);
const boundary = (f: Fixture) => readStoredSubmissionBoundaryVersioned(f.cwd, slug, f);
const candidate = (f: Fixture) => readCandidateRecord(f.cwd, slug, f);
const request = (f: Fixture) => ({ ...localPrepareRequest(), routingFacts: f.routing });

async function reviewRecords(f: Fixture) {
  return { point: await f.point(), launches: await f.launches(), decisions: await f.decisions() };
}

async function readyForPublish(f: Fixture) {
  const ready = readResult(await readiness(f), 0);
  expect(ready, JSON.stringify(ready)).toMatchObject({ schemaVersion: 3, locus: expect.stringMatching(/^publication-(ready|claimed)$/u) });
}

async function checkpointHandle(f: Fixture) {
  const ready = readResult(await checkpoint(f), 0);
  expect(ready, JSON.stringify(ready)).toMatchObject({ state: "ready", nextAction: "request-approval" });
  return ready.payload.checkpointHandle as string;
}

async function startPublication(f: Fixture, resumed: boolean) {
  await readyForPublish(f);
  if (!resumed) return undefined;
  expect(readResult(await publish(f), 0)).toMatchObject({ status: "published", mergeGate: { state: "passed" } });
  await f.open();
  expect(readResult(await publish(f), 0)).toMatchObject({ status: "unchanged" });
  const handle = await checkpointHandle(f);
  const control = readResult(await merge(f, handle, true), 0);
  expect(control, JSON.stringify(control)).toMatchObject({ reason: "host-refused" });
  expect(await f.host.merges()).toEqual([]);
  return handle;
}

async function followUpLaunch(f: Fixture) {
  const sizing = readResult(await f.review(["changeset", "resolve"], {
    schemaVersion: 1, forLaunch: true, target: { kind: "change-set", baseRef: "main",
      diffBaseSha: await f.git("merge-base", "HEAD", "origin/main"), headSha: await f.git("rev-parse", "HEAD") },
  }), 0);
  return { schemaVersion: 1, ...launchSizing(sizing), purpose: "follow-up", criteriaReaderUnavailable: true,
    marks: [{ locus: "Success Criteria > 1", state: "[x]", evidence: retainedPath, deviation: null }] };
}

/** mark every criterion again at the current head, once the reads of what changed there are done */
async function markAgain(f: Fixture) {
  expect(readResult(await f.review(["launch"], { ...await followUpLaunch(f), purpose: "marks-only",
    criteriaReaderUnavailable: undefined }), 0)).toMatchObject({ payload: { criteriaMarks: "re-marked" } });
}

async function finishPublication(f: Fixture, resumed: boolean) {
  const postRead = readResult(await publish(f), 1);
  expect(postRead, JSON.stringify(postRead)).toMatchObject({ status: "rejected",
    reason: expect.stringMatching(/Standard review progress changed after .* was recorded/u),
    remedy: { argv: ["arc", "review", "pre-publication", slug] },
  });
  expect(postRead.closure?.blockers ?? []).toEqual([]);
  // once claimed, a bare re-entry keeps the terms the finished review ran under; before that, it needs the change set
  const bare = readResult(await f.cli(["review", "pre-publication", slug, "--json"]), resumed ? 0 : 1);
  expect(bare, JSON.stringify(bare)).toMatchObject(resumed ? { locus: "publication-claimed", closure: { blockers: [] } }
    : { error: { code: "invalid-input", message: expect.stringContaining("policy or rubric does not match") },
      remedy: { text: expect.stringContaining("change-set") } });
  const renewed = readResult(await readiness(f), 0);
  expect(renewed, JSON.stringify(renewed)).toMatchObject({ locus: resumed ? "publication-claimed" : "publication-ready" });
  expect(readResult(await publish(f), 0)).toMatchObject({ status: resumed ? "unchanged" : "published" });
}

/** the replayed ask names the local read its closure owes, and itself as the return */
async function expectAskBlocked(f: Fixture, closure: object) {
  const reply = await replayReadiness(f);
  const result = readResult(reply);
  expect.soft(reply.exitCode, reply.stdout + reply.stderr).toBe(1);
  expect.soft(result, JSON.stringify(result)).toMatchObject({
    error: { code: "review-closure-open" }, closure,
    remedy: { argv: localPrepareArgv }, retry: { argv: ["arc", "review", "pre-publication", slug] },
  });
}

async function expectLandingBlocked(f: Fixture, handle: string, closure: object) {
  const checkpointResult = readResult(await checkpoint(f), 0);
  expect.soft(checkpointResult, JSON.stringify(checkpointResult)).toMatchObject({ state: "blocked", nextAction: "stop",
    reason: "review-closure-open", remedy: { argv: ["arc", "integrate", "checkpoint", slug] }, payload: { closure } });
  const mergeResult = readResult(await merge(f, handle), 0);
  expect.soft(mergeResult, JSON.stringify(mergeResult)).toMatchObject({ state: "blocked", nextAction: "retry",
    reason: "review-closure-open", remedy: { argv: ["arc", "integrate", "merge", slug, "--checkpoint", handle] },
    payload: { closure } });
  expect(await f.host.merges()).toEqual([]);
}

async function expectLandingReleased(f: Fixture, handle: string) {
  await checkpointHandle(f);
  const eligible = readResult(await merge(f, handle, true), 0);
  expect(eligible, JSON.stringify(eligible)).toMatchObject({ reason: "host-refused" });
  expect(await f.host.merges()).toEqual([]);
}

async function expectLandingSuccess(f: Fixture, handle: string) {
  await checkpointHandle(f);
  expect(readResult(await merge(f, handle), 0)).toMatchObject({ state: "merged" });
  expect(await f.host.merges()).toHaveLength(1);
}

async function expectComparison(f: Fixture, handle: string) {
  const control = readResult(await publish(f), 0);
  expect(control).toMatchObject({ status: "unchanged", closure: { comparison: { kind: "carries" }, blockers: [] } });
  await expectLandingReleased(f, handle);
}

async function assertOrderedRead(f: Fixture, trees: [string, string]) {
  const prepared = await prepareRead(f.review, request(f), "incremental");
  const input: OrderedInput = { trees, commits: [f.head, f.head], conflictedPaths: [] };
  expect(prepared.reviewerPayload.readInput).toEqual(input);
  expect(await f.git("diff", "--name-status", ...trees)).toBe(`D	${reviewedPath}`);
  expect(await f.git("diff", ...trees, "--", reviewedPath)).toContain("-export const reviewed = true;");
  const launch = (await f.launches()).at(-1)?.value;
  expect(launch).toMatchObject({ binding: { singleton: { headSha: f.head } }, codeRead: { kind: "local",
    orderedRead: { input, startingPoint: { diffBaseSha: f.base, headSha: f.head } } } });
  await attestRead(f.review, prepared, "read-base-deletion");
  expect(await f.outcome(prepared.operationId)).toMatchObject({ value: { outcome: "clean", target: { headSha: f.head } } });
  expect(await f.point()).toEqual({ kind: "read", startingPoint: { diffBaseSha: f.adopted, headSha: f.head } });
  expect(await f.decisions()).toMatchObject({ status: "complete", records: expect.arrayContaining([
    { reference: expect.any(Object), version: expect.any(String), value: expect.objectContaining({
      subject: expect.objectContaining({ headSha: f.head }),
      choice: expect.objectContaining({ kind: "local-result-confirmed", requestId: launch?.codeRead?.requestId }),
    }) },
  ]) });
}

it.each([
  ["no run reports", null], ["a failed run stops the approved merge", "failure"],
] as const)("lands a head with no required status check where %s", async (_label, conclusion) => {
  const f = await singleton({ config: "review.checks_await_initial_poll_interval_seconds: 1\n" });
  await f.host.reportRuns([]);
  await readyForPublish(f);
  expect(readResult(await publish(f), 0)).toMatchObject({ status: "published" });
  await f.open();
  const ready = readResult(await checkpoint(f), 0);
  expect(ready, JSON.stringify(ready)).toMatchObject({ state: "ready", nextAction: "request-approval", payload: {
    statusSummary: { requiredChecks: "unreported", requiredChecksDetail: unreported, checkEvidence: [] } } });
  expect(ready.payload.interlockSurface.machineEvidence.text).toContain(`- Required checks: ${unreported}`);
  let handle = ready.payload.checkpointHandle as string;
  if (conclusion !== null) {
    await f.host.reportRuns([{ conclusion }]);
    const stopped = readResult(await merge(f, handle), 0);
    expect(stopped, JSON.stringify(stopped)).toMatchObject({ state: "invalidated", reason: "checks-failed",
      remedy: { argv: ["arc", "integrate", "checkpoint", slug] } });
    expect(await f.host.merges()).toEqual([]);
    await f.host.reportRuns([{ conclusion: "success", run_attempt: 2 }]);
    const renewed = readResult(await f.cli(withResultJson(stopped.remedy.argv.slice(1))), 0);
    expect(renewed, JSON.stringify(renewed)).toMatchObject({ state: "ready", payload: { statusSummary: {
      requiredChecks: "green", checkEvidence: [{ name: "CI", witness: { event: "pull_request", runId: 151 } }] } } });
    handle = renewed.payload.checkpointHandle as string;
  }
  const merged = readResult(await merge(f, handle), 0);
  expect(merged, JSON.stringify(merged)).toMatchObject({ state: "merged" });
  expect(await f.host.merges()).toHaveLength(1);
}, testTimeout);

it("reports the landing when another session saves during the merge", async () => {
  const f = await singleton();
  await startPublication(f, true);
  const handle = await checkpointHandle(f);
  const save = await saveDuringHostMerge(f.cwd, "test-user");
  const merged = readResult(await f.cli(["integrate", "merge", slug, "--checkpoint", handle, "--json"], save.env), 0);
  expect(merged, JSON.stringify(merged)).toMatchObject({ state: "merged", nextAction: "complete" });
  expect(await f.host.merges()).toHaveLength(1);
  expect(await save.landed()).toBe(true);
}, testTimeout);

it("states the tree the pull request's own run exercised, from the base its entry names", async () => {
  const f = await singleton({ config: "review.checks_await_initial_poll_interval_seconds: 1\n" });
  await f.host.reportRuns([]);
  await readyForPublish(f);
  expect(readResult(await publish(f), 0)).toMatchObject({ status: "published" });
  await f.open();
  // the base the run ran against is one the published head already contains
  const [head, base] = [await f.git("rev-parse", "HEAD"), await f.git("merge-base", "HEAD", "origin/main")];
  await f.host.reportRuns([{ pull_requests: [{ number: pull, head: { sha: head }, base: { sha: base, repo: { id: 49 } } }] }]);
  const ready = readResult(await checkpoint(f), 0);
  expect(ready, JSON.stringify(ready)).toMatchObject({ state: "ready", payload: { statusSummary: {
    checkEvidence: [{ name: "CI", witness: { runId: 151, baseSha: base } }],
    hostRuns: [{ runId: 151, checks: ["CI"], baseSha: base, tree: { state: "head", oid: await f.git("rev-parse", "HEAD^{tree}") } }],
  } } });
}, testTimeout);

it("counts the base's landings on the change's paths at each look of a code-only round before publication", async () => {
  const f = await singleton({ seed: false, adopt: false });
  const look = async (runId: string) => {
    const prepared = await prepareRead(f.review, { ...request(f), launch: await followUpLaunch(f) }, "complete");
    await attestRead(f.review, prepared, runId, runId === "singleton-round-finding" ? retainedPath : undefined);
    return { prepared, counted: prepared.baseMergesBetweenFixRounds };
  };
  const commit = async (version: number) => {
    await writeFile(join(f.cwd, retainedPath), `export const retained = ${version};\n`);
    await writeFile(join(f.cwd, reviewedPath), `export const reviewed = ${version};\n`);
    await f.git("commit", "-am", "Change the contribution");
  };
  const first = await look("singleton-round-finding");
  expect(first.counted).toMatchObject({ producer: "arc review local prepare", status: "not-applicable" });
  const fix = await approveScenarioFix(f, first.prepared, retainedPath, "test-user");
  await applySingletonFix(f);
  expect(readResult(await fix.perform(), 0)).toMatchObject({ state: "singleton-advanced" });
  const unmoved = await look("singleton-round-unmoved");
  expect(unmoved.counted).toMatchObject({ status: "observed", value: 0, merges: [],
    launches: { previous: first.counted?.launches.current } });
  await commit(2);
  const [one] = await landOnBase(f, [reviewedPath]);
  expect((await look("singleton-round-one")).counted).toMatchObject({ status: "observed", value: 1, merges: [one] });
  await commit(3);
  const [overlapping, , again] = await landOnBase(f, [retainedPath, "docs/notes.md", reviewedPath]);
  expect((await look("singleton-round-two")).counted).toMatchObject({ status: "observed", value: 2, merges: [again, overlapping] });
}, testTimeout);

it.each([false, true])("blocks publication and landing on a pending look (resumed publication: %s)", async resumed => {
  const f = await singleton();
  const handle = await startPublication(f, resumed);
  const pending = await prepareRead(f.review, { ...request(f), policyJudgment: additionalRead(f.head, f.prior.attemptId).policyJudgment }, "complete");
  const records = await reviewRecords(f);
  const claim = await boundary(f);
  const closure = { blockers: expect.arrayContaining([expect.objectContaining({ kind: "code-read-pending",
    headSha: f.head, requestId: records.launches.at(-1)?.value.codeRead?.requestId })]) };
  const pre = readResult(await readiness(f), 1);
  expect.soft(pre, JSON.stringify(pre)).toMatchObject({ error: { code: "review-in-progress",
    message: expect.stringContaining(pending.operationId) }, remedy: { argv: ["arc", "review", "local", "resume", "-"] } });
  const refused = readResult(await publish(f), 1);
  expect.soft(refused, JSON.stringify(refused)).toMatchObject({ status: "rejected", reason: "Review closure remains open.",
    remedy: { argv: ["arc", "publish", slug] }, closure });
  if (handle !== undefined) await expectLandingBlocked(f, handle, closure);
  expect(await reviewRecords(f)).toEqual(records);
  expect(await boundary(f)).toEqual(claim);
  await attestRead(f.review, pending, "finish-pending-look");
  if (handle !== undefined) await expectLandingReleased(f, handle);
  await finishPublication(f, resumed);
  if (handle !== undefined) await expectLandingSuccess(f, handle);
}, testTimeout);

it.each([2, 3])("routes the published singleton's complete pass after deferring a major finding with a limit of %i", async ceiling => {
  const f = await singleton({ adopt: false, ceiling });
  await readyForPublish(f);
  expect(readResult(await publish(f), 0)).toMatchObject({ status: "published" });
  await f.open();
  expect((await boundary(f)).boundary).toMatchObject({ reservation: null });
  const prepared = await prepareRead(f.review, { ...additionalRead(f.head, f.prior.attemptId), routingFacts: f.routing }, "complete");
  await attestRead(f.review, prepared, "published-complete-read", retainedPath);
  await approveScenarioFinding(f, prepared, retainedPath, "test-user", "defer");
  expect((await f.outcome(prepared.operationId))?.value).toMatchObject({ effectiveCoverage: "complete",
    requirement: { retrigger: "full-final" } });
  const target = { repository, headRef: branch, headSha: f.head };
  const status = readResult(await f.cli(["review", "status", "--target", JSON.stringify(target), "--json"]), 0);
  expect(status, JSON.stringify(status)).toMatchObject(ceiling === 2
    ? { state: "approval-required", nextAction: "obtain-ceiling-override", consequence: { nextPass: 3 } }
    : { state: "review-required", nextAction: "review-singleton-local-prepare",
      action: { sourceId: "delegated-agent", target: { repository, pullRequest: pull, headSha: f.head },
        standardReview: { retrigger: "full-final" }, request: { schemaVersion: 1 } } });
}, testTimeout);

it.each([
  { resumed: false, incremental: false }, { resumed: true, incremental: false }, { resumed: true, incremental: true },
])("carries a clean move and orders a fixed-head base deletion ($resumed resumed, $incremental incremental)", async options => {
  const f = await singleton({ ...options, watch: true });
  const handle = await startPublication(f, options.resumed);
  const before = await reviewRecords(f);
  const checked = await candidate(f);
  const claim = await boundary(f);
  const advanced = await moveReviewBase(f, f.adopted);
  if (handle !== undefined) await expectComparison(f, handle);
  else {
    const replay = readResult(await replayReadiness(f), 0);
    expect(replay, JSON.stringify(replay)).toMatchObject({ locus: "publication-ready" });
  }
  expect(await reviewRecords(f)).toEqual(before);
  await revertAdoptedReview(f, advanced, f.adopted);
  const reply = await publish(f);
  const refusal = readResult(reply);
  expect.soft(reply.exitCode, reply.stdout + reply.stderr).toBe(1);
  const closure = { comparison: { kind: "difference", startingHeadSha: f.head, currentHeadSha: f.head },
    blockers: [{ kind: "code-read-owed", headSha: f.head, remedy: expect.stringContaining("arc review local prepare") }] };
  expect.soft(refusal, JSON.stringify(refusal)).toMatchObject({ status: "rejected", reason: "Review closure remains open.",
    remedy: { argv: ["arc", "publish", slug] }, closure });
  await expectAskBlocked(f, closure);
  if (handle !== undefined) await expectLandingBlocked(f, handle, closure);
  expect(await reviewRecords(f)).toEqual(before);
  expect(await f.git("rev-parse", "HEAD")).toBe(f.head);
  expect(await candidate(f)).toEqual(checked);
  if (options.resumed) expect(await boundary(f)).toEqual(claim);
  await assertOrderedRead(f, refusal.closure.comparison.trees);
  const launches = await f.launches();
  if (handle !== undefined) await expectLandingReleased(f, handle);
  try {
    await finishPublication(f, options.resumed);
    expect(await f.launches()).toEqual(launches);
  } finally {
    if (handle !== undefined) await expectLandingSuccess(f, handle);
  }
}, adoptionTimeout);

it("runs the comparison at the publication a reopen resumes, at the head the reopen left unchanged", async () => {
  const f = await singleton({ watch: true });
  await readyForPublish(f);
  expect(readResult(await publish(f), 0)).toMatchObject({ status: "published" });
  await f.open();
  const reopened = await f.cli(["reopen", slug]);
  expect(reopened.exitCode, reopened.stdout + reopened.stderr).toBe(0);
  expect(await boundary(f)).toMatchObject({ boundary: { locus: "review-pending", headSha: f.head } });
  const before = await reviewRecords(f);
  await revertAdoptedReview(f, f.adopted, f.adopted);
  const closure = { comparison: { kind: "difference", startingHeadSha: f.head, currentHeadSha: f.head },
    blockers: [{ kind: "code-read-owed", headSha: f.head, remedy: expect.stringContaining("arc review local prepare") }] };
  const refused = readResult(await readiness(f), 1);
  expect(refused, JSON.stringify(refused)).toMatchObject({ error: { code: "review-closure-open" }, closure,
    remedy: { argv: localPrepareArgv }, retry: { argv: ["arc", "review", "pre-publication", slug, "--resume", expect.any(String)] } });
  expect(await reviewRecords(f)).toEqual(before);
  expect(await f.git("rev-parse", "HEAD")).toBe(f.head);
  await assertOrderedRead(f, refused.closure.comparison.trees);
  await readyForPublish(f);
  expect(readResult(await publish(f), 0)).toMatchObject({ status: "published", closure: { blockers: [] } });
}, adoptionTimeout);

const retainedPath = "src/retained.ts";

it.each(["after", "before"] as const)("credits a singleton fix when its first read is %s growth removal", async when => {
  const f = await singleton({ adopt: false, seed: false, incremental: true });
  const first = await prepareRead(f.review, { ...request(f), launch: await followUpLaunch(f) }, "complete");
  await attestRead(f.review, first, "singleton-fix-finding", [
    { findingId: "fix-default", severity: "minor", locus: `${retainedPath}:1`, evidenceUrlOrId: "singleton-fix-finding" },
  ]);
  const { request: approved, dispositions, response } = await approveScenarioFindings(f, first, "test-user", [
    { findingId: "fix-default", verifiedSeverity: "minor", verificationRefs: [retainedPath], disposition: "fix" },
  ]);
  expect(response).toMatchObject({ state: "ready-to-fix" });
  const growth = "src/extra.ts";
  await writeFile(join(f.cwd, growth), "export const extra = true;\n");
  await f.git("add", "--", growth);
  const fixedHead = await applySingletonFix(f);
  const checkResult = readResult(await f.cli(["check", "new-head", "--from", f.head, "--json"]), 0);
  expect(readResult(await f.review(["respond"], withReviewReport({ ...approved, verifiedFix: { checkResult } })), 0))
    .toMatchObject({ state: "singleton-advanced" });
  const performed = await f.dispositions();
  expect(performed).toMatchObject({ status: "complete", records: [{ value: {
    dispositionSet: dispositions.dispositionSet, performance: { originatingHeadSha: f.head, producedHeadSha: fixedHead },
  } }] });

  const prepare = async () => prepareRead(f.review, { ...request(f), launch: await followUpLaunch(f) }, "incremental");
  const readFix = async (head: string, expectedPaths: string[]) => {
    const local = { ...request(f), launch: await followUpLaunch(f) };
    const admitted = await f.review(["local", "prepare"], local);
    expect(readResult(admitted, 0)).toMatchObject({ state: "ready", nextAction: "launch-review" });
    const read = await prepareRead(f.review, local, "incremental", admitted);
    expect(read.reviewerPayload).toMatchObject({
      correctionScope: { predecessorProducerId: first.operationId,
        requiredFindings: [{ producerId: first.operationId, findingId: "fix-default", locus: `${retainedPath}:1` }] },
      readInput: { commits: [f.head, head], conflictedPaths: [] },
    });
    expect((await f.git("diff", "--name-only", ...read.reviewerPayload.readInput!.trees)).split("\n")).toEqual(expectedPaths);
    await attestRead(f.review, read, "singleton-fix-read");
    return read;
  };
  const early = when === "before" ? await readFix(fixedHead, [growth, retainedPath]) : undefined;
  if (early !== undefined) {
    expect(readResult(await readiness(f), 0)).toMatchObject({
      locus: "publication-ready", closure: { blockers: [], creditedLook: { producerId: early.operationId, headSha: fixedHead } },
    });
  }
  await f.git("rm", "--", growth);
  await f.git("commit", "-m", "Remove the rejected growth");
  const settledHead = await f.git("rev-parse", "HEAD");
  const blocked = early === undefined ? readResult(await readiness(f), 0) : readResult(await replayReadiness(f), 1);
  const differenceOwed = [{ kind: "code-read-owed", remedy: expect.stringContaining("arc review local prepare") }];
  expect(blocked.closure.blockers).toMatchObject(early !== undefined ? differenceOwed : expect.arrayContaining([expect.objectContaining({
    kind: "code-fix-read-owed", headSha: fixedHead, remedy: expect.stringContaining("arc review local prepare"),
  })]));
  let read = early;
  let laterHead = settledHead;
  if (read === undefined) {
    read = await readFix(settledHead, [retainedPath]);
    expect(readResult(await readiness(f), 0)).toMatchObject({
      locus: "publication-ready", closure: { blockers: [], creditedLook: { producerId: read.operationId, headSha: settledHead } },
    });
    await writeFile(join(f.cwd, reviewedPath), "export const reviewed = false;\n");
    await f.git("commit", "-am", "Update the separate contribution");
    laterHead = await f.git("rev-parse", "HEAD");
    expect(readResult(await replayReadiness(f), 1)).toMatchObject({
      error: { code: "review-closure-open" }, closure: { blockers: differenceOwed },
    });
  }
  const later = await prepare();
  expect(later.reviewerPayload).toMatchObject({ readInput: { commits: [read.target.headSha, laterHead] },
    correctionScope: { predecessorProducerId: read.operationId, requiredFindings: [] } });
  expect(await f.git("diff", "--name-only", ...later.reviewerPayload.readInput!.trees)).toBe(early ? growth : reviewedPath);
  await attestRead(f.review, later, "singleton-later-difference");
  expect(readResult(await readiness(f), 0)).toMatchObject({
    locus: "publication-ready", closure: { blockers: [], creditedLook: { producerId: later.operationId, headSha: laterHead } },
  });
  expect(await f.dispositions()).toEqual(performed);
}, testTimeout);

async function approvedSingletonFix(f: Fixture) {
  const look = await prepareRead(f.review, { ...request(f), launch: await followUpLaunch(f) }, "complete");
  await attestRead(f.review, look, "singleton-finding", retainedPath);
  return approveScenarioFix(f, look, retainedPath, "test-user");
}

async function pushConflictingBase(f: Fixture) {
  await f.git("switch", "--detach", f.base);
  await mkdir(join(f.cwd, "src"), { recursive: true });
  await writeFile(join(f.cwd, reviewedPath), "base\0");
  await writeFile(join(f.cwd, retainedPath), "export const retained = null;\n");
  await f.git("add", "src");
  await f.git("commit", "-m", "Add competing versions on base");
  const base = await f.git("rev-parse", "HEAD");
  await f.git("push", "origin", "HEAD:main");
  await f.git("switch", f.branch);
  return base;
}

it("reviews a hand-resolved singleton conflict before pushing the resolved head", async () => {
  const f = await singleton({ adopt: false, binary: true, watch: true });
  const approved = await startPublication(f, true);
  if (!approved) throw new Error("Missing original checkpoint");
  const base = await pushConflictingBase(f);
  const paths = [retainedPath, reviewedPath];
  const blocked = readResult(await checkpoint(f), 0);
  // the singleton's conflict names the hand merge of the observed base, and the rerun that re-enters at it
  expect(blocked).toMatchObject({ state: "blocked", reason: "conflict", payload: { paths },
    remedy: { text: expect.stringContaining(`Merge ${base} into the branch without rebasing`),
      argv: ["arc", "integrate", "checkpoint", slug] } });
  await expect(f.git("merge", "--no-edit", base)).rejects.toThrow();
  expect((await f.git("diff", "--name-only", "--diff-filter=U")).split("\n")).toEqual(paths);
  await f.git("checkout", "--theirs", reviewedPath);
  await writeFile(join(f.cwd, retainedPath), "export const retained = Boolean(process.env.VALUE);\n");
  await f.git("add", ...paths);
  await f.git("commit", "-m", "Resolve both conflicts");
  const head = await f.git("rev-parse", "HEAD");
  expect(await f.git("rev-list", "--parents", "-n", "1", "HEAD")).toBe(`${head} ${f.head} ${base}`);
  // the rerun finds the resolution committed and unpushed, and releases it through its check and read before the push
  expect(readResult(await f.cli(blocked.remedy.argv.slice(1)), 0)).toMatchObject({ state: "reconciled",
    payload: { merge: "unpublished", expectedBase: base, expectedHead: f.head, mergedHead: head,
      release: { review: ["arc", "review", "pre-publication", slug] } } });
  const refused = readResult(await publish(f), 1);
  expect(refused).toMatchObject({ status: "rejected", reason: "Review closure remains open.",
    closure: { comparison: { kind: "conflicted-reapplication", startingHeadSha: f.head, currentHeadSha: head, conflictedPaths: paths },
      blockers: [{ kind: "code-read-owed", remedy: expect.stringContaining("arc review local prepare") }] },
  });
  const trees = refused.closure.comparison.trees as [string, string];
  expect(trees[1]).toBe(await f.git("rev-parse", "HEAD^{tree}"));
  expect(await f.git("diff", "--name-only", ...trees)).toBe(retainedPath);
  const input = { wholeChange: [base, head], difference: { trees, commits: [f.head, head], conflictedPaths: paths } };
  const prepared = await prepareRead(f.review, { ...request(f), launch: await followUpLaunch(f) }, "complete");
  expect(prepared.reviewerPayload.readInput).toEqual(input);
  const launch = (await f.launches()).at(-1)?.value;
  expect(launch).toMatchObject({ codeRead: { kind: "local", orderedRead: { input } } });
  await attestRead(f.review, prepared, "singleton-hand-resolution");
  expect(await f.outcome(prepared.operationId)).toMatchObject({ value: { outcome: "clean", target: { headSha: head } } });
  expect(await f.point()).toEqual({ kind: "read", startingPoint: { diffBaseSha: base, headSha: head } });
  expect(await f.git("rev-parse", `origin/${branch}`)).toBe(f.head);
  expect(readResult(await readiness(f), 0)).toMatchObject({
    locus: "publication-claimed", closure: { blockers: [], creditedLook: { producerId: prepared.operationId, headSha: head } },
  });
  await f.open();
  expect(readResult(await publish(f), 0)).toMatchObject({ status: "unchanged" });
  expect(readResult(await merge(f, approved), 0)).toMatchObject({ state: "invalidated", reason: "head-mismatch" });
  await markAgain(f);
  await expectLandingSuccess(f, await checkpointHandle(f));
}, testTimeout);

async function applySingletonFix(f: Fixture) {
  await writeFile(join(f.cwd, retainedPath), "export const retained = false;\n");
  await f.git("commit", "-am", "Apply the verified fix");
  return f.git("rev-parse", "HEAD");
}

const acceptedRisk = { outcome: "accepted-risk", reason: stopReason };

it.each(["active", "resumed", "merged"] as const)("keeps the accepted stop through its approved fix at the %s boundary", async mode => {
  const f = await singleton({ adopt: false, seed: false });
  const fix = await approvedSingletonFix(f);
  const stop = await stopWithFix(f.review, fix.term);
  expect(stop.startingPoint).toEqual({ diffBaseSha: f.base, headSha: f.head });
  await f.git("push", "origin", `${f.adopted}:main`);
  const fixedHead = await applySingletonFix(f);
  expect(readResult(await fix.perform(), 0)).toMatchObject({ state: "singleton-advanced" });
  const decision = await f.decisions();
  expect(decision).toMatchObject({ status: "complete", records: expect.arrayContaining([
    expect.objectContaining({ reference: stop.reference, value: stop.decision }),
  ]) });
  const before = await reviewRecords(f);
  const advanced = await moveReviewBase(f, f.adopted);
  const ready = readResult(await readiness(f), 0);
  expect.soft(ready, JSON.stringify(ready)).toMatchObject({ locus: "publication-ready",
    closure: { blockers: [], acceptedStop: { kind: "holds", decisionKey: stop.reference.key, risk: acceptedRisk },
      skippedCodeFixReads: [expect.objectContaining({ dispositionSetId: fix.term.dispositionSetId,
        headSha: fixedHead, reason: "owner-accepted" })],
    } });
  let handle: string | undefined;
  if (mode !== "active") {
    expect(readResult(await publish(f), 0)).toMatchObject({ status: "published", closure: { acceptedStop: { kind: "holds", risk: acceptedRisk } } });
    await f.open();
    expect(readResult(await publish(f), 0)).toMatchObject({ status: "unchanged", closure: { acceptedStop: { kind: "holds", risk: acceptedRisk } } });
    const landing = readResult(await checkpoint(f), 0);
    expect(landing).toMatchObject({ state: "ready", nextAction: "request-approval" });
    expect(landing.payload.closure.acceptedStop.risk).toMatchObject(acceptedRisk);
    handle = landing.payload.checkpointHandle;
    const control = readResult(await merge(f, handle ?? "", true), 0);
    expect(control, JSON.stringify(control)).toMatchObject({ reason: "host-refused" });
  }
  expect(await reviewRecords(f)).toEqual(before);
  if (mode === "merged" && handle !== undefined) {
    expect(readResult(await merge(f, handle), 0)).toMatchObject({ state: "merged", payload: { acceptedRisk } });
    expect(await f.host.merges()).toHaveLength(1);
    return;
  }
  const claim = await boundary(f);
  await moveReviewBase(f, advanced, reviewedPath);
  const closure = { comparison: { kind: "difference", startingHeadSha: fixedHead, currentHeadSha: fixedHead },
    acceptedStop: { kind: "ended", decisionKey: stop.reference.key },
    blockers: expect.arrayContaining([
      expect.objectContaining({ kind: "code-read-owed", headSha: fixedHead, remedy: expect.stringContaining("arc review local prepare") }),
    ]) };
  const refused = readResult(await publish(f), 1);
  expect.soft(refused, JSON.stringify(refused)).toMatchObject({ status: "rejected", reason: "Review closure remains open.", closure });
  await expectAskBlocked(f, closure);
  if (handle !== undefined) await expectLandingBlocked(f, handle, closure);
  expect(await reviewRecords(f)).toEqual(before);
  expect(await boundary(f)).toEqual(claim);
}, testTimeout);

async function chooseSingletonPass(f: Fixture, resumed: boolean) {
  const target = { repository, pullRequest: resumed ? pull : null, headSha: f.head };
  const requirement = f.prior.requirement;
  if (requirement === undefined) throw new Error("Missing complete pass requirement");
  const { obligation, reasons, retrigger, count, rubricVersion, rubricDigest } = requirement;
  const chosen = readResult(await f.review(["resolve"], { schemaVersion: 1, lane: "standard",
    target, standardReview: { obligation, reasons, retrigger, count, rubricVersion, rubricDigest },
    completedPasses: 1, attempts: [], additionalPassAuthorization: {
      target, lane: "standard", completedPasses: 1, nextPass: 2,
      basis: { kind: "producer", producerId: f.prior.attemptId },
    },
  }));
  expect(chosen, JSON.stringify(chosen)).toHaveProperty("state");
  const saved = await f.decisions();
  if (saved.status !== "complete") throw new Error(JSON.stringify(saved));
  const hold = saved.records.find(entry => entry.value.choice.kind === "held-additional-pass");
  expect(hold).toBeDefined();
  return hold?.reference.key;
}

it.each([false, true])("holds a complete pass across a fix and fresh CLI process (resumed: %s)", async resumed => {
  const f = await singleton();
  const oldHandle = await startPublication(f, resumed);
  const key = await chooseSingletonPass(f, resumed);
  if (oldHandle !== undefined) await expectLandingBlocked(f, oldHandle, {
    blockers: expect.arrayContaining([expect.objectContaining({ kind: "additional-pass-owed", headSha: f.head, decisionKey: key })]),
  });
  const fixedHead = await applySingletonFix(f);
  expect(fixedHead).not.toBe(f.head);
  if (resumed) await f.open();
  const before = await reviewRecords(f);
  const closure = { blockers: expect.arrayContaining([expect.objectContaining({
    kind: "additional-pass-owed", headSha: fixedHead, decisionKey: key, remedy: expect.stringContaining("arc review local prepare"),
  })]) };
  const pre = readResult(await readiness(f), 0);
  expect.soft(pre, JSON.stringify(pre)).toMatchObject({ locus: "review-pending", closure,
    policy: { state: "ready", nextAction: "local-prepare", payload: { coverage: "complete" } },
  });
  const refused = readResult(await publish(f), 1);
  expect.soft(refused, JSON.stringify(refused)).toMatchObject({ status: "rejected", reason: "Review closure remains open.", closure });
  if (oldHandle !== undefined) {
    const cp = readResult(await checkpoint(f), 0);
    expect(cp, JSON.stringify(cp)).toMatchObject({
      state: "blocked", reason: "review-closure-open", payload: { closure },
    });
    const staleApproval = readResult(await merge(f, oldHandle), 0);
    expect(staleApproval, JSON.stringify(staleApproval)).toMatchObject({
      state: "invalidated", reason: "head-mismatch", nextAction: "checkpoint",
      remedy: { argv: ["arc", "integrate", "checkpoint", slug] },
    });
    expect(await f.host.merges()).toEqual([]);
  }
  expect(await reviewRecords(f)).toEqual(before);
  const complete = await prepareRead(f.review, request(f), "complete");
  expect(complete.target.headSha).toBe(fixedHead);
  expect((await f.launches()).at(-1)?.value.codeRead).toMatchObject({ heldPass: key });
  await attestRead(f.review, complete, "singleton-held-pass");
  expect(await f.point()).toEqual({ kind: "read", startingPoint: { diffBaseSha: f.adopted, headSha: fixedHead } });
  await readyForPublish(f);
  expect(readResult(await publish(f), 0)).toMatchObject({ status: resumed ? "unchanged" : "published" });
  if (!resumed) return;
  await markAgain(f);
  await expectLandingSuccess(f, await checkpointHandle(f));
}, testTimeout);

it.each([false, true])("refuses a changed head with a saved publication boundary (resumed: %s)", async resumed => {
  const f = await singleton();
  await startPublication(f, resumed);
  const initial = { records: await reviewRecords(f), candidate: await candidate(f), claim: await boundary(f) };
  await applySingletonFix(f);
  const refused = readResult(await publish(f), 1);
  expect(refused, JSON.stringify(refused)).toMatchObject({ status: "rejected",
    reason: "Review closure remains open.",
    remedy: { argv: ["arc", "publish", slug] },
  });
  expect(await reviewRecords(f)).toEqual(initial.records);
  expect(await candidate(f)).toEqual(initial.candidate);
  expect(await boundary(f)).toEqual(initial.claim);
  await f.git("reset", "--hard", f.head);
  expect(readResult(await publish(f), 0)).toMatchObject({ status: resumed ? "unchanged" : "published" });
}, testTimeout);

it.each([false, true])("carries a disjoint base advance through publication and landing (resumed: %s)", async resumed => {
  const f = await singleton();
  const handle = await startPublication(f, resumed);
  const reviewed = await reviewRecords(f);
  await moveReviewBase(f, f.adopted);
  expect(readResult(await replayReadiness(f), 0)).toMatchObject({
    locus: resumed ? "publication-claimed" : "publication-ready",
    closure: { comparison: { kind: "carries" }, blockers: [] },
  });
  expect(readResult(await publish(f), 0)).toMatchObject({
    status: resumed ? "unchanged" : "published", closure: { comparison: { kind: "carries" }, blockers: [] },
  });
  expect(await reviewRecords(f)).toEqual(reviewed);
  if (handle !== undefined) await expectLandingSuccess(f, handle);
}, testTimeout);

it.each(["reject", "defer", "fix"] as const)("lands a singleton after the Owner disposition: %s", async disposition => {
  const f = await singleton({ adopt: false, seed: false, incremental: true, watch: true });
  if (disposition !== "fix") {
    const look = await prepareRead(f.review, { ...request(f), launch: await followUpLaunch(f) }, "complete");
    await attestRead(f.review, look, "singleton-no-fix", retainedPath);
    const { response } = await approveScenarioFinding(f, look, retainedPath, "test-user", disposition);
    expect(response).toMatchObject({ state: "settled" });
    const launches = await f.launches();
    expect(launches).toHaveLength(1);
    const handle = await startPublication(f, true);
    if (!handle) throw new Error("Missing checkpoint handle");
    await expectLandingSuccess(f, handle);
    expect(await f.git("rev-parse", "HEAD")).toBe(f.head);
    expect(await f.launches()).toEqual(launches);
    return;
  }
  const fix = await approvedSingletonFix(f);
  const head = await applySingletonFix(f);
  expect(readResult(await fix.perform(), 0)).toMatchObject({ state: "singleton-advanced" });
  const looked = await prepareRead(f.review, { ...request(f), launch: await followUpLaunch(f) }, "complete");
  await attestRead(f.review, looked, "review-fixed-singleton");
  await markAgain(f);
  await readyForPublish(f);
  expect(readResult(await publish(f), 0)).toMatchObject({ status: "published" });
  await f.open();
  const ready = readResult(await checkpoint(f), 0);
  expect(ready, JSON.stringify(ready)).toMatchObject({ state: "ready", payload: {
    approvedHead: head, approvedBase: f.base, closure: { blockers: [], creditedLook: { producerId: looked.operationId, headSha: head } },
    mergeGate: { state: "passed" }, verificationTask: { state: "closed" },
    interlockSurface: { machineEvidence: { text: expect.stringContaining(looked.operationId) } },
  } });
  const approval: string = ready.payload.interlockSurface.machineEvidence.text;
  expect(approval).toContain(`Named target: main at last observed base ${f.base}.`);
  expect(approval).toContain("Closed Verification task 1.1");
  expect(approval).toContain("1 review-response action");
  expect(ready.payload).not.toHaveProperty("candidateTailDiff");
  expect(await candidate(f)).toBeNull();
  expect(readResult(await merge(f, ready.payload.checkpointHandle), 0)).toMatchObject({ state: "merged" });
}, testTimeout);

it.each([
  { grade: "major", disposition: "defer", ceiling: 8 },
  { grade: "major", disposition: "reject", ceiling: 8 },
  { grade: "minor", disposition: "defer", ceiling: 1 },
] as const)("uses the verified $grade for a $disposition disposition with a ceiling of $ceiling", async ({ grade, disposition, ceiling }) => {
  const f = await singleton({ seed: false, adopt: false, ceiling });
  const input = { ...request(f), launch: await followUpLaunch(f) };
  const look = await prepareRead(f.review, input, "complete");
  await attestRead(f.review, look, "verified-grade", retainedPath);
  const { assessment, response } = await approveScenarioFindings(f, look, "test-user", [{
    findingId: "fix-value", verifiedSeverity: grade, verificationRefs: [retainedPath], disposition,
  }]);
  expect(response).toMatchObject({ state: "settled" });
  expect(assessment).toMatchObject({ capPosition: grade === "minor" ? "at-ceiling" : "below-ceiling" });
  const ready = readResult(await readiness(f), 0);
  if (grade === "major") {
    const laneOffer = { critical: 0, major: 1, acceptedStop: true,
      completePass: { sources: ["delegated-agent"], ceilingOverrideRequired: false }, closeOnLocalFixReads: false };
    expect(assessment).toMatchObject({ laneOffer });
    expect(ready).toMatchObject({ locus: "review-pending", policy: { laneOffer } });
    if (disposition === "reject") {
      const stop = readResult(await f.review(["stop"], { schemaVersion: 1, action: "offer" }), 0);
      expect(readResult(await f.review(["stop"], { schemaVersion: 1, action: "accept", offerReference: stop.payload.offerReference,
        judgment: { mode: "owner-accepted", covers: "The verified major finding.", reason: "Accept the remaining risk." } }), 0))
        .toMatchObject({ state: "owner-accepted" });
    } else {
      const successor = await prepareRead(f.review, { ...request(f), launch: await followUpLaunch(f) }, "complete");
      await attestRead(f.review, successor, "verified-grade-successor");
    }
    await readyForPublish(f);
  } else {
    expect(assessment).not.toHaveProperty("laneOffer");
    expect(ready).toMatchObject({ locus: "publication-ready", closure: { codeBar: { critical: 0, major: 0 } } });
  }
  expect(readResult(await publish(f), 0)).toMatchObject({ status: "published" });
}, testTimeout);

it("closes at the ceiling after a major criteria gap and its code difference are read clean", async () => {
  const f = await singleton({ seed: false, adopt: false, ceiling: 1 });
  const { criteriaReaderUnavailable, ...launch } = await followUpLaunch(f);
  void criteriaReaderUnavailable;
  const complete = await prepareRead(f.review, { ...request(f), launch: { ...launch, purpose: "criteria-walk" } }, "complete");
  await attestRead(f.review, complete, "complete-code-read");
  const source = (await f.launches()).at(-1)?.value;
  if (source === undefined) throw new Error("Missing criteria launch");
  const { artifacts, codeHead, ...criteria } = adversarialPassFixture("criteria");
  void artifacts; void codeHead;
  const record = (launchId: string, report: string, dispositions: object[]) => f.review(["adversarial", "record"],
    { ...criteria, workUnit: slug, launchId, report, dispositions });
  expect(readResult(await record(source.id, "Major C1: The criteria example leaves out the empty case.", [
    { findingId: "C1", action: "fix", account: "Add the expected result for the empty case." },
  ]), 0)).toMatchObject({ state: "recorded" });
  expect(readResult(await readiness(f), 1)).toMatchObject({ closure: { blockers: [{ kind: "criteria-fix-unperformed" }] } });
  await writeFile(join(f.cwd, retainedPath), "export const retained = true;\nexport const empty = false;\n");
  await f.git("commit", "-am", "Add the missing criteria case");
  const fix = { ...await followUpLaunch(f), criteriaReaderUnavailable: undefined,
    criteriaFixesOf: 1, criteriaFixWitness: { pass: 1, findingIds: ["C1"] } };
  const difference = await prepareRead(f.review, { ...request(f), launch: fix }, "incremental");
  await attestRead(f.review, difference, "criteria-fix-code-difference");
  const bounded = (await f.launches()).at(-1)?.value;
  if (bounded === undefined) throw new Error("Missing bounded criteria launch");
  expect(readResult(await record(bounded.id, "The empty case now meets the criterion.", []), 0)).toMatchObject({ state: "recorded" });
  expect(readResult(await readiness(f), 0)).toMatchObject({ locus: "publication-ready",
    closure: { blockers: [], codeBar: {
      completeProducerId: complete.operationId, throughProducerId: difference.operationId, critical: 0, major: 0,
    } } });
  expect(readResult(await publish(f), 0)).toMatchObject({ status: "published" });
}, testTimeout);

async function seedCauseLook(f: Fixture, logicalPass: number, restartCauses?: string[]): Promise<string> {
  const { family } = createReviewCompositionContext({ ...f, workItem: f.owner });
  if (family.mode !== "stored" || f.owner.type !== "work-item" || f.owner.uid === undefined) {
    throw new Error("Expected a native singleton");
  }
  const outcome = ReviewOutcomeSchema.parse({ ...localOutcome({
    target: f.prior.target, lineage: f.prior.lineage, logicalPass,
    vehicle: { kind: "work-unit", identity: slug }, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest,
    outcome: "findings", authority: { authorIdentity: "test-user" },
    findings: ["lookup", "ordering"].map((cause, index) => ({ findingId: cause, severity: "minor",
      locus: `${retainedPath}:${index + 1}`, evidenceUrlOrId: cause, sourceOrdinal: index + 1 })),
  }), endedAt: `2026-10-19T13:0${logicalPass}:00Z` });
  await family.ports.outcomes.create(outcome);
  await seedLocalReviewLaunch(f.store, f.owner, outcome);
  const evidence = reviewEvidenceFixture(outcome);
  const { dispositionSetId, proposedVerification, ...fields } = evidence.dispositionSet;
  void dispositionSetId;
  void proposedVerification;
  const proposal = proposeDispositionSet(createDispositionSet({ ...fields, findings: fields.findings.map(finding =>
    ({ ...finding, cause: finding.findingId })) }));
  const { approval, dispositionSet } = approveDispositionState({
    proposed: proposal, approvedAt: outcome.endedAt, approvedBy: "test-user", restartCauses,
  });
  const approved = composeReviewDispositionRecord(outcome, [{ ...evidence, dispositionSet, approval,
    binding: { kind: "singleton", singleton: { workUnit: SlugSchema.parse(slug), uid: f.owner.uid, headSha: f.head } },
  }], f.owner);
  const approvalPort = { ...family.ports, now: () => outcome.endedAt, readProjectId: async () => f.repositoryId };
  const written = await publishNativeReviewApproval({ ...approvalPort, record: approved });
  if (restartCauses !== undefined) {
    const stored = await family.ports.dispositions.readDispositionRecord(outcome.attemptId);
    if (stored === null) throw new Error("Expected the approved restart");
    expect(await publishNativeReviewApproval({ ...approvalPort, record: stored })).toEqual(written);
  }
  return outcome.attemptId;
}

it("reads a saved cause restart in a later process and counts only the launched complete passes", async () => {
  const f = await singleton({ adopt: false, seed: false, ceiling: 4 });
  const { family } = createReviewCompositionContext({ ...f, workItem: f.owner });
  if (family.mode !== "stored") throw new Error("Expected native review records");
  await family.ports.outcomes.create(f.prior);
  const first = await seedCauseLook(f, 3);
  const second = await seedCauseLook(f, 5, ["lookup"]);
  const third = await seedCauseLook(f, 7);
  const later = readResult(await f.review(["lane", "read"], { schemaVersion: 1 }), 0);
  expect(later).toMatchObject({ state: "ready", payload: { facts: {
    completePasses: 3, ceiling: 4,
    materialTrend: [first, second, third].map((producerId, index) => ({ producerId, completePassOrdinal: index + 1 })),
    recurrenceStops: [{ cause: "ordering", looks: [first, second, third].map(producerId =>
      ({ producerId, findingIds: ["ordering"] })) }],
  } } });
}, testTimeout);

/** start a fresh session in the checkout and require the second workflow, at the push, with no Candidate read */
async function restartAtPush(f: Fixture) {
  const started = readResult(await f.cli(["status", "--session-init", "--json"]), 0);
  expect(started.active, JSON.stringify(started.active)).toMatchObject({ ok: true,
    value: { sessionType: "integration", currentWorkflow: "integrate-work-unit", integrationBoundary: { locus: "publication-claimed",
      nextAction: { kind: "continue-publication", command: `arc review pre-publication ${slug}` } } } });
  expect(started.loadSet.value.entries.map((entry: { path: string }) => entry.path))
    .toContain(".arc/system/workflows/arc/design-unit-lifecycle/integrate-design-unit.md");
}

/** the push the second workflow starts at: it checks closure against the tip observed now and never pushes itself */
async function openAtPush(f: Fixture, headSha: string) {
  const files = { title: join(f.cwd, ".git", "title.txt"), body: join(f.cwd, ".git", "body.txt") };
  await writeFile(files.title, "Land the reviewed unit\n");
  await writeFile(files.body, "Adds the reviewed content.\n");
  return f.cli(["review", "change-request", "open", "--head-ref", branch, "--head-sha", headSha,
    "--title-file", files.title, "--body-file", files.body, "--json"]);
}

it("resumes at the push after a restart between the approval and the push, and reads a base difference there", async () => {
  const f = await singleton({ watch: true });
  await readyForPublish(f);
  expect(readResult(await publish(f), 0)).toMatchObject({ status: "published" });
  await restartAtPush(f);
  const advanced = await moveReviewBase(f, f.adopted);
  expect(readResult(await openAtPush(f, f.head), 0)).toMatchObject({ state: "push-required", nextAction: "push",
    closure: { comparison: { kind: "carries" }, blockers: [] },
    continuation: { argv: ["git", "push", "origin", `${f.head}:refs/heads/${branch}`] } });
  await revertAdoptedReview(f, advanced, f.adopted);
  const owed = readResult(await openAtPush(f, f.head), 1);
  expect(owed, JSON.stringify(owed)).toMatchObject({ state: "closure-open", nextAction: "finish-review",
    closure: { comparison: { kind: "difference", startingHeadSha: f.head, currentHeadSha: f.head },
      blockers: [{ kind: "code-read-owed", remedy: expect.stringContaining("arc review local prepare") }] } });
  expect(await f.git("ls-remote", "origin", `refs/heads/${branch}`)).toBe("");
}, testTimeout);

it("sends only a conflict with the base to the reconcile after a restart, then settles publication again", async () => {
  const f = await singleton({ adopt: false, binary: true, watch: true });
  await readyForPublish(f);
  expect(readResult(await publish(f), 0)).toMatchObject({ status: "published" });
  await restartAtPush(f);
  const base = await pushConflictingBase(f);
  const conflicted = readResult(await openAtPush(f, f.head), 1);
  expect(conflicted, JSON.stringify(conflicted)).toMatchObject({ state: "closure-open", closure: {
    comparison: { kind: "reconcile-first" },
    blockers: [{ kind: "base-reconcile-owed", remedy: `Run git merge ${base}, resolve the conflicts, then retry.` }] } });
  const paths = [retainedPath, reviewedPath];
  await expect(f.git("merge", "--no-edit", base)).rejects.toThrow();
  await f.git("checkout", "--theirs", reviewedPath);
  await writeFile(join(f.cwd, retainedPath), "export const retained = Boolean(process.env.VALUE);\n");
  await f.git("add", ...paths);
  await f.git("commit", "-m", "Resolve both conflicts");
  const head = await f.git("rev-parse", "HEAD");
  const owed = readResult(await openAtPush(f, head), 1);
  expect(owed, JSON.stringify(owed)).toMatchObject({ reason: "publication-owed",
    remedy: { argv: ["arc", "review", "pre-publication", slug] } });
  const read = readResult(await replayReadiness(f), 1);
  expect(read, JSON.stringify(read)).toMatchObject({ closure: {
    comparison: { kind: "conflicted-reapplication", startingHeadSha: f.head, currentHeadSha: head, conflictedPaths: paths },
    blockers: [{ kind: "code-read-owed", remedy: expect.stringContaining("arc review local prepare") }] } });
  const prepared = await prepareRead(f.review, { ...request(f), launch: await followUpLaunch(f) }, "complete");
  await attestRead(f.review, prepared, "restart-hand-resolution");
  expect(readResult(await readiness(f), 0)).toMatchObject({ locus: "publication-claimed", headSha: head,
    closure: { blockers: [], creditedLook: { producerId: prepared.operationId, headSha: head } } });
  expect(readResult(await openAtPush(f, head), 0)).toMatchObject({ state: "push-required",
    continuation: { argv: ["git", "push", "origin", `${head}:refs/heads/${branch}`] } });
}, testTimeout);

/** exercise review closure at the full Errand's push ask, merge ask and merge */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { createReviewDecisionPort } from "../../src/lib/store/kinds/review/decision/access.js";
import { listReviewLaunches } from "../../src/lib/store/kinds/review/launch/access.js";
import { readLatestReviewStartingPoint } from "../../src/lib/store/kinds/review/launch/starting-point.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { deriveLocalReviewTarget } from "../../src/scripts/review-gate/hosts/local/repository-target.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { localOutcome } from "../fixtures/review-outcome.js";
import { branch, claimId, createCrisscross, identity, pullRequest, repository, repositoryId, seedHostedErrand, slug } from "../helpers/hosted-admission-e2e.js";
import { makeGitExec } from "../helpers/integration.js";
import { setupWorktreeSiblings } from "../helpers/multi-clone.js";
import { additionalRead, approveScenarioFix, attestRead, installReviewScenarioHost, moveReviewBase, prepareRead,
  readResult, stopReason, stopWithFix } from "../helpers/review-closure-e2e.js";
import { localPrepareRequest } from "../helpers/review-protocol.js";
import { runArc, runArcWithStdin } from "./helpers.js";
import { seedLocalReviewLaunch } from "../helpers/store/review-launch.js";

const scenarioTimeout = 120_000;
const reviewedPath = "change.ts";
const reviewRequest = { ...localPrepareRequest(), routingFacts: { ...localPrepareRequest().routingFacts, reviewRisk: "sensitive" } };
const standardReview = { obligation: "required", reasons: ["sensitive-change-set"], count: 1, retrigger: "full-final",
  rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest };
const resolveArgv = ["review", "resolve", "-"];
const mergeArgv = ["errand", "merge", slug, "-", "--json"];

async function errand(withPriorReview = true) {
  const { sibling: cwd, primary, origin, cleanup } = await setupWorktreeSiblings({ siblingBranch: branch });
  onTestFinished(cleanup);
  const exec = makeGitExec(cwd);
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  const url = `https://github.com/${repository}.git`;
  await git("config", "arc.identity", identity);
  await git("config", `url.${origin}.insteadOf`, url);
  await git("remote", "set-url", "origin", url);
  await mkdir(join(cwd, ".arc", "system"), { recursive: true });
  await writeFile(join(cwd, ".arc", "system", "arc-config.yml"),
    "branch.base: main\nbranch.protection: full\nreview.standard_sources: [delegated-agent]\nreview.standard_max_passes: 8\n");
  await mkdir(join(cwd, ".arc", "user"), { recursive: true });
  await writeFile(join(cwd, ".arc", "user", ".npmignore"), "*\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/*\n!.arc/user/.npmignore\n");
  await git("add", ".");
  await git("commit", "-m", "Configure full Errand review");
  await git("push", "origin", "HEAD:main");
  await git("fetch", "origin", "main");
  const base = await git("rev-parse", "refs/remotes/origin/main");
  await writeFile(join(cwd, reviewedPath), "export const value = true;\n");
  await git("add", reviewedPath);
  await git("commit", "-m", "Add reviewed content");
  const adopted = await git("rev-parse", "HEAD");
  await writeFile(join(cwd, "retained.ts"), "export const retained = true;\n");
  await git("add", "retained.ts");
  await git("commit", "-m", "Keep a separate contribution");
  await git("push", "origin", "HEAD");
  const target = await deriveLocalReviewTarget({ cwd, exec, baseRef: "main", repositoryId });
  const head = target.headSha;
  const owner = await seedHostedErrand(cwd);
  const { family, store } = createReviewCompositionContext({ cwd, exec, workItem: owner });
  if (family.mode !== "stored") throw new Error("Expected stored review");
  const prior = ReviewOutcomeSchema.parse(localOutcome({ target, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest,
    vehicle: { kind: "errand", identity: slug, claimId },
    lineage: { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: claimId, headSha: head },
  }));
  if (withPriorReview) {
    await family.ports.outcomes.create(prior);
    await seedLocalReviewLaunch(store, owner, prior);
  }
  const host = await installReviewScenarioHost({ directory: join(primary, ".git", "scenario-host"),
    origin, branch, repository, pull: pullRequest });
  await host.open();
  const cli = (args: string[], stdin?: unknown, extraEnv?: NodeJS.ProcessEnv) => {
    const options = { timeout: 25_000, env: { ...host.env, ...extraEnv } };
    return stdin === undefined ? runArc(args, cwd, options)
      : runArcWithStdin(args, cwd, `${JSON.stringify(stdin)}\n`, options);
  };
  return { cwd, git, branch, base, head, adopted, prior, host, cli,
    review: (args: string[], input: unknown) => cli(["review", ...args, "-"], input),
    point: () => readLatestReviewStartingPoint({ cwd, exec, store, owner, repositoryId, outcomes: family.ports.outcomes }),
    decisions: () => createReviewDecisionPort(store, owner).list(),
    dispositions: () => family.ports.dispositions.list(),
    launches: () => listReviewLaunches(store, owner),
  };
}

type Fixture = Awaited<ReturnType<typeof errand>>;
type Approved = Awaited<ReturnType<typeof approval>>;

async function records(f: Fixture) {
  return { point: await f.point(), launches: await f.launches(), decisions: await f.decisions() };
}

async function approval(f: Fixture, headSha = f.head) {
  const { method, policyFingerprint } = readResult(await f.cli(["review", "merge-method", "resolve"]), 0);
  return { schemaVersion: 1, identity: { slug, claimId, branch, generation: `errand-v1/${slug}/${claimId}` },
    approvedTarget: { repository, pullRequest, baseRef: "main", headRef: branch, headSha },
    lane: "reviewed", mergeMethod: { method, policyFingerprint } };
}

const merge = (f: Fixture, approved: Approved, refuse = false) => f.cli(mergeArgv, approved,
  refuse ? { ARC_TEST_HOST_REFUSAL: "1" } : undefined);

async function checkAsks(f: Fixture, headSha: string, closure: object, blocked: boolean) {
  for (const errandAct of ["push", "merge"]) {
    const input = { schemaVersion: 1, errandAct, lane: "standard", frontlineActive: false, standardReview, completedPasses: 0,
      attempts: [], target: { repository, pullRequest, headSha } };
    const result = readResult(await f.cli(resolveArgv, input), 0);
    expect.soft(result, JSON.stringify(result)).toMatchObject(blocked
      ? { state: "closure-open", nextAction: "finish-review", errandAct, closure,
        continuation: { argv: ["arc", ...resolveArgv], stdin: input } }
      : { state: "act-ready", nextAction: errandAct === "push" ? "push" : "request-approval", errandAct, closure });
  }
}

async function checkMergeBlocked(
  f: Fixture, approved: Approved, closure: object, observed?: Awaited<ReturnType<typeof merge>>,
) {
  const result = readResult(observed ?? await merge(f, approved), 0);
  expect(result, JSON.stringify(result)).toMatchObject({ state: "review-closure-open", nextAction: "retry", closure,
    continuation: { kind: "remedy", remedy: { argv: ["arc", ...mergeArgv], stdin: approved } },
  });
  expect(await f.host.merges()).toEqual([]);
  return result;
}

async function checkReady(f: Fixture, approved: Approved, closure: object = { blockers: [], comparison: { kind: "carries" } }) {
  await checkAsks(f, approved.approvedTarget.headSha, closure, false);
  const result = readResult(await merge(f, approved, true), 0);
  expect(result, JSON.stringify(result)).toMatchObject({ state: "host-refused" });
  expect(await f.host.merges()).toEqual([]);
}

async function finishMerge(f: Fixture, approved: Approved, facts: object = {}) {
  expect(readResult(await merge(f, approved), 0)).toMatchObject({ state: "merged", ...facts });
  expect(await f.host.merges()).toHaveLength(1);
}

it.each([false, true])("merges without an earlier look after disjoint base movement (during host merge: %s)",
  async duringHostMerge => {
    const f = await errand(false);
    const approved = { ...await approval(f), lane: "auto" };
    const tip = await moveReviewBase(f, f.base, undefined, duringHostMerge ? "next-base" : "main");
    expect(await f.point()).toEqual({ kind: "read", startingPoint: null });

    if (duringHostMerge) {
      const retry = readResult(await f.cli(mergeArgv, approved, { ARC_TEST_HOST_ADVANCE_BASE: tip }), 0);
      expect(retry).toMatchObject({
        state: "merge-retry",
        reason: "base-observation-changed",
        coordinates: { observedBaseOid: tip, observedTarget: approved.approvedTarget },
        continuation: { kind: "remedy", remedy: { argv: ["arc", ...mergeArgv], stdin: approved } },
      });
      expect(await f.host.merges()).toEqual([]);
    }
    await finishMerge(f, approved);
    expect(await f.host.attempts()).toEqual(duringHostMerge ? [f.base, tip] : [tip]);
    expect(await f.git("rev-parse", "HEAD")).toBe(f.head);
  }, scenarioTimeout);

it.each([false, true])("returns the exact reconcile for two merge bases (base moved during host merge: %s)",
  async duringHostMerge => {
    const f = await errand(false);
    const tip = await createCrisscross(f.git, f.base, f.head);
    await f.git("push", "origin", "HEAD");
    const approved = { ...await approval(f, await f.git("rev-parse", "HEAD")), lane: "auto" };
    expect(await f.point()).toEqual({ kind: "read", startingPoint: null });
    await f.git("push", "origin", `${tip}:refs/heads/${duringHostMerge ? "next-base" : "main"}`);

    const result = readResult(await f.cli(mergeArgv, approved,
      duringHostMerge ? { ARC_TEST_HOST_ADVANCE_BASE: tip } : undefined), 0);

    expect(result).toMatchObject({
      state: "reconcile-base",
      nextAction: "reconcile-base",
      detail: expect.stringContaining("ambiguous merge base"),
      coordinates: { observedBaseOid: tip, observedTarget: approved.approvedTarget },
      continuation: { kind: "remedy", remedy: {
        argv: ["arc", ...mergeArgv],
        stdin: { kind: "reconcile-base", request: approved, expectedBase: tip, manual: false },
      } },
    });
    expect(result).not.toHaveProperty("applicability");
    expect(await f.host.attempts()).toEqual(duringHostMerge ? [f.base] : []);
    expect(await f.host.merges()).toEqual([]);
    const remedy = result.continuation.remedy;
    const reconciled = readResult(await f.cli(remedy.argv.slice(1), remedy.stdin), 0);
    expect(reconciled).toMatchObject({
      mode: "base-merge", state: "merged", expectedBase: tip, expectedHead: approved.approvedTarget.headSha,
    });
    expect(await f.git("rev-list", "--parents", "-n", "1", "HEAD"))
      .toBe([reconciled.actualHead, approved.approvedTarget.headSha, tip].join(" "));
  }, scenarioTimeout);

it("blocks both Errand asks and the approved merge until a pending look concludes", async () => {
  const f = await errand();
  const approved = await approval(f);
  await checkReady(f, approved);
  const pending = await prepareRead(f.review, { ...reviewRequest,
    policyJudgment: additionalRead(f.head, f.prior.attemptId).policyJudgment }, "complete");
  const before = await records(f);
  const closure = { blockers: expect.arrayContaining([expect.objectContaining({
    kind: "code-read-pending", headSha: f.head,
    requestId: before.launches.at(-1)?.value.codeRead?.requestId, remedy: expect.stringContaining("arc review local attest"),
  })]) };
  await checkAsks(f, f.head, closure, true);
  await checkMergeBlocked(f, approved, closure);
  expect(await records(f)).toEqual(before);
  await attestRead(f.review, pending, "errand-pending");
  await checkAsks(f, f.head, { blockers: [] }, false);
  expect(await f.decisions()).toMatchObject({ status: "complete", records: expect.arrayContaining([
    expect.objectContaining({ value: expect.objectContaining({ choice: expect.objectContaining({ kind: "local-result-confirmed" }) }) }),
  ]) });
  await finishMerge(f, approved);
}, scenarioTimeout);

it.each(["none", "before merge", "during merge"] as const)(
  "carries a clean Errand base advance (later fixed-head deletion: %s)",
  async deletion => {
    const f = await errand();
    const approved = await approval(f);
    await checkReady(f, approved);
    const before = await records(f);
    await f.git("push", "origin", `${f.adopted}:main`);
    const advanced = await moveReviewBase(f, f.adopted);
    await checkReady(f, approved);
    expect(await records(f)).toEqual(before);
    if (deletion === "none") {
      await finishMerge(f, approved);
      return;
    }
    const duringHostMerge = deletion === "during merge";
    const tip = await moveReviewBase(f, advanced, reviewedPath, duringHostMerge ? "next-base" : "main");
    const attempts = await f.host.attempts();
    const observed = duringHostMerge ? await f.cli(mergeArgv, approved, { ARC_TEST_HOST_ADVANCE_BASE: tip }) : undefined;
    const closure = { comparison: { kind: "difference", startingHeadSha: f.head, currentHeadSha: f.head },
      blockers: [{ kind: "code-read-owed", headSha: f.head, remedy: expect.stringContaining("arc review local prepare") }] };
    const blocked = await checkMergeBlocked(f, approved, closure, observed);
    expect(blocked.coordinates.observedBaseOid).toBe(tip);
    expect(await f.host.attempts()).toEqual(duringHostMerge ? [...attempts, advanced] : attempts);
    expect(await f.git("rev-parse", "HEAD")).toBe(f.head);
    await checkAsks(f, f.head, closure, true);
    expect(await records(f)).toEqual(before);
    const prepared = await prepareRead(f.review, reviewRequest, "incremental");
    const trees = blocked.closure.comparison.trees as [string, string];
    const input = { trees, commits: [f.head, f.head], conflictedPaths: [] };
    expect(prepared.reviewerPayload.readInput).toEqual(input);
    expect(await f.git("diff", "--name-status", ...trees)).toBe(`D\t${reviewedPath}`);
    expect(await f.git("diff", ...trees, "--", reviewedPath)).toContain("-export const value = true;");
    const launch = (await f.launches()).at(-1)?.value;
    expect(launch).toMatchObject({ codeRead: { kind: "local", orderedRead: {
      input, startingPoint: { diffBaseSha: f.base, headSha: f.head },
    } } });
    await attestRead(f.review, prepared, "errand-deletion");
    expect(await f.point()).toEqual({ kind: "read", startingPoint: { diffBaseSha: f.adopted, headSha: f.head } });
    expect(await f.decisions()).toMatchObject({ status: "complete", records: expect.arrayContaining([
      expect.objectContaining({ value: expect.objectContaining({ choice: expect.objectContaining({
        kind: "local-result-confirmed", requestId: launch?.codeRead?.requestId,
      }) }) }),
    ]) });
    await checkAsks(f, f.head, { blockers: [] }, false);
    await finishMerge(f, approved);
  }, scenarioTimeout,
);

const fixedPath = "retained.ts";

async function fixErrand(f: Fixture) {
  await writeFile(join(f.cwd, fixedPath), "export const retained = false;\n");
  await f.git("commit", "-am", "Apply the verified fix");
  return f.git("rev-parse", "HEAD");
}

it.each([false, true])("carries an Errand's accepted fix through a base advance (delete accepted content: %s)", async remove => {
  const f = await errand();
  await checkReady(f, await approval(f));
  const look = await prepareRead(f.review, { ...reviewRequest, policyJudgment: additionalRead(f.head, f.prior.attemptId).policyJudgment }, "complete");
  await attestRead(f.review, look, "errand-finding", fixedPath);
  const fix = await approveScenarioFix(f, look, fixedPath, identity);
  const stop = await stopWithFix(f.review, fix.term);
  expect(stop.startingPoint).toEqual({ diffBaseSha: f.base, headSha: f.head });
  const fixedHead = await fixErrand(f);
  expect(readResult(await fix.perform(), 0)).toMatchObject({ state: "errand-advanced" });
  expect(await f.dispositions()).toMatchObject({ status: "complete", records: [{ value: {
    performance: { dispositionSetId: fix.term.dispositionSetId, producedHeadSha: fixedHead },
  } }] });
  await f.git("push", "origin", "HEAD");
  const approved = await approval(f, fixedHead);
  const before = await records(f);
  expect(before.decisions).toMatchObject({ status: "complete", records: expect.arrayContaining([
    expect.objectContaining({ reference: stop.reference, value: stop.decision }),
  ]) });
  await f.git("push", "origin", `${f.adopted}:main`);
  const advanced = await moveReviewBase(f, f.adopted);
  await checkReady(f, approved, { blockers: [], comparison: { kind: "carries" },
    acceptedStop: { kind: "holds", decisionKey: stop.reference.key,
      risk: { outcome: "accepted-risk", reason: stopReason } } });
  expect(await records(f)).toEqual(before);
  if (!remove) {
    await finishMerge(f, approved, { acceptedRisk: { outcome: "accepted-risk", reason: stopReason } });
    return;
  }
  await moveReviewBase(f, advanced, reviewedPath);
  const closure = { comparison: { kind: "difference", startingHeadSha: fixedHead, currentHeadSha: fixedHead },
    acceptedStop: { kind: "ended", decisionKey: stop.reference.key },
    blockers: expect.arrayContaining([
      expect.objectContaining({ kind: "code-read-owed", headSha: fixedHead, remedy: expect.stringContaining("arc review local prepare") }),
    ]) };
  await checkAsks(f, fixedHead, closure, true);
  await checkMergeBlocked(f, approved, closure);
  expect(await records(f)).toEqual(before);
}, scenarioTimeout);

async function chooseErrandPass(f: Fixture) {
  const target = { repository, pullRequest, headSha: f.head };
  const chosen = readResult(await f.cli(["review", "status", "--target",
    JSON.stringify({ repository, headRef: branch, headSha: f.head }), "--additional-pass",
    JSON.stringify({ target, lane: "standard", precedingProducerId: f.prior.attemptId, completedPasses: 1, nextPass: 2 }),
  ]), 0);
  expect(chosen, JSON.stringify(chosen)).toMatchObject({ routedObligation: { state: "review-required" } });
  const decisions = await f.decisions();
  if (decisions.status !== "complete") throw new Error(JSON.stringify(decisions));
  const hold = decisions.records.find(entry => entry.value.choice.kind === "held-additional-pass");
  expect(hold).toBeDefined();
  return hold?.reference.key;
}

it("keeps the Errand's complete pass held after a fix and releases it once at the current head", async () => {
  const f = await errand();
  await checkReady(f, await approval(f));
  const key = await chooseErrandPass(f);
  const fixedHead = await fixErrand(f);
  expect(fixedHead).not.toBe(f.head);
  await f.git("push", "origin", "HEAD");
  const approved = await approval(f, fixedHead);
  const before = await records(f);
  const closure = { blockers: expect.arrayContaining([expect.objectContaining({
    kind: "additional-pass-owed", headSha: fixedHead, decisionKey: key, remedy: expect.stringContaining("arc review local prepare"),
  })]) };
  await checkAsks(f, fixedHead, closure, true);
  await checkMergeBlocked(f, approved, closure);
  expect(await records(f)).toEqual(before);
  const complete = await prepareRead(f.review, reviewRequest, "complete");
  expect(complete.target.headSha).toBe(fixedHead);
  expect((await f.launches()).at(-1)?.value.codeRead).toMatchObject({ heldPass: key });
  await attestRead(f.review, complete, "errand-held-pass");
  expect(await f.point()).toEqual({ kind: "read", startingPoint: { diffBaseSha: f.base, headSha: fixedHead } });
  const released = await records(f);
  await checkAsks(f, fixedHead, { blockers: [] }, false);
  await checkAsks(f, fixedHead, { blockers: [] }, false);
  expect(await records(f)).toEqual(released);
  await finishMerge(f, approved);
}, scenarioTimeout);

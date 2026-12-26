import { writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { expect, it } from "vitest";
import { continuation, localPrepareRequest } from "../helpers/review-protocol.js";
import { attestRead, installReviewScenarioHost, readResult } from "../helpers/review-closure-e2e.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { ReviewContinuationSchema } from "../../src/scripts/review-gate/core/review-continuation.js";
import { runArcWithStdin } from "./helpers.js";
import { acceptReviewStop } from "../helpers/accept-review-stop.js";
import {
  slug, branch, claimId, repository, pullRequest, testTimeout, maxPasses, type History, hostedCheckout,
  requestResult, seedConcludedLocalRead
} from "../helpers/hosted-admission-e2e.js";

async function conflictFixture(history?: History, sources?: string, vehicle: "errand" | "awaiting-errand" = "awaiting-errand",
  fileThreshold?: number, stopBeforeConflict = false, basePath = "change.ts") {
  const fixture = await hostedCheckout(history, maxPasses, vehicle, sources, fileThreshold);
  const acceptedStop = stopBeforeConflict ? await acceptReviewStop(fixture.cwd) : undefined;
  const { git, cwd } = fixture;
  await git("switch", "--detach", fixture.baseTipSha);
  await writeFile(join(cwd, basePath), basePath === "package-lock.json" ? "{}\n"
    : history === "binary-conflict" ? "base\0" : "export const value = false;\n");
  await git("add", basePath);
  await git("commit", "-m", "Add the base version of the change");
  const expectedBase = await git("rev-parse", "HEAD");
  await git("push", "origin", "HEAD:main");
  await git("fetch", "origin", "main");
  await git("switch", branch);
  const mergeRequest = {
    schemaVersion: 1,
    identity: { slug, claimId, branch, generation: `errand-v1/${slug}/${claimId}` },
    approvedTarget: { repository, pullRequest, baseRef: "main", headRef: branch, headSha: fixture.headSha },
    lane: "reviewed",
    mergeMethod: { method: "merge", policyFingerprint: `sha256:${"d".repeat(64)}` },
  };
  return { ...fixture, expectedBase, mergeRequest, acceptedStop,
    start: (manual = true) => fixture.errandMerge({ kind: "reconcile-base", request: mergeRequest, expectedBase, manual }) };
}

async function readErrandReconcile(fixture: Awaited<ReturnType<typeof conflictFixture>>, input: unknown) {
  const requestFile = join(fixture.bin, "read-errand-reconcile.json");
  await writeFile(requestFile, JSON.stringify(input));
  return fixture.run(["errand", "merge", slug, requestFile]);
}

it.each([true, false])("names the exact new-head check after a clean dependency merge (JSON: %s)", async json => {
  const fixture = await conflictFixture(undefined, undefined, "awaiting-errand", undefined, false, "package-lock.json");
  const result = json ? await fixture.start(false) : await readErrandReconcile(fixture, {
    kind: "reconcile-base", request: fixture.mergeRequest, expectedBase: fixture.expectedBase, manual: false,
  });
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  if (json) {
    expect(JSON.parse(result.stdout)).toMatchObject({ state: "merged", nextAction: "run-quality-gates",
      dependencyChange: { status: "changed", paths: ["package-lock.json"] },
      continuation: { argv: ["arc", "check", "new-head", "--from", fixture.headSha],
        text: expect.stringContaining("Reinstall dependencies") } });
  } else {
    expect(result.stdout).toContain("Reinstall dependencies");
    expect(result.stdout).toContain(`Run: arc check new-head --from ${fixture.headSha}`);
  }
}, testTimeout);

it.each([true, false])("keeps an Errand base conflict in progress (planned conflict: %s)", async (manual) => {
  const fixture = await conflictFixture();
  const stopped = await fixture.start(manual);
  expect(stopped.exitCode, stopped.stderr || stopped.stdout).toBe(0);
  expect(JSON.parse(stopped.stdout)).toMatchObject({
    state: "conflict",
    nextAction: "stop",
    conflictedPaths: ["change.ts"],
    expectedBase: fixture.expectedBase,
    expectedHead: fixture.headSha,
    continuation: { kind: "remedy", remedy: {
      argv: ["arc", "errand", "merge", slug, "-", "--json"],
      stdin: { kind: "continue-conflict", expectedBase: fixture.expectedBase, request: fixture.mergeRequest,
        conflictedPaths: ["change.ts"] },
    } },
  });
  expect(await fixture.git("rev-parse", "MERGE_HEAD")).toBe(fixture.expectedBase);
  expect(await fixture.git("rev-parse", "HEAD")).toBe(fixture.headSha);
}, testTimeout);

async function beginConflict(fixture: Awaited<ReturnType<typeof conflictFixture>>): Promise<unknown> {
  const result = await fixture.start();
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  const stopped = JSON.parse(result.stdout);
  expect(stopped).toMatchObject({ state: "conflict", continuation: { kind: "remedy" } });
  return stopped.continuation.remedy.stdin;
}

async function commitConflictResolution(fixture: Awaited<ReturnType<typeof conflictFixture>>) {
  await writeFile(join(fixture.cwd, "change.ts"), "export const value = Boolean(process.env.VALUE);\n");
  await fixture.git("add", "change.ts");
  await fixture.git("commit", "-m", "Resolve the base conflict");
  return fixture.git("rev-parse", "HEAD");
}

it("ends the accepted stop on a hand-resolved base merge before its push", async () => {
  const fixture = await conflictFixture(undefined, "delegated-agent", "errand", undefined, true);
  const resume = await beginConflict(fixture);
  const actualHead = await commitConflictResolution(fixture);
  const result = await fixture.errandMerge(resume);
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({ state: "merged", actualHead, review: {
    kind: "local-read", acceptedStop: { kind: "ended", decisionKey: fixture.acceptedStop?.reference.key },
    input: { difference: { commits: [fixture.headSha, actualHead], conflictedPaths: ["change.ts"] } },
  } });
  expect(await fixture.git("ls-remote", "--heads", "origin", `refs/heads/${branch}`)).toBe(
    `${fixture.headSha}\trefs/heads/${branch}`);
}, testTimeout);

it("resumes an interrupted Errand reconcile at the hand-committed resolution", async () => {
  const fixture = await conflictFixture();
  const continuation = await beginConflict(fixture);
  const early = await fixture.errandMerge(continuation);
  expect(JSON.parse(early.stdout)).toMatchObject({ state: "blocked", continuation: { kind: "remedy" } });
  expect(await fixture.git("rev-parse", "HEAD")).toBe(fixture.headSha);
  const actualHead = await commitConflictResolution(fixture);
  const result = await fixture.errandMerge(continuation);
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({
    state: "merged", nextAction: "run-quality-gates", actualHead, expectedHead: fixture.headSha,
    expectedBase: fixture.expectedBase,
  });
  expect(await fixture.git("rev-list", "--parents", "-n", "1", "HEAD")).toBe(
    [actualHead, fixture.headSha, fixture.expectedBase].join(" "));
}, testTimeout);

it("replays the original conflict evidence after the resolution is staged", async () => {
  const fixture = await conflictFixture();
  const resume = await beginConflict(fixture);
  await writeFile(join(fixture.cwd, "change.ts"), "export const value = Boolean(process.env.VALUE);\n");
  await fixture.git("add", "change.ts");
  const replay = await fixture.start();
  expect(replay.exitCode, replay.stderr || replay.stdout).toBe(0);
  expect(JSON.parse(replay.stdout)).toMatchObject({ state: "conflict", conflictedPaths: ["change.ts"],
    continuation: { kind: "remedy", remedy: { stdin: resume } } });
  expect(await fixture.git("rev-parse", "MERGE_HEAD")).toBe(fixture.expectedBase);
  expect(await fixture.git("rev-parse", "HEAD")).toBe(fixture.headSha);
}, testTimeout);

it("guards an Errand reconcile replay against replacement objects", async () => {
  const fixture = await conflictFixture();
  const resume = await beginConflict(fixture);
  await fixture.git("replace", fixture.expectedBase, fixture.headSha);
  const refusal = await fixture.start();
  expect(refusal.exitCode, refusal.stdout + refusal.stderr).toBe(1);
  expect(refusal.stdout).toContain("git replace -d");
  await fixture.git("replace", "-d", fixture.expectedBase);

  const replay = await fixture.start();
  expect(replay.exitCode, replay.stderr || replay.stdout).toBe(0);
  expect(JSON.parse(replay.stdout)).toMatchObject({ state: "conflict", continuation: { remedy: { stdin: resume } } });
  expect(await fixture.git("rev-parse", "MERGE_HEAD")).toBe(fixture.expectedBase);
}, testTimeout);

it("refuses a resolution with the wrong parents and resumes once it is repaired", async () => {
  const fixture = await conflictFixture();
  const continuation = await beginConflict(fixture);
  await fixture.git("merge", "--abort");
  await fixture.git("commit", "--allow-empty", "-m", "An ordinary commit cannot resolve the merge");
  const wrongHead = await fixture.git("rev-parse", "HEAD");
  const refused = await fixture.errandMerge(continuation);
  expect(refused.exitCode).toBe(1);
  expect(JSON.parse(refused.stdout)).toMatchObject({
    state: "blocked", actualHead: wrongHead,
    detail: expect.stringContaining("parents"),
    continuation: { kind: "remedy", remedy: { stdin: continuation } },
  });
  expect(await fixture.git("rev-parse", "HEAD")).toBe(wrongHead);
  await fixture.git("reset", "--keep", fixture.headSha);
  await beginConflict(fixture);
  const actualHead = await commitConflictResolution(fixture);
  const resumed = await fixture.errandMerge(continuation);
  expect(JSON.parse(resumed.stdout)).toMatchObject({ state: "merged", actualHead,
    overlappingReconcile: { status: "unavailable", reason: expect.stringContaining("conflict"),
      endpoints: { base: fixture.expectedBase, head: fixture.headSha, mergedHead: actualHead } },
    approvalAskedAgain: { status: "observed", value: 1, changed: ["head"] } });
}, testTimeout);

it("compares the committed resolution and supplies its conflicted paths before any push", async () => {
  const fixture = await conflictFixture(undefined, "delegated-agent, codex-pr");
  await seedConcludedLocalRead(fixture);
  const resume = await beginConflict(fixture);
  const actualHead = await commitConflictResolution(fixture);
  const result = await fixture.errandMerge(resume);
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  const resumed = JSON.parse(result.stdout);
  expect(resumed).toMatchObject({
    actualHead, conflictedPaths: ["change.ts"], qualityGate: ["arc", "check", "new-head", "--from", fixture.headSha],
    continuation: { argv: ["arc", "check", "new-head", "--from", fixture.headSha] },
    review: { kind: "local-read", source: "delegated-agent", input: {
      wholeChange: [fixture.expectedBase, actualHead],
      difference: { commits: [fixture.headSha, actualHead], conflictedPaths: ["change.ts"],
        trees: [expect.stringMatching(/^[a-f0-9]{40}$/u), await fixture.git("rev-parse", "HEAD^{tree}")] },
    } },
  });
  expect(await fixture.git("ls-remote", "--heads", "origin", `refs/heads/${branch}`)).toBe(
    `${fixture.headSha}\trefs/heads/${branch}`);
  const reading = await readErrandReconcile(fixture, resume);
  expect(reading.stdout).toContain(`Run: arc check new-head --from ${fixture.headSha}`);
  expect(reading.stdout).toContain("| arc review local prepare -");
  const prepare = resumed.review.continuation;
  expect(prepare).toMatchObject({ argv: ["arc", "review", "local", "prepare", "-"], stdin: { schemaVersion: 1 },
    supply: expect.arrayContaining([{ path: ["evaluatorIdentity"], detail: expect.any(String) },
      { path: ["routingFacts"], detail: expect.any(String) }]) });
  const { evaluatorIdentity, routingFacts } = localPrepareRequest();
  const prepareInput = { ...prepare.stdin, evaluatorIdentity, routingFacts };
  const prepared = await fixture.review(prepare.argv.slice(2, -1), prepareInput);
  expect(prepared.exitCode, prepared.stderr || prepared.stdout).toBe(0);
  const local = JSON.parse(prepared.stdout);
  expect(local).toMatchObject({ state: "coverage-required", nextAction: "select-coverage", payload: { coverageSelectionAction: {
    choices: expect.arrayContaining([{ requestedCoverage: "complete" }]), target: { headSha: actualHead },
  } } });
  const selected = await fixture.review(prepare.argv.slice(2, -1), { ...prepareInput, coverageAdmission: { requestedCoverage: "complete" } });
  expect(selected.exitCode, selected.stderr || selected.stdout).toBe(0);
  const ready = JSON.parse(selected.stdout);
  expect(ready).toMatchObject({ state: "ready", nextAction: "launch-review", payload: {
    target: { headSha: actualHead }, reviewerPayload: { readInput: resumed.review.input },
  } });
  await fixture.cancelLocal({ schemaVersion: 1, ...continuation(ready.payload) });
}, testTimeout);

it("orders no read when the resolution lands the earlier reviewed change unchanged", async () => {
  const fixture = await conflictFixture("base-advances-cleanly");
  if (fixture.olderTarget === undefined) throw new Error("Missing earlier local target");
  await seedConcludedLocalRead(fixture, { target: fixture.olderTarget });
  const continuation = await beginConflict(fixture);
  await fixture.git("checkout", "--theirs", "change.ts");
  await fixture.git("add", "change.ts");
  await fixture.git("rm", "follow-up.ts");
  await fixture.git("commit", "-m", "Keep the reviewed change and accept the base version");
  const result = await fixture.errandMerge(continuation);
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({
    state: "merged", conflictedPaths: ["change.ts"], review: { kind: "not-required", reason: "carries" },
  });
  expect(await fixture.dispatches()).toBe("");
}, testTimeout);

it("reads a binary conflict without a difference hunk before retrying the push and landing", async () => {
  const fixture = await conflictFixture("binary-conflict", "delegated-agent", "errand");
  await fixture.watchCandidate();
  await seedConcludedLocalRead(fixture);
  const resume = await beginConflict(fixture);
  const { git } = fixture;
  await git("checkout", "--theirs", "change.ts");
  await git("add", "change.ts");
  await git("commit", "-m", "Keep the base's binary content");
  const headSha = await git("rev-parse", "HEAD");
  const tree = await git("rev-parse", "HEAD^{tree}");
  const result = await fixture.errandMerge(resume);
  const resumed = readResult(result, 0);
  const input = { wholeChange: [fixture.expectedBase, headSha], difference: {
    trees: [tree, tree], commits: [fixture.headSha, headSha], conflictedPaths: ["change.ts"],
  } };
  expect(resumed).toMatchObject({ review: { kind: "local-read", input } });
  expect(await git("diff", "--name-only", ...input.difference.trees)).toBe("");
  const request = { schemaVersion: 1, lane: "standard", errandAct: "push",
    target: { repository, pullRequest, headSha }, completedPasses: 0, attempts: [],
    standardReview: { obligation: "required", reasons: ["sensitive-change-set"], count: 1, retrigger: "full-final",
      rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest },
  };
  const blocked = readResult(await fixture.resolve(request), 0);
  expect(blocked).toMatchObject({ state: "closure-open", closure: { blockers: [{ kind: "code-read-owed" }] },
    continuation: { argv: ["arc", "review", "resolve", "-"], stdin: request } });
  const prepared = readResult(await fixture.prepareLocal({ coverageAdmission: { requestedCoverage: "complete" } }), 0);
  expect(prepared).toMatchObject({ state: "ready", payload: { reviewerPayload: { readInput: input } } });
  const launch = (await fixture.launches()).at(-1)?.value;
  expect(launch).toMatchObject({ codeRead: { kind: "local", orderedRead: { input } } });
  await attestRead((_args, value) => fixture.attestLocal(value), prepared.payload, "errand-hand-resolution");
  expect(await fixture.outcomes.read(prepared.payload.operationId)).toMatchObject({
    value: { outcome: "clean", target: { headSha } },
  });
  expect(await git("ls-remote", "--heads", "origin", `refs/heads/${branch}`)).toBe(`${fixture.headSha}\trefs/heads/${branch}`);
  expect(readResult(await fixture.resolve(blocked.continuation.stdin), 0)).toMatchObject({
    state: "act-ready", nextAction: "push", closure: { blockers: [], creditedLook: { producerId: prepared.payload.operationId, headSha } },
  });
  await git("push", "origin", "HEAD");
  const host = await installReviewScenarioHost({ directory: `${fixture.origin}-merge-host`,
    origin: fixture.origin, repository, branch, pull: pullRequest });
  await host.open();
  const method = readResult(await fixture.run(["review", "merge-method", "resolve"], host.env), 0);
  const approved = { ...fixture.mergeRequest, approvedTarget: { ...fixture.mergeRequest.approvedTarget, headSha },
    mergeMethod: { method: method.method, policyFingerprint: method.policyFingerprint } };
  const landed = readResult(await fixture.errandMerge(approved, host.env), 0);
  expect(landed, JSON.stringify(landed)).toMatchObject({ state: "merged" });
  expect(await host.merges()).toHaveLength(1);
}, testTimeout);

it("crosses the chunk threshold when a conflict-only path joins the tree difference", async () => {
  const fixture = await conflictFixture("binary-conflict", "delegated-agent", "awaiting-errand", 2);
  await seedConcludedLocalRead(fixture);
  await beginConflict(fixture);
  const { git } = fixture;
  await git("checkout", "--theirs", "change.ts");
  await writeFile(join(fixture.cwd, "follow-up.ts"), "export const resolved = true;\n");
  await git("add", "change.ts", "follow-up.ts");
  await git("commit", "-m", "Keep the base's binary content and add the follow-up");
  const target = { kind: "change-set", baseRef: "main", diffBaseSha: fixture.expectedBase, headSha: await git("rev-parse", "HEAD") };
  const result = await fixture.sizeReview({ schemaVersion: 1, target });
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  const sizing = JSON.parse(result.stdout);
  expect(sizing).toMatchObject({ state: "consider-chunks", payload: {
    metrics: { files: 2, lines: 1 }, tripped: ["files"], coveragePaths: ["change.ts", "follow-up.ts"],
  } });
  const prepared = await fixture.prepareLocal();
  expect(prepared.exitCode, prepared.stdout + prepared.stderr).toBe(0);
  expect(JSON.parse(prepared.stdout)).toMatchObject({ state: "coverage-required", payload: {
    nextPassFacts: { rangeSize: {
      target: { kind: "known", metrics: { files: 2, lines: 1 } },
      fix: { kind: "known", metrics: { files: 2, lines: 1 } },
    }, coveragePaths: ["change.ts", "follow-up.ts"] },
  } });
  const request = { schemaVersion: 1, target, scopeSelection: { mode: "chunked", target,
    reviewDifference: sizing.payload.reviewDifference } };
  expect(JSON.parse((await fixture.sizeReview(request)).stdout)).toMatchObject({ state: "scope-selected" });
  const adopted = await git("commit-tree", "HEAD^{tree}", "-p", fixture.expectedBase, "-m", "Adopt the follow-up on base");
  await git("push", "origin", `${adopted}:main`);
  await git("fetch", "origin", "main");
  const stale = await fixture.sizeReview(request);
  expect(stale.exitCode).toBe(1);
  expect(JSON.parse(stale.stdout)).toMatchObject({
    error: { code: "invalid-input", message: expect.stringContaining("no longer matches the current review difference") },
  });
}, testTimeout);

it("blocks a push when a later base conflicts and retries once the resolution lands cleanly", async () => {
  const fixture = await conflictFixture();
  const { git, cwd } = fixture;
  const resume = await beginConflict(fixture);
  const actualHead = await commitConflictResolution(fixture);
  await git("switch", "--detach", fixture.expectedBase);
  await writeFile(join(cwd, "change.ts"), "export const value = null;\n");
  await git("commit", "-am", "Advance the base across the resolution");
  const interferingBase = await git("rev-parse", "HEAD");
  await git("push", "origin", "HEAD:main");
  await git("switch", branch);
  const refused = await fixture.errandMerge(resume);
  expect(JSON.parse(refused.stdout)).toMatchObject({ state: "blocked",
    detail: expect.stringContaining("conflicts with the observed base"),
    continuation: { kind: "remedy", remedy: { stdin: resume } },
  });
  expect(await git("rev-parse", "HEAD")).toBe(actualHead);
  await git("switch", "--detach", interferingBase);
  await git("revert", "--no-edit", interferingBase);
  const repairedBase = await git("rev-parse", "HEAD");
  await git("push", "origin", "HEAD:main");
  await git("switch", branch);
  const recovered = await fixture.errandMerge(resume);
  expect(JSON.parse(recovered.stdout)).toMatchObject({ state: "merged", observedBase: repairedBase,
    actualHead, review: { kind: "push-for-hosted" },
  });
}, testTimeout);

async function pushConflictForHostedReview(fixture: Awaited<ReturnType<typeof conflictFixture>>, localUnavailable = false) {
  const started = await fixture.start();
  expect(started.exitCode, started.stderr || started.stdout).toBe(0);
  const command = ReviewContinuationSchema.parse(JSON.parse(started.stdout).continuation.remedy);
  expect(command.argv[0]).toBe("arc");
  const supply = command.supply?.find(member => member.path.join(".") === "localCodeReaderUnavailable");
  expect(supply?.detail).toContain("optional");
  const additions = localUnavailable && supply !== undefined ? { [supply.path.join(".")]: true } : {};
  const invoke = (printed: typeof command, input: unknown = printed.stdin) =>
    runArcWithStdin(printed.argv.slice(1), fixture.cwd, JSON.stringify(input),
      { env: { PATH: `${fixture.bin}${delimiter}${process.env.PATH}` } });
  const actualHead = await commitConflictResolution(fixture);
  const result = await invoke(command, { ...command.stdin as object, ...additions });
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  const planned = JSON.parse(result.stdout);
  expect(planned).toMatchObject({ actualHead, review: {
    kind: "push-for-hosted", push: { requiresApproval: true, argv: ["git", "push", "origin",
      `${actualHead}:refs/heads/${branch}`] }, continuation: { stdin: { kind: "after-conflict-push" } },
  } });
  const reentry = ReviewContinuationSchema.parse(planned.review.continuation);
  const waiting = await invoke(reentry);
  expect(JSON.parse(waiting.stdout)).toMatchObject({ state: "blocked", detail: expect.stringContaining("published") });
  expect(await fixture.dispatches()).toBe("");
  expect(await fixture.git("ls-remote", "--heads", "origin", `refs/heads/${branch}`)).toBe(
    `${fixture.headSha}\trefs/heads/${branch}`);
  await fixture.git(...(planned.review.push.argv as string[]).slice(1));
  await fixture.reportHead(actualHead, fixture.expectedBase);
  return { actualHead, result: await invoke(reentry) };
}

it.each([false, true])("routes the conflict through manual push approval to an admitted complete hosted pass (local configured but unavailable: %s)", async (localUnavailable) => {
  const fixture = await conflictFixture(undefined, localUnavailable ? "delegated-agent, codex-pr" : undefined, "errand");
  const { actualHead, result } = await pushConflictForHostedReview(fixture, localUnavailable);
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  const { review } = JSON.parse(result.stdout);
  expect(review).toMatchObject({ kind: "hosted-request", continuation: {
    argv: ["arc", "review", "hosted", "request", "-"],
    stdin: { provider: "codex-pr", coverage: "complete", target: { headSha: actualHead } },
  } });
  const requested = requestResult(await fixture.requestHosted(review.continuation.stdin));
  expect(await fixture.dispatches()).toBe("request");
  await fixture.deliverReceipt({}, actualHead, fixture.expectedBase);
  const received = await fixture.awaitReview(requested.action);
  expect(JSON.parse(received.stdout)).toMatchObject({ state: "clean", completion: {
    kind: "starting-point", startingPoint: { diffBaseSha: fixture.expectedBase, headSha: actualHead },
  } });
}, testTimeout);

it("offers an accepted stop when hosted admission cannot cover the conflict", async () => {
  const fixture = await conflictFixture(undefined, undefined, "errand");
  await seedConcludedLocalRead(fixture);
  const priorClaims = await fixture.claims();
  const { actualHead, result } = await pushConflictForHostedReview(fixture);
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({ actualHead, conflictedPaths: ["change.ts"],
    review: { kind: "accepted-stop", reason: "earlier-coverage-changed" },
  });
  expect(await fixture.dispatches()).toBe("");
  expect(await fixture.claims()).toEqual(priorClaims);
}, testTimeout);

it("offers an accepted stop when the retained Errand cannot enter hosted admission", async () => {
  const fixture = await conflictFixture();
  const { actualHead, result } = await pushConflictForHostedReview(fixture);
  expect(result.exitCode, result.stderr || result.stdout).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({ actualHead,
    review: { kind: "accepted-stop", reason: "hosted-errand-unavailable" },
  });
  expect(await fixture.dispatches()).toBe("");
}, testTimeout);

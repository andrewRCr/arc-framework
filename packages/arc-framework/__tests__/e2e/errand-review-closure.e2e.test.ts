/** exercise review closure at the full Errand's push ask, merge ask and merge */
import { existsSync } from "node:fs";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { HEAD_CHECKS_UNREPORTED_NOTE as unreported } from "../../src/scripts/review-gate/checks-await.js";
import { nativeReviewInFlightRecordPrefix } from "../../src/scripts/review-gate/hosts/local/in-flight-state-store.js";
import { terminalFlightLocation } from "../../src/scripts/review-gate/runtime/terminal-review-records.js";
import { branch, createCrisscross, identity, pullRequest, repository, slug } from "../helpers/hosted-admission-e2e.js";
import { mergeAfterLock } from "../helpers/approved-errand.js";
import { makeGitExec } from "../helpers/integration.js";
import { additionalRead, attestRead, moveReviewBase, prepareRead, readResult, revertAdoptedReview, saveDuringHostMerge }
  from "../helpers/review-closure-e2e.js";
import { launchSizing } from "../helpers/review-protocol.js";
import { scenarioTimeout, adoptionTimeout, reviewedPath, reviewRequest, standardReview, resolveArgv, mergeArgv, errand, type Fixture,
  records, approval, merge, checkAsks, checkMergeBlocked, checkReady, finishMerge, reviewErrandHead, completeErrandHostedPass }
  from "../helpers/errand-review-closure-e2e.js";
import { runArc } from "./helpers.js";

it.each([false, true])("merges without an earlier look after disjoint base movement (during host merge: %s)",
  async duringHostMerge => {
    const f = await errand(false, undefined, undefined, false, 8, { reviewOff: true });
    const approved = await approval(f);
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
    // the merge closes the landed generation, which proves its checkout still held the approved head before removing it
    const { close } = await finishMerge(f, approved, { close: { state: "closed", outcome: "applied" } });
    expect(await f.host.attempts()).toEqual(duringHostMerge ? [f.base, tip] : [tip]);
    // Windows keeps a folder another program holds, and only then does the close say how to remove it
    const kept = existsSync(f.cwd);
    if (process.platform !== "win32") expect(kept).toBe(false);
    if (kept) expect(close.notice).toContain("Windows left its folder");
    else expect(close).not.toHaveProperty("notice");
  }, scenarioTimeout);

const closeArgv = ({ identity: landed }: Awaited<ReturnType<typeof approval>>) =>
  ["arc", "errand", "close", slug, "--confirm-foreign-generation", landed.generation, "--json"];

it("passes on what the close it ran left behind", async () => {
  const f = await errand(false, undefined, undefined, false, 8, { reviewOff: true });
  const approved = await approval(f);
  if (f.owner.type !== "work-item" || f.owner.uid === undefined) throw new Error("Expected the Errand's UID");
  const records = join(f.primary, ".git", "arc", terminalFlightLocation.root, terminalFlightLocation.namespace);
  await mkdir(records, { recursive: true });
  await writeFile(join(records, `${nativeReviewInFlightRecordPrefix(f.owner.uid)}damaged.json`), "{");
  const { close } = await finishMerge(f, approved, { close: { state: "closed", outcome: "applied" } });
  expect(close.notice).toContain(`Review cleanup left 1 clone-local review record(s) for ${slug}`);
}, scenarioTimeout);

it("ends an Errand's approval while the target branch forbids its method, and merges on it once that is undone", async () => {
  const f = await errand(false, undefined, undefined, false, 8, { reviewOff: true });
  const approved = await approval(f);
  const result = readResult(await f.cli(mergeArgv, approved, { ARC_TEST_BRANCH_LINEAR_HISTORY: "1" }), 0);
  expect(result, JSON.stringify(result)).toMatchObject({ state: "invalidated", nextAction: "request-approval", reason: "merge-method-moved",
    continuation: { kind: "remedy", remedy: { argv: ["arc", "review", "merge-method", "resolve", "--base", "main"] } },
    approvalAskedAgain: { value: 1, changed: ["method"] } });
  expect(await f.host.merges()).toEqual([]);
  expect(await finishMerge(f, approved)).toMatchObject({ approvalAskedAgain: { value: 0 } });
}, scenarioTimeout);

it("merges on the same request after a lock the host would not put back, by the commands it prints", async () => {
  const f = await errand(false, undefined, undefined, false, 8, { reviewOff: true, extra: "merge.lock: draft\n" });
  const approved = await approval(f);
  await f.host.hold({ pull: { draft: true } }, { pull: { mergeable_state: "blocked" }, reviewRequired: true });
  const leftOff = readResult(await f.cli(mergeArgv, approved, { ARC_TEST_HOST_REFUSE_HOLD: "1" }), 1);
  expect(leftOff, JSON.stringify(leftOff)).toMatchObject({ state: "operation-failed", nextAction: "retry", reason: "lock-operation-failed",
    detail: expect.stringMatching(/^The pull request may still be unlocked\..*A review is required\./u), approvalAskedAgain: { value: 0 },
    continuation: { kind: "remedy", remedy: { argv: ["arc", "merge", "lock", "hold", "-"], stdin: { target: { repository, pullRequest, headSha: f.head } } } } });
  expect(await f.host.attempts()).toEqual([]);

  await f.host.hold({});
  const { argv, stdin, text } = leftOff.continuation.remedy;
  expect(readResult(await f.cli(argv.slice(1), stdin), 0)).toMatchObject({ state: "held", payload: { headSha: f.head } });
  const afterLock = mergeAfterLock(text);
  expect(afterLock).toEqual({ argv: ["arc", ...mergeArgv].join(" "), stdin: approved });
  expect(readResult(await f.cli(afterLock.argv.split(" ").slice(1), afterLock.stdin), 0)).toMatchObject({ state: "merged", approvalAskedAgain: { value: 0 } });
  expect(await f.host.merges()).toHaveLength(1);
}, scenarioTimeout);

it("reports the landing and closes the Errand when another session saves during the merge", async () => {
  const f = await errand(false, undefined, undefined, false, 8, { reviewOff: true });
  const approved = await approval(f);
  const save = await saveDuringHostMerge(f.primary, identity);
  const merged = readResult(await f.cli(mergeArgv, approved, save.env), 0);
  expect(merged, JSON.stringify(merged)).toMatchObject({ state: "merged", nextAction: "complete", close: { state: "closed", outcome: "applied" } });
  expect(await f.host.merges()).toHaveLength(1);
  expect(await save.landed()).toBe(true);
}, scenarioTimeout);

it("finishes a stopped close with the command its landing prints", async () => {
  const f = await errand(false, undefined, undefined, false, 8, { reviewOff: true });
  const approved = await approval(f);
  const unsaved = join(f.cwd, "unsaved.ts");
  await writeFile(unsaved, "export const unsaved = true;\n");
  const stopped = await finishMerge(f, approved, { nextAction: "retry", close: { state: "blocked" },
    continuation: { argv: closeArgv(approved) } });
  await rm(unsaved);
  const closed = readResult(await f.cli(stopped.continuation.argv.slice(1)), 0);
  expect(closed, JSON.stringify(closed)).toMatchObject({ outcome: "applied", operation: "errand-close" });
  expect(await f.host.merges()).toHaveLength(1);
}, scenarioTimeout);

it("finishes from the primary checkout a close that stopped after removing the Errand's own", async () => {
  const f = await errand(false, undefined, undefined, false, 8, { reviewOff: true });
  const approved = await approval(f);
  // the branch is the last thing the close removes, so holding its ref stops the close once the checkout is gone
  const held = join(f.primary, ".git", "refs", "heads", `${branch}.lock`);
  await writeFile(held, "");
  const stopped = await finishMerge(f, approved, { nextAction: "retry",
    close: { state: "blocked", detail: expect.stringContaining("cannot lock ref") }, continuation: { argv: closeArgv(approved) } });
  const git = makeGitExec(f.primary);
  const { stdout: checkouts } = await git("git", ["worktree", "list", "--porcelain"], { cwd: f.primary });
  expect(checkouts.match(/^worktree /gmu)).toHaveLength(1);
  // Windows keeps a folder another program holds, and the stop then says how to remove it
  const kept = existsSync(f.cwd);
  if (process.platform !== "win32") expect(kept).toBe(false);
  if (kept) expect(stopped.close.detail).toContain("Windows left its folder");
  await rm(held);
  await git("git", ["pull", "--ff-only", "origin", "main"], { cwd: f.primary });
  const closed = readResult(await runArc(stopped.continuation.argv.slice(1), f.primary, { timeout: 25_000, env: f.host.env }), 0);
  expect(closed, JSON.stringify(closed)).toMatchObject({ outcome: "applied", operation: "errand-close" });
  expect(await f.host.merges()).toHaveLength(1);
}, scenarioTimeout);

/** read what review status names next for the Errand at one head */
async function statusAt(f: Fixture, headSha: string) {
  return readResult(await f.cli(["review", "status", "--target", JSON.stringify({ repository, headRef: branch, headSha }), "--json"]), 0);
}

/** read the Errand's merge ask and its waiter at one head, as the session does before and after approval */
async function checksAtAsk(f: Fixture, headSha: string) {
  const status = await statusAt(f, headSha);
  const waited = readResult(await f.cli(["review", "checks", "await", "--repository", repository,
    "--pull-request", String(pullRequest), "--head-sha", headSha, "--json"]), 0);
  return { status: { requiredChecks: status.requiredChecks, requiredChecksDetail: status.requiredChecksDetail }, waited };
}

/** wait for the host to settle one approved merge, as a session does while a run is still going */
const awaitForMerge = async (f: Fixture) => readResult(await f.cli(["review", "checks", "await", "--repository", repository,
  "--pull-request", String(pullRequest), "--head-sha", f.head, "--for-merge", "--json"]), 0);

it.each([
  ["no run reports", "lands"], ["a failed run holds the approved merge until it passes", "fails"], ["a moved head needs a fresh ask", "moves"],
] as const)("merges an Errand head with no required status check where %s", async (_label, outcome) => {
  const f = await errand(false, undefined, undefined, false, 8, {
    reviewOff: true, extra: "review.checks_await_initial_poll_interval_seconds: 1\n",
  });
  await f.host.reportRuns([]);
  let approved = await approval(f);
  expect(await checksAtAsk(f, f.head)).toEqual({ status: { requiredChecks: "unreported", requiredChecksDetail: unreported },
    waited: { schemaVersion: 1, mode: "review-checks-await", repository, pullRequest, headSha: f.head,
      state: "unreported", nextAction: "complete", checks: [], detail: unreported } });
  if (outcome === "fails") {
    await f.host.reportRuns([{ conclusion: "failure" }]);
    expect(await awaitForMerge(f)).toMatchObject({ state: "failed", nextAction: "stop" });
    const held = readResult(await merge(f, approved), 0);
    expect(held, JSON.stringify(held)).toMatchObject({ state: "host-rules-unmet", nextAction: "retry", reason: "checks-failed", verdict: "allowed",
      findings: [{ kind: "check-failed", check: { name: "CI", witness: { runId: 151 } } }], approvalAskedAgain: { value: 0 },
      continuation: { kind: "remedy", remedy: { argv: ["arc", ...mergeArgv], stdin: approved, text: expect.stringContaining("CI failed in run 151, attempt 1.") } } });
    expect(await f.host.attempts()).toEqual([]);
    await f.host.reportRuns([{ conclusion: "success", run_attempt: 2 }]);
    expect(await awaitForMerge(f)).toMatchObject({ state: "settled", verdict: "allowed" });
    expect(await checksAtAsk(f, f.head)).toMatchObject({ status: { requiredChecks: "green" },
      waited: { state: "green", checks: [{ witness: { headSha: f.head, runId: 151 } }] } });
  }
  if (outcome === "moves") {
    await writeFile(join(f.cwd, "moved.ts"), "export const moved = true;\n");
    await f.git("add", "moved.ts");
    await f.git("commit", "-m", "Move the approved head");
    await f.git("push", "origin", "HEAD");
    const stopped = readResult(await merge(f, approved), 0);
    expect(stopped, JSON.stringify(stopped)).toMatchObject({ state: "invalidated", nextAction: "request-approval", reason: "target-moved",
      continuation: { kind: "terminal-explanation", terminalExplanation: expect.stringContaining("fresh approval") } });
    expect(await f.host.merges()).toEqual([]);
    const head = await f.git("rev-parse", "HEAD");
    approved = await approval(f, head);
    expect(await checksAtAsk(f, head)).toMatchObject({ status: { requiredChecks: "unreported", requiredChecksDetail: unreported },
      waited: { state: "unreported" } });
  }
  await finishMerge(f, approved);
}, scenarioTimeout);

it.each([false, true])("returns the exact reconcile for two merge bases (base moved during host merge: %s)",
  async duringHostMerge => {
    const f = await errand(false, undefined, undefined, false, 8, { reviewOff: true });
    const tip = await createCrisscross(f.git, f.base, f.head);
    await f.git("push", "origin", "HEAD");
    const approved = await approval(f, await f.git("rev-parse", "HEAD"));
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
        stdin: { kind: "reconcile-base", request: approved, expectedBase: tip, manual: false,
          plan: { rule: "ambiguous-merge-base", movement: "unknown" } },
      } },
    });
    expect(result).not.toHaveProperty("applicability");
    expect(await f.host.attempts()).toEqual(duringHostMerge ? [f.base] : []);
    expect(await f.host.merges()).toEqual([]);
    const remedy = result.continuation.remedy;
    const reconciled = readResult(await f.cli(remedy.argv.slice(1), remedy.stdin), 0);
    expect(reconciled).toMatchObject({
      mode: "base-merge", state: "merged", expectedBase: tip, expectedHead: approved.approvedTarget.headSha,
      overlappingReconcile: { producer: "arc errand merge", status: "observed", value: 0,
        plan: { rule: "ambiguous-merge-base", movement: "unknown" },
        endpoints: { base: tip, head: approved.approvedTarget.headSha, mergedHead: reconciled.actualHead } },
      approvalAskedAgain: { producer: "arc errand merge", status: "observed", value: 1, changed: ["head"] },
    });
    expect(await f.git("rev-list", "--parents", "-n", "1", "HEAD"))
      .toBe([reconciled.actualHead, approved.approvedTarget.headSha, tip].join(" "));
  }, scenarioTimeout);

it.each([false, true])("requires the configured reads for Errand acts even with an exempt request (review off: %s)",
  async reviewOff => {
    const f = await errand(false, undefined, undefined, false, 8, { reviewOff });
    const blockers = [{ kind: "code-read-owed", headSha: f.head }];
    for (const errandAct of ["push", "merge"]) {
      const result = readResult(await f.cli([...resolveArgv, "--json"], {
        schemaVersion: 1, errandAct, lane: "standard", frontlineActive: false,
        standardReview: { ...standardReview, obligation: "exempt" }, completedPasses: 0, attempts: [],
        target: { repository, pullRequest, headSha: f.head },
      }), 0);
      expect.soft(result, JSON.stringify(result)).toMatchObject(reviewOff
        ? { state: "act-ready", errandAct, closure: { blockers: [] }, reviewTerms: { reads: { code: false } } }
        : { state: "closure-open", errandAct, closure: { blockers }, reviewTerms: { reads: { code: true } } });
    }
    if (!reviewOff) await checkMergeBlocked(f, await approval(f), { blockers });
  }, scenarioTimeout);

it("blocks both Errand asks and the approved merge until a pending look concludes, and names it in status", async () => {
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
  // status names the step the merge just did
  expect(await statusAt(f, f.head)).toMatchObject({ state: "blocked", nextAction: "stop", reason: "review-look-open",
    routedObligation: { openLook: { kind: "code-read-pending", headSha: f.head } } });
  expect(await records(f)).toEqual(before);
  await attestRead(f.review, pending, "errand-pending");
  await checkAsks(f, f.head, { blockers: [] }, false);
  expect(await statusAt(f, f.head)).not.toHaveProperty("routedObligation.openLook");
  expect(await f.decisions()).toMatchObject({ status: "complete", records: expect.arrayContaining([
    expect.objectContaining({ value: expect.objectContaining({ choice: expect.objectContaining({ kind: "local-result-confirmed" }) }) }),
  ]) });
  await finishMerge(f, approved);
}, scenarioTimeout);

/** start a review of the Errand's current head that has not returned */
async function startReview(f: Fixture) {
  const headSha = await f.git("rev-parse", "HEAD");
  const sizing = readResult(await f.review(["changeset", "resolve"], { schemaVersion: 1, forLaunch: true,
    target: { kind: "change-set", baseRef: "main", diffBaseSha: f.base, headSha } }), 0);
  return prepareRead(f.review, { ...reviewRequest, launch: { schemaVersion: 1, ...launchSizing(sizing), purpose: "follow-up", marks: [] } }, "complete");
}

async function moveHead(f: Fixture) {
  await f.git("mv", "retained.ts", "renamed.ts");
  await f.git("commit", "-m", "Rename the separate contribution");
  await f.git("push", "origin", "HEAD");
  return f.git("rev-parse", "HEAD");
}

async function acceptStop(f: Fixture) {
  const offer = readResult(await f.review(["stop", "--json"], { schemaVersion: 1, action: "offer" }), 0);
  return readResult(await f.review(["stop", "--json"], { schemaVersion: 1, action: "accept", offerReference: offer.payload.offerReference,
    judgment: { mode: "owner-accepted", covers: "The remaining review.", reason: "Proceed with the accepted change." } }), 0);
}

it("names a review already running at a head past the accepted stop", async () => {
  const f = await errand(false), stop = await acceptStop(f);
  const headSha = await moveHead(f);
  expect(await statusAt(f, headSha)).toMatchObject({ state: "review-required",
    routedObligation: { acceptedStop: { kind: "ended", decisionKey: stop.payload.reference.key } } });
  await startReview(f);
  await checkAsks(f, headSha, { blockers: expect.arrayContaining([expect.objectContaining({ kind: "code-read-pending", headSha })]) }, true);
  expect(await statusAt(f, headSha)).toMatchObject({ state: "blocked", nextAction: "stop", reason: "review-look-open",
    routedObligation: { openLook: { kind: "code-read-pending", headSha } } });
}, scenarioTimeout);

it.each(["the Owner accepted a stop", "review is off"])("counts out a review still running at an earlier head, as the merge does, where %s", async which => {
  const f = await errand(false);
  await startReview(f);
  if (which === "review is off") {
    const config = join(f.cwd, ".arc", "system", "arc-config.yml");
    await writeFile(config, (await readFile(config, "utf8")).replace(/^review\.standard_sources:.*$/mu, "review.standard_sources: []"));
    await f.git("add", ".");
  }
  const headSha = await moveHead(f);
  if (which !== "review is off") await acceptStop(f);
  const before = await f.operations(), status = await statusAt(f, headSha);
  expect(status, JSON.stringify(status)).toMatchObject({ routedObligation: { state: "settled" } });
  expect(await f.operations()).toEqual(before);
  await checkAsks(f, headSha, { blockers: [] }, false);
}, scenarioTimeout);

it("asks for a new review once the head has moved past one still running, and leaves that one running", async () => {
  const f = await errand(false);
  await startReview(f);
  const headSha = await moveHead(f), before = await f.operations();
  const status = await statusAt(f, headSha);
  expect(status, JSON.stringify(status)).toMatchObject({ state: "review-required" });
  expect(status).not.toHaveProperty("routedObligation.openLook");
  expect(await f.operations()).toEqual(before);
}, scenarioTimeout);

it.each([
  { deletion: "none", history: "absent" }, { deletion: "none", history: "retained" },
  { deletion: "before merge", history: "absent", incremental: true },
  { deletion: "before merge", history: "absent" }, { deletion: "during merge", history: "absent" },
] as const)(
  "carries a clean Errand base advance (fixed-head deletion: $deletion, Candidate history: $history)",
  async ({ deletion, history, ...routing }) => {
    const f = await errand(false, history, undefined, "incremental" in routing);
    const candidate = await f.candidate();
    expect(candidate).toMatchObject(history === "retained" ? { status: "ok" } : { status: "refused", refusal: { code: "not-found" } });
    const prepared = await reviewErrandHead(f);
    if (history === "retained") await completeErrandHostedPass(f, prepared.operationId);
    const approved = await approval(f);
    await checkReady(f, approved);
    const before = await records(f);
    await f.git("push", "origin", `${f.adopted}:main`);
    const advanced = await moveReviewBase(f, f.adopted);
    await checkReady(f, approved);
    expect(await records(f)).toEqual(before);
    if (deletion === "none") {
      await finishMerge(f, approved);
      const after = await f.candidate();
      if (candidate.status === "ok") expect(after).toMatchObject({ status: "ok", result: { content: candidate.result.content } });
      else expect(after).toMatchObject({ status: "refused", refusal: { code: "not-found" } });
      return;
    }
    const duringHostMerge = deletion === "during merge";
    const tip = await revertAdoptedReview(f, advanced, f.adopted, duringHostMerge ? "next-base" : "main");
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
    const ordered = await prepareRead(f.review, f.routing, "incremental");
    const trees = blocked.closure.comparison.trees as [string, string];
    const input = { trees, commits: [f.head, f.head], conflictedPaths: [] };
    expect(ordered.reviewerPayload.readInput).toEqual(input);
    expect(await f.git("diff", "--name-status", ...trees)).toBe(`D\t${reviewedPath}`);
    expect(await f.git("diff", ...trees, "--", reviewedPath)).toContain("-export const value = true;");
    const launch = (await f.launches()).at(-1)?.value;
    expect(launch).toMatchObject({ codeRead: { kind: "local", orderedRead: {
      input, startingPoint: { diffBaseSha: f.base, headSha: f.head },
    } } });
    await attestRead(f.review, ordered, "errand-deletion");
    expect(await f.outcome(ordered.operationId)).toMatchObject({ value: { outcome: "clean", target: { headSha: f.head } } });
    expect(await f.point()).toEqual({ kind: "read", startingPoint: { diffBaseSha: f.adopted, headSha: f.head } });
    expect(await f.decisions()).toMatchObject({ status: "complete", records: expect.arrayContaining([
      expect.objectContaining({ value: expect.objectContaining({ choice: expect.objectContaining({
        kind: "local-result-confirmed", requestId: launch?.codeRead?.requestId,
      }) }) }),
    ]) });
    const launches = await f.launches();
    await checkAsks(f, f.head, { blockers: [], codeBar: {
      completeProducerId: prepared.operationId, throughProducerId: ordered.operationId, critical: 0, major: 0,
    } }, false);
    const retry = blocked.continuation.remedy;
    expect(readResult(await f.cli(retry.argv.slice(1), retry.stdin), 0)).toMatchObject({ state: "merged" });
    expect(await f.host.merges()).toHaveLength(1);
    expect(await f.launches()).toEqual(launches);
  }, adoptionTimeout,
);

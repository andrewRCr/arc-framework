import { readAdmittedLocalLaneAttempt, recordLaneAttempt } from "../../src/scripts/review-gate/lane-progress.js";
import { createReviewDecisionPort } from "../../src/lib/store/kinds/review/decision/access.js";
import { localCancellationDecision } from "../../src/lib/store/kinds/review/decision/local-cancellation.js";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { bindReviewStopOfferReference } from "../../src/scripts/review-gate/core/review-stop-offer-reference.js";
import { approveDispositionState } from "../../src/scripts/review-gate/core/dispositions.js";
import { deriveLocalReviewTarget } from "../../src/scripts/review-gate/hosts/local/repository-target.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { responsePolicyRequest } from "../fixtures/review-response-policy.js";
import { withReviewReport } from "../fixtures/review-report-input.js";
import {
  hostedCheckout, identity, interruptedExit, repositoryId, requestResult, seedConcludedLocalRead, timestamp,
} from "../helpers/hosted-admission-e2e.js";
import { continuation, localPrepareRequest } from "../helpers/review-protocol.js";
import { seedCriteriaWalk } from "../helpers/store/review-launch.js";
import { approveScenarioResponse, attestRead, prepareRead, readResult } from "../helpers/review-closure-e2e.js";
import { localReviewResult, type PreparedLocalReview } from "../helpers/in-process-review.js";
import { HostedAwaitPrintedResultSchema } from "../../src/scripts/review-gate/hosted/hosted-continuations.js";
import { printedRespond } from "../helpers/printed-respond.js";
import { timeLimit } from "../helpers/time-limit.js";

type Fixture = Awaited<ReturnType<typeof hostedCheckout>>;

// hosted Windows runs these up to six times slower than Linux, whose slowest case takes 25 s
const caseTimeout = timeLimit("derived221684ms");
const scenarioTimeout = timeLimit("derived498789ms");
// the Errand's double cancel takes 40 s on Linux under a full run
const doubleCancelTimeout = timeLimit("derived498789ms");

const standardReview = { obligation: "required", reasons: ["sensitive-change-set"], count: 1, retrigger: "full-final",
  rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest };

async function accept(fixture: Fixture, terms?: unknown) {
  const offer = await fixture.stop({ schemaVersion: 1, action: "offer", terms });
  expect(offer.exitCode, offer.stdout + offer.stderr).toBe(0);
  const request = { schemaVersion: 1, action: "accept", offerReference: JSON.parse(offer.stdout).payload.offerReference, judgment: {
    mode: "owner-accepted", covers: "The remaining review.", reason: "Proceed with the accepted change.",
  } };
  const answer = await fixture.stop(request);
  expect(answer.exitCode, answer.stdout + answer.stderr).toBe(0);
  return { ...JSON.parse(answer.stdout).payload, offerDisclosure: JSON.parse(offer.stdout).disclosure, request };
}

it("fetches the remote base for a stop offer and accepts that exact pair after the remote moves", async () => {
  const f = await hostedCheckout();
  const { headSha } = f;
  const cached = await f.git("rev-parse", "refs/remotes/origin/main");
  const publishBase = (sha: string) => f.git("push", "--force", f.origin, `${sha}:refs/heads/main`);
  await publishBase(headSha);
  // Git 2.56 moves the tracking ref on a push by path; older versions leave it
  await f.git("update-ref", "refs/remotes/origin/main", cached);
  const offer = { schemaVersion: 1, action: "offer" };
  const offered = readResult(await f.stop(offer), 0);
  expect(offered).toMatchObject({ state: "offered", payload: { offer: { baseTipSha: headSha, pair: { headSha, diffBaseSha: headSha } } } });
  await publishBase(cached);
  await f.git("fetch", "origin", "main");
  await f.git("remote", "set-url", "origin", join(f.cwd, "unavailable.git"));
  const judgment = { mode: "owner-accepted", covers: "First pass", reason: "Proceed with current evidence." };
  expect(readResult(await f.stop({ schemaVersion: 1, action: "accept", offerReference: offered.payload.offerReference, judgment }), 0))
    .toMatchObject({ state: "owner-accepted", payload: { startingPoint: { headSha, diffBaseSha: headSha } } });
  expect(readResult(await f.stop(offer), 1)).toMatchObject({
    error: { code: "invalid-input", message: expect.stringMatching(/fetch.*retry/iu) },
    remedy: { argv: ["arc", "review", "stop", "-"] },
  });
}, caseTimeout);

function fixProposal(findings: { findingId: string; severity: "major" | "minor" | "critical" }[]) {
  return { severityGatingPolicy: { minorGating: "record-only" },
    findings: findings.map(finding => ({
      findingId: finding.findingId, sourceVerification: "verified", verifiedSeverity: finding.severity,
      verificationRefs: ["source:change.ts"], disposition: "fix", title: "Correct the value",
      issue: "The reported value differs from the expected one.", rationale: "The source confirms the reported behavior.",
      recommendation: "Correct the value.", openQuestions: [],
    })) };
}

async function approveCodeFixes(fixture: Fixture) {
  const requested = requestResult(await fixture.request({ launch: await fixture.launchInput() }));
  await fixture.deliverReceipt({ finding: true, secondFinding: true });
  const result = await fixture.awaitReview(requested.action);
  const review = HostedAwaitPrintedResultSchema.parse(JSON.parse(result.stdout));
  if (review.state !== "findings" || review.responseSourceRef === undefined) throw new Error(result.stdout);
  expect(review.findings).toHaveLength(2);
  const source = { kind: "hosted" as const, attemptRef: review.responseSourceRef };
  const proposal = fixProposal(review.findings);
  const proposed = await fixture.respond(withReviewReport({ schemaVersion: 1, source, proposal }));
  const ask = readResult(proposed, 0);
  const offer = printedRespond(ask);
  if (offer.state !== "awaiting-approval") throw new Error(proposed.stdout);
  const dispositions = approveDispositionState({ proposed: offer.payload.proposal, approvedBy: identity, approvedAt: timestamp });
  const policyRequest = await responsePolicyRequest(fixture.cwd, source);
  const response = await fixture.respond(approveScenarioResponse(ask, { schemaVersion: 1, source, dispositions, policyRequest }));
  expect(JSON.parse(response.stdout), response.stdout + response.stderr).toMatchObject({ state: "ready-to-fix" });
  return { source, dispositions, policyRequest, proposal };
}

it.each(["singleton", "errand"] as const)("refuses a split code-fix withdrawal on the %s at offer and acceptance", async vehicle => {
  const fixture = await hostedCheckout(undefined, 5, vehicle);
  const { dispositions } = await approveCodeFixes(fixture);
  const { dispositionSetId, findings } = dispositions.dispositionSet;
  const [a, b] = findings;
  if (a === undefined || b === undefined) throw new Error("Expected two approved fixes");
  const term = (findingId: string) => ({ kind: "code", dispositionSetId, findingIds: [findingId] });
  const terms = { fixes: [term(a.findingId)], withdrawals: [term(b.findingId)] };
  const refused = { error: { code: "invalid-input" }, remedy: {
    text: expect.stringMatching(/arc review respond.*successor.*offer/isu),
    argv: ["arc", "review", "respond", "--schema"],
  } };
  const offered = await fixture.stop({ schemaVersion: 1, action: "offer", terms });
  expect.soft(JSON.parse(offered.stdout), offered.stdout + offered.stderr).toMatchObject(refused);
  const unstated = await fixture.stop({ schemaVersion: 1, action: "offer" });
  expect(unstated.exitCode, unstated.stdout + unstated.stderr).toBe(0);
  const offer = { ...JSON.parse(unstated.stdout).payload.offer, ...terms };
  const acceptance = await fixture.stop({ schemaVersion: 1, action: "accept", offerReference: bindReviewStopOfferReference(offer),
    judgment: {
      mode: "owner-accepted", covers: "The remaining review.", reason: "Proceed with only one fix.",
    } });
  expect(JSON.parse(acceptance.stdout), acceptance.stdout + acceptance.stderr).toMatchObject(refused);
}, scenarioTimeout);

it.each([
  ["singleton", "before"],
  ["singleton", "after"],
  ["errand", "before"],
  ["errand", "after"],
] as const)("supersedes an unperformed %s fix approval %s a stop", async (vehicle, when) => {
  const fixture = await hostedCheckout(undefined, 5, vehicle);
  const { source, dispositions, policyRequest, proposal } = await approveCodeFixes(fixture);
  const { dispositionSetId } = dispositions.dispositionSet;
  if (when === "after") await accept(fixture);
  const supersedes = { predecessorDispositionSetId: dispositionSetId, expectedFixPaths: ["change.ts"] };
  const successorProposal = { ...proposal, findings: proposal.findings.map((finding, index) =>
    index === 0 ? finding : { ...finding, disposition: "defer", rationale: "The Owner will address the fallback separately." }) };
  const proposed = await fixture.respond(withReviewReport({ schemaVersion: 1, source, supersedes, proposal: successorProposal }));
  const ask = readResult(proposed, 0);
  const offer = printedRespond(ask);
  if (offer.state !== "awaiting-approval") throw new Error(proposed.stdout + proposed.stderr);
  const successor = approveDispositionState({ approvedBy: identity, approvedAt: timestamp, proposed: offer.payload.proposal });
  const approval = { schemaVersion: 1, source, supersedes, policyRequest, dispositions: successor };
  const approved = await fixture.respond(approveScenarioResponse(ask, approval));
  expect(JSON.parse(approved.stdout), approved.stdout + approved.stderr).toMatchObject({
    state: "ready-to-fix", payload: { supersession: { status: "published",
      predecessorDispositionSetId: dispositionSetId, successorDispositionSetId: successor.dispositionSet.dispositionSetId } },
  });
  // a published design unit's approval is sent again as its reply, which keeps the answers about the fix
  const replay = await fixture.respond(vehicle === "singleton" ? approveScenarioResponse(ask, approval) : withReviewReport(approval));
  expect(JSON.parse(replay.stdout), replay.stdout + replay.stderr).toMatchObject({
    state: "ready-to-fix", payload: { supersession: { status: "replayed",
      successorDispositionSetId: successor.dispositionSet.dispositionSetId } },
  });
  const successorFixes = successor.dispositionSet.findings.filter(finding => finding.disposition === "fix").map(finding => finding.findingId);
  expect(successorFixes).toHaveLength(1);
  const stop = await accept(fixture, { fixes: [{ kind: "code", dispositionSetId: successor.dispositionSet.dispositionSetId,
    findingIds: successorFixes }], withdrawals: [] });
  expect(stop.decision.choice.offer.fixes).toMatchObject([{ dispositionSetId: successor.dispositionSet.dispositionSetId }]);
}, scenarioTimeout);

it.each(["before", "with", "withdrawn by"] as const)("handles an approved Errand fix set %s the stop", async terms => {
  const fixture = await hostedCheckout();
  const { source, dispositions, policyRequest } = await approveCodeFixes(fixture);
  const { dispositionSetId, findings } = dispositions.dispositionSet;
  const set = { kind: "code", dispositionSetId, findingIds: findings.map(finding => finding.findingId) };
  const withdrawn = terms === "withdrawn by";
  await accept(fixture, { fixes: terms === "with" ? [set] : [], withdrawals: withdrawn ? [set] : [] });
  if (withdrawn) await accept(fixture);
  const current = JSON.parse((await resolve(fixture)).stdout);
  if (withdrawn) {
    expect.soft(current).toMatchObject({ state: "owner-accepted", closure: { blockers: [] } });
  } else {
    expect(current).toMatchObject({ state: "closure-open", closure: {
      blockers: [{ kind: "response-unperformed", dispositionSetId }],
    } });
  }
  // status answers from the same closure, so a stop never reports an unmade fix as settled
  const status = JSON.parse((await fixture.status()).stdout);
  expect(status.routedObligation, JSON.stringify(status)).toMatchObject({ state: withdrawn ? "settled" : "blocked", acceptedStop: { kind: "holds" } });
  if (terms === "with") {
    await writeFile(join(fixture.cwd, "change.ts"), "export const value = false;\nexport const fallback = true;\n");
    await fixture.git("commit", "-am", "Correct the first reported value");
    const interrupted = await fixture.respond(withReviewReport({ schemaVersion: 1, source, dispositions, policyRequest }));
    expect(readResult(interrupted, 0)).toMatchObject({ state: "stale-target",
      payload: { detail: expect.stringContaining("complete the entire approved set") } });
    expect(await fixture.dispositions.list()).toMatchObject({ status: "complete", records: [{ value:
      expect.not.objectContaining({ performance: expect.anything() }) }] });
  }
  await writeFile(join(fixture.cwd, "change.ts"), "export const value = false;\nexport const fallback = false;\n");
  await fixture.git("commit", "-am", "Correct the reported values");
  const fixedHead = await fixture.git("rev-parse", "HEAD");
  const checkResult = readResult(await fixture.run(["check", "new-head", "--from", fixture.headSha, "--json"]), 0);
  const response = await fixture.respond(withReviewReport({ schemaVersion: 1, source, dispositions, policyRequest,
    verifiedFix: { checkResult } }));
  if (withdrawn) {
    expect.soft(JSON.parse(response.stdout), response.stdout + response.stderr).toMatchObject({
      error: { message: expect.stringMatching(/withdrawn/iu) },
    });
    const saved = await fixture.dispositions.list();
    if (saved.status !== "complete") throw new Error("Expected the approved disposition");
    expect(saved.records[0]?.value).not.toHaveProperty("performance");
    return;
  }
  expect(JSON.parse(response.stdout), response.stdout + response.stderr).toMatchObject({ state: "errand-advanced" });
  expect(await fixture.dispositions.list()).toMatchObject({ status: "complete", records: [{ value: {
    performance: { dispositionSetId, producedHeadSha: fixedHead },
  } }] });
  if (terms === "with") {
    const result = await resolve(fixture, fixedHead);
    expect(JSON.parse(result.stdout), result.stdout + result.stderr).toMatchObject({ state: "owner-accepted",
      closure: { blockers: [], skippedCodeFixReads: [{ dispositionSetId, headSha: fixedHead, reason: "owner-accepted" }] } });
    expect(await fixture.dispatches()).toBe("request");
  }
}, scenarioTimeout);

const resolve = (fixture: Fixture, headSha = fixture.headSha, errandAct?: "push" | "merge",
  attempts: unknown[] = []) => fixture.resolve({
  schemaVersion: 1, lane: "standard", standardReview, completedPasses: 0, attempts,
  target: { ...fixture.action.target, headSha }, ...(errandAct === undefined ? {} : { errandAct }),
});

it("orders the owner's stop against a read by the read's end", async () => {
  const fixture = await hostedCheckout(undefined, 5, "errand", "delegated-agent");
  const stop = await accept(fixture);
  expect(stop.decision.choice.offer.owner).toEqual(fixture.workItem);
  expect(JSON.parse((await resolve(fixture)).stdout)).toMatchObject({
    state: "owner-accepted", payload: { terminus: { decisionKey: stop.reference.key } },
  });
  const endedAt = new Date(Date.parse(stop.decision.decidedAt) + 1000).toISOString();
  await seedConcludedLocalRead(fixture, { endedAt });
  const reply = await resolve(fixture);
  expect(JSON.parse(reply.stdout), reply.stdout + reply.stderr).toMatchObject({ state: "ready", nextAction: "local-prepare" });
}, caseTimeout);

it("keeps the stop after an edit and its revert leave the same landing tree", async () => {
  const fixture = await hostedCheckout(undefined, 5, "errand", "delegated-agent");
  const stop = await accept(fixture);
  await fixture.git("rm", "change.ts");
  await fixture.git("commit", "-m", "Remove the change");
  await fixture.git("revert", "--no-edit", "HEAD");
  const headSha = await fixture.git("rev-parse", "HEAD");
  expect(headSha).not.toBe(fixture.headSha);
  const reply = await resolve(fixture, headSha, "push");
  expect(JSON.parse(reply.stdout), reply.stdout + reply.stderr).toMatchObject({
    state: "act-ready", closure: { comparison: { kind: "carries" }, blockers: [],
      acceptedStop: { kind: "holds", risk: { outcome: "accepted-risk", reason: stop.decision.choice.reason, acceptedPassCount: 0 } } },
  });
  const status = await fixture.statusAt(headSha);
  expect(JSON.parse(status.stdout), status.stdout + status.stderr).toMatchObject({
    state: "local-review-current", localReadRequired: false,
    routedObligation: { acceptedStop: { kind: "holds", risk: { outcome: "accepted-risk", reason: stop.decision.choice.reason } } },
  });
}, caseTimeout);

it("names the ended stop and the same difference on retry", async () => {
  const fixture = await hostedCheckout(undefined, 5, "errand", "delegated-agent");
  const stop = await accept(fixture);
  await fixture.git("rm", "change.ts");
  await fixture.git("commit", "-m", "Remove the accepted change");
  const headSha = await fixture.git("rev-parse", "HEAD");
  const reply = await resolve(fixture, headSha, "push");
  const result = JSON.parse(reply.stdout);
  expect(result, reply.stdout + reply.stderr).toMatchObject({
    state: "closure-open", closure: {
      acceptedStop: { kind: "ended", decisionKey: stop.reference.key, differenceKey: expect.stringMatching(/^sha256:/) },
      comparison: { kind: "difference", startingHeadSha: fixture.headSha, currentHeadSha: headSha },
    },
  });
  const retry = JSON.parse((await resolve(fixture, headSha, "push")).stdout);
  expect(retry.closure.acceptedStop).toEqual(result.closure.acceptedStop);
}, caseTimeout);

it("holds again when the accepted content returns, until a newer read replaces the stop", async () => {
  const fixture = await hostedCheckout(undefined, 5, "errand", "delegated-agent");
  const stop = await accept(fixture);
  await fixture.git("rm", "change.ts");
  await fixture.git("commit", "-m", "Remove the accepted change");
  const changedHead = await fixture.git("rev-parse", "HEAD");
  const target = await deriveLocalReviewTarget({ ...fixture, baseRef: "main", repositoryId });
  expect(JSON.parse((await resolve(fixture, changedHead, "push")).stdout)).toMatchObject({
    closure: { acceptedStop: { kind: "ended", decisionKey: stop.reference.key } },
  });
  await fixture.git("revert", "--no-edit", changedHead);
  const returnedHead = await fixture.git("rev-parse", "HEAD");
  expect(JSON.parse((await resolve(fixture, returnedHead, "push")).stdout)).toMatchObject({
    state: "act-ready", closure: { acceptedStop: { kind: "holds", decisionKey: stop.reference.key } },
  });
  const endedAt = new Date(Date.parse(stop.decision.decidedAt) + 1000).toISOString();
  await seedConcludedLocalRead(fixture, { endedAt, target });
  const result = JSON.parse((await resolve(fixture, returnedHead, "push")).stdout);
  expect(result).toMatchObject({ state: "closure-open", closure: {
    comparison: { kind: "difference", startingHeadSha: changedHead, currentHeadSha: returnedHead },
  } });
  expect(result.closure.acceptedStop).toBeUndefined();
}, caseTimeout);

it("ends the stop at an unmoved head when base adopts and removes its change", async () => {
  const fixture = await hostedCheckout(undefined, 5, "errand", "delegated-agent");
  const stop = await accept(fixture);
  const tip = await fixture.git("commit-tree", `${fixture.baseTipSha}^{tree}`, "-p", fixture.headSha, "-m", "Remove the adopted change");
  await fixture.git("push", "origin", `${tip}:main`);
  await fixture.reportHead(fixture.headSha, tip);
  const status = await fixture.status();
  expect(JSON.parse(status.stdout), status.stdout + status.stderr).toMatchObject({
    routedObligation: { state: "review-required", acceptedStop: { kind: "ended", decisionKey: stop.reference.key },
      comparison: { kind: "difference", startingHeadSha: fixture.headSha, currentHeadSha: fixture.headSha } },
  });
}, caseTimeout);

it("prepares a complete pass with the difference when the ended stop has no earlier read", async () => {
  const fixture = await hostedCheckout(undefined, 5, "errand", "delegated-agent");
  await accept(fixture);
  await fixture.git("mv", "change.ts", "renamed.ts");
  await fixture.git("commit", "-m", "Rename the accepted change");
  const headSha = await fixture.git("rev-parse", "HEAD");
  const refused = JSON.parse((await resolve(fixture, headSha, "push")).stdout);
  expect(refused.closure.acceptedStop).toMatchObject({ kind: "ended", next: "complete-pass" });
  expect(refused.closure.blockers).toMatchObject([{ kind: "code-read-owed",
    laterRead: { kind: "local", source: "delegated-agent" } }]);
  const prepared = await fixture.prepareLocal();
  expect(JSON.parse(prepared.stdout), prepared.stdout + prepared.stderr).toMatchObject({
    state: "ready", payload: { reviewerPayload: { readInput: {
      wholeChange: [fixture.mergeBase, headSha],
      difference: { commits: [fixture.headSha, headSha], trees: refused.closure.comparison.trees, conflictedPaths: [] },
    } } },
  });
}, caseTimeout);

it("names the hosted reader when a stop ends before any credited read", async () => {
  const fixture = await hostedCheckout(undefined, 5, "errand", "codex-pr");
  await accept(fixture);
  await fixture.git("mv", "change.ts", "renamed.ts");
  await fixture.git("commit", "-m", "Rename the accepted change");
  const headSha = await fixture.git("rev-parse", "HEAD");
  await fixture.git("push", "origin", "HEAD");
  await fixture.reportHead(headSha);
  const refused = readResult(await resolve(fixture, headSha, "merge"), 0);
  expect(refused).toMatchObject({ state: "closure-open", closure: {
    acceptedStop: { kind: "ended", next: "complete-pass" },
    blockers: [{ kind: "code-read-owed", headSha, remedy: expect.stringContaining("arc review hosted request"),
      laterRead: { kind: "hosted", sources: ["codex-pr"], coverage: "complete" } }],
  } });
  const requested = requestResult(await fixture.request({ target: { ...fixture.action.target, headSha },
    launch: await fixture.launchInput(headSha) }));
  await fixture.deliverReceipt({}, headSha);
  expect(readResult(await fixture.awaitReview(requested.action), 0)).toMatchObject({ state: "clean" });
  expect(readResult(await resolve(fixture, headSha, "merge"), 0)).toMatchObject({ state: "act-ready" });
}, caseTimeout);

it("retries an unavailable stop comparison and recovers from the same recorded stop", async () => {
  const fixture = await hostedCheckout("crisscross", 5, "errand", "delegated-agent");
  const stop = await accept(fixture);
  const { git, ambiguousTip, headSha } = fixture;
  if (ambiguousTip === undefined) throw new Error("Missing crisscross base");
  await git("push", "origin", `${ambiguousTip}:main`);
  const refused = await resolve(fixture);
  expect(JSON.parse(refused.stdout), refused.stdout + refused.stderr).toMatchObject({
    state: "closure-open", closure: {
      acceptedStop: { kind: "blocked", decisionKey: stop.reference.key },
      comparison: { kind: "could-not-run", reason: "ambiguous-merge-base", recovery: { kind: "repair" } },
      blockers: [{ kind: "code-comparison-unavailable", remedy: expect.stringContaining(ambiguousTip) }],
    },
  });
  const repaired = await git("commit-tree", `${headSha}^{tree}`, "-p", ambiguousTip, "-p", headSha, "-m", "Reconcile the histories");
  await git("push", "origin", `${repaired}:main`);
  const retry = await resolve(fixture);
  expect(JSON.parse(retry.stdout), retry.stdout + retry.stderr).toMatchObject({
    state: "owner-accepted", payload: { terminus: { decisionKey: stop.reference.key } },
  });
}, caseTimeout);

it("retires a hosted request before its later finding can enter review", async () => {
  const fixture = await hostedCheckout();
  const requested = requestResult(await fixture.request({ launch: await fixture.launchInput() }));
  const launch = (await fixture.launches())[0]?.value;
  const stop = await accept(fixture);
  expect.soft(stop.offerDisclosure).toMatchObject({ laterHostedFindings: "excluded", anotherCompletePass: "available" });
  expect.soft(stop.acceptedRisk).toMatchObject({
    laterHostedFindings: "excluded", anotherCompletePass: "available", outcome: "accepted-risk",
    acceptedPassCount: 0, reason: stop.decision.choice.reason,
  });
  await fixture.deliverReceipt({ finding: true });
  const awaited = await fixture.awaitReview(requested.action);
  expect(awaited.exitCode, awaited.stdout + awaited.stderr).toBe(1);
  expect(awaited.stdout).toContain("already ended as stale-target");
  expect(await fixture.receiptReads()).toBe("");
  const replay = await fixture.request({ launchId: launch?.id });
  expect(JSON.parse(replay.stdout).state).not.toBe("requested");
  expect(await fixture.dispatches()).toBe("request");
  expect(await fixture.outcomes.list()).toMatchObject({ status: "complete", records: [{
    value: { outcome: "stale-target", findings: [] },
  }] });
  expect(JSON.parse((await resolve(fixture)).stdout)).toMatchObject({
    state: "owner-accepted", payload: { terminus: { decisionKey: stop.reference.key } },
    closure: { blockers: [], retired: [{ launchId: launch?.id, headSha: fixture.headSha }] },
  });
}, caseTimeout);

it.each([
  { moved: false, fails: false },
  { moved: true, fails: false },
  { moved: false, fails: true },
  { moved: true, fails: true },
])("runs a held hosted pass after dispatch retirement (moved=$moved, failed=$fails)", async ({ moved, fails }) => {
  const fixture = await hostedCheckout();
  const original = requestResult(await fixture.request({ launch: await fixture.launchInput() }));
  const stop = await accept(fixture);
  if (moved) {
    await fixture.git("commit", "--allow-empty", "-m", "Move after the stop");
    await fixture.git("push", "origin", "HEAD");
  }
  const headSha = await fixture.git("rev-parse", "HEAD");
  const target = { ...fixture.action.target, headSha };
  const requestTime = "2026-10-19T12:01:00Z";
  const request = async () => fixture.request({ target, launch: await fixture.launchInput(headSha),
    additionalPassAuthorization: { target, lane: "standard", completedPasses: 0, nextPass: 2,
      basis: { kind: "accepted-stop", decisionKey: stop.reference.key } },
  });
  await fixture.deliverReceipt({ requestTime, rejectRequest: fails }, headSha);
  const started = await request();
  if (fails) {
    expect(JSON.parse(started.stdout), started.stdout + started.stderr).toMatchObject({ state: "terminal-failure" });
    const offer = await fixture.stop({ schemaVersion: 1, action: "offer" });
    expect(JSON.parse(offer.stdout)).toMatchObject({ payload: { offer: { passCount: 0 } } });
  } else {
    const current = requestResult(started);
    const olderAwait = await fixture.awaitReview(original.action);
    expect(olderAwait.stdout).toContain("already ended as stale-target");
    await fixture.deliverReceipt({ requestTime, finding: true, findingHead: fixture.headSha, withoutClean: true,
      receiptTime: moved ? requestTime : timestamp }, headSha);
    const pending = await fixture.awaitReview({ ...current.action, timeoutSeconds: 1, initialPollIntervalSeconds: 1 });
    expect(JSON.parse(pending.stdout), pending.stdout + pending.stderr).toMatchObject({ state: "pending" });
    await fixture.deliverReceipt({ requestTime }, headSha);
    const completed = await fixture.awaitReview(current.action);
    expect(JSON.parse(completed.stdout), completed.stdout + completed.stderr).toMatchObject({
      state: "clean", completion: { kind: "starting-point", startingPoint: { headSha } },
    });
  }
  const result = await fixture.resolve({ schemaVersion: 1, lane: "standard", target, standardReview,
    completedPasses: 0, attempts: [] });
  const blockers = JSON.parse(result.stdout).closure?.blockers;
  expect(blockers.some((blocker: { kind: string }) => blocker.kind === "additional-pass-owed")).toBe(fails);
}, caseTimeout);

it.each(["singleton", "errand"] as const)("reports the accepted risk on the %s before and after base advances", async vehicle => {
  const fixture = await hostedCheckout(undefined, 5, vehicle);
  if (vehicle === "singleton") await seedCriteriaWalk(fixture.cwd, fixture.workItem);
  const stop = await accept(fixture);
  const accepted = { kind: "holds", decisionKey: stop.reference.key,
    risk: { outcome: "accepted-risk", reason: stop.decision.choice.reason, acceptedPassCount: 0 } };
  const status = async () => JSON.parse((await fixture.status()).stdout);
  expect.soft(await status()).toMatchObject({ routedObligation: { state: "settled", acceptedStop: accepted } });
  const tip = await fixture.advanceBase();
  await fixture.reportHead(fixture.headSha, tip);
  expect(await status()).toMatchObject({ routedObligation: { state: "settled", acceptedStop: accepted } });
}, caseTimeout);

async function pendingLocalLook(fixture: Fixture, withoutCriteria = false, freshnessMs?: number) {
  const launch = await fixture.launchInput();
  const prepared = await fixture.prepareLocal({ freshnessMs, launch: withoutCriteria ? { ...launch, criteriaReaderUnavailable: true } : launch });
  expect(prepared.exitCode, prepared.stdout + prepared.stderr).toBe(0);
  const payload = JSON.parse(prepared.stdout).payload as PreparedLocalReview;
  const result: ReturnType<typeof localReviewResult> = {
    ...localReviewResult(payload, "completed-local", []), ...continuation(payload),
  };
  return { operation: { schemaVersion: 1, ...continuation(payload) }, result };
}

it("refuses a local result returning after the exact pending look was retired", async () => {
  const fixture = await hostedCheckout(undefined, 5, "errand", "delegated-agent");
  const look = await pendingLocalLook(fixture);
  await accept(fixture);
  const attest = await fixture.attestLocal(look.result);
  expect(JSON.parse(attest.stdout), attest.stdout + attest.stderr).toMatchObject({ state: "terminal-operation" });
  const resume = await fixture.resumeLocal(look.operation);
  expect(JSON.parse(resume.stdout), resume.stdout + resume.stderr).toMatchObject({ state: "terminal-operation" });
  expect(await fixture.outcomes.list()).toMatchObject({ status: "complete", records: [{
    value: { outcome: "stale-target", attemptId: look.operation.operationId },
  }] });
}, caseTimeout);

it("reads the stop after resuming an ended look with the source list emptied", async () => {
  const fixture = await hostedCheckout(undefined, 5, "errand", "delegated-agent");
  const look = await pendingLocalLook(fixture);
  const stop = await accept(fixture);
  const attempts = [{ sourceId: "delegated-agent", outcome: "stale-target" }];
  const routed = await resolve(fixture, fixture.headSha, undefined, attempts);
  expect.soft(JSON.parse(routed.stdout), routed.stdout + routed.stderr).toMatchObject({ state: "owner-accepted" });
  const config = join(fixture.cwd, ".arc", "system", "arc-config.yml");
  await writeFile(config, (await readFile(config, "utf8")).replace("review.standard_sources: [delegated-agent]", "review.standard_sources: []"));
  const resume = await fixture.resumeLocal(look.operation);
  expect(JSON.parse(resume.stdout), resume.stdout + resume.stderr).toMatchObject({ state: "terminal-operation" });
  const emptied = await resolve(fixture);
  expect(JSON.parse(emptied.stdout), emptied.stdout + emptied.stderr).toMatchObject({
    state: "owner-accepted", payload: { terminus: { decisionKey: stop.reference.key } },
    closure: { blockers: [], retired: [{ headSha: fixture.headSha }] },
  });
}, caseTimeout);

it("releases a singleton's hosted reservation after retiring its pending request", async () => {
  const fixture = await hostedCheckout(undefined, 5, "singleton");
  requestResult(await fixture.request({ launch: { ...await fixture.launchInput(), criteriaReaderUnavailable: true } }));
  const pending = await fixture.status();
  expect(JSON.parse(pending.stdout), pending.stdout + pending.stderr).toMatchObject({
    routedObligation: { state: "review-required", awaitAction: expect.any(Object) },
  });
  await accept(fixture);
  const stopped = await fixture.status();
  expect(JSON.parse(stopped.stdout), stopped.stdout + stopped.stderr).toMatchObject({
    routedObligation: { state: "settled", detail: expect.stringContaining("accepted") },
  });
}, caseTimeout);

it.each(["reservation", "ambiguous"] as const)("keeps a stopped hosted %s from reopening on exact replay", async stage => {
  const fixture = await hostedCheckout();
  const launch = await fixture.launchInput();
  if (stage === "ambiguous") await fixture.deliverReceipt({ ambiguousRequest: true });
  const started = await fixture.request({ launch }, stage === "reservation" ? "reservation" : undefined);
  expect(started.exitCode).toBe(stage === "reservation" ? interruptedExit : 0);
  const saved = (await fixture.launches())[0]?.value;
  if (saved === undefined) throw new Error("Missing hosted launch");
  await accept(fixture);
  const replay = await fixture.request({ launchId: saved.id });
  expect(JSON.parse(replay.stdout).state).not.toBe("requested");
  expect(await fixture.dispatches()).toBe(stage === "reservation" ? "" : "request");
  expect(JSON.parse((await resolve(fixture)).stdout)).toMatchObject({
    state: "owner-accepted", closure: { blockers: [], retired: [{ launchId: saved.id, headSha: fixture.headSha }] },
  });
}, caseTimeout);

it("reports accepted risk after a hosted terminal failure at the same head", async () => {
  const fixture = await hostedCheckout();
  await fixture.rejectRequest();
  const request = await fixture.request({ launch: await fixture.launchInput() });
  expect(JSON.parse(request.stdout)).toMatchObject({ state: "terminal-failure" });
  const stop = await accept(fixture);
  const status = await fixture.status();
  expect(JSON.parse(status.stdout), status.stdout + status.stderr).toMatchObject({
    routedObligation: { state: "settled", acceptedStop: { kind: "holds", decisionKey: stop.reference.key } },
  });
}, caseTimeout);

const cancelledCases = [
  ["singleton", "cancel"],
  ["errand", "cancel"],
  ["singleton", "older failure"],
  ["errand", "older failure"],
] as const;

it.each(cancelledCases)("lets a cancelled %s look switch source and settle under a stop after %s", async (vehicle, writer) => {
  const fixture = await hostedCheckout(undefined, 5, vehicle, "delegated-agent, codex-pr", undefined, true);
  const { operation } = await pendingLocalLook(fixture, vehicle === "singleton");
  const before = writer === "older failure" ? await seedReceiptlessFailure(fixture, operation.operationId) : null;
  const cancelled = await fixture.cancelLocal(operation);
  expect(JSON.parse(cancelled.stdout), cancelled.stdout + cancelled.stderr).toMatchObject({
    state: "cancelled", payload: { outcome: before === null ? "recorded" : "already-ended", sourceRelease: "released" },
  });
  if (before !== null) expect(await fixture.outcomes.read(operation.operationId)).toEqual(before);
  const resolution = failedLocalPolicyRequest(fixture);
  const switched = await fixture.resolve({ ...resolution, invocation: { mode: "force", sourceId: "codex-pr" } });
  expect.soft(JSON.parse(switched.stdout), switched.stdout + switched.stderr).toMatchObject({
    state: "ready", nextAction: "hosted-request", closure: { cancelled: [{ operationId: operation.operationId }] },
  });
  const stop = await accept(fixture);
  const stopped = await fixture.resolve(resolution);
  expect(JSON.parse(stopped.stdout), stopped.stdout + stopped.stderr).toMatchObject({
    state: "owner-accepted", payload: { terminus: { decisionKey: stop.reference.key } }, closure: { blockers: [] },
  });
}, scenarioTimeout);

/** the latest decision that holds the Owner's additional pass for the change, by the key a launch and a stop name it */
async function heldPassKey(fixture: Fixture) {
  const listed = await createReviewDecisionPort(fixture.store, fixture.workItem).list();
  if (listed.status !== "complete") throw new Error(JSON.stringify(listed));
  const holds = listed.records.flatMap(({ value: { choice }, reference }) => choice.kind === "held-additional-pass"
    ? [{ key: reference.key, generation: choice.generation }] : []);
  return holds.sort((a, b) => b.generation - a.generation)[0]?.key;
}

/** approve the look's fix with the pass past the ceiling, and record the fix at its head */
async function approveLocalFixPass(fixture: Fixture, prepared: Awaited<ReturnType<typeof prepareRead>>, fixedValue: string) {
  const attested = await attestRead(fixture.review, prepared, `approved-fix-${prepared.operationId}`, "change.ts");
  const source = { kind: "attested-local" as const, receiptRef: attested.payload.receiptRef };
  const ask = readResult(await fixture.respond(withReviewReport({
    schemaVersion: 1, source, proposal: fixProposal([{ findingId: "fix-value", severity: "major" }]),
  })), 0);
  const proposed = printedRespond(ask);
  if (proposed.state !== "awaiting-approval") throw new Error(JSON.stringify(proposed));
  const progress = await fixture.launchedProgress();
  if (progress === undefined) throw new Error("Expected launched pass progress");
  const passes = { exhaustedPassCount: progress.completedPasses, nextPass: progress.next };
  const policyRequest = { ...await responsePolicyRequest(fixture.cwd, source), completedPasses: progress.completedPasses };
  const request = { schemaVersion: 1, source,
    dispositions: approveDispositionState({ proposed: proposed.payload.proposal, approvedBy: identity, approvedAt: timestamp }),
    conditionalNextPassAuthorization: { authorizedBy: identity, ...passes } };
  const ceilingOverride = { target: policyRequest.target, lane: "standard", ...passes };
  const approved = printedRespond(readResult(await fixture.respond(approveScenarioResponse(ask, {
    ...request, policyRequest: { ...policyRequest, ceilingOverride },
  })), 0));
  expect(approved).toMatchObject({ state: "ready-to-fix" });
  await writeFile(join(fixture.cwd, "change.ts"), fixedValue);
  await fixture.git("commit", "-am", "Apply the approved fix");
  const head = await fixture.git("rev-parse", "HEAD");
  await fixture.reportHead(head);
  const checkResult = readResult(await fixture.run(["check", "new-head", "--from", prepared.target.headSha, "--json"]), 0);
  const performed = readResult(await fixture.respond(withReviewReport({
    schemaVersion: 1, source, dispositions: request.dispositions, policyRequest, verifiedFix: { checkResult },
  })), 0);
  expect(performed.state).toMatch(/^(singleton|errand)-advanced$/u);
  const { dispositionSetId, findings } = proposed.payload.proposal.dispositionSet;
  return { head, nextPass: passes.nextPass, heldPass: await heldPassKey(fixture), dispositionSetId,
    findingIds: findings.map(finding => finding.findingId) };
}

it.each(["singleton", "errand"] as const)("owes the pass an approval took on the %s through its cancelled dispatches, until a stop names it", async vehicle => {
  const fixture = await hostedCheckout(undefined, 1, vehicle, "delegated-agent", undefined, true);
  const launch = async (head: string) => ({ ...await fixture.launchInput(head),
    ...(vehicle === "singleton" ? { criteriaReaderUnavailable: true } : {}) });
  const coverageAdmission = { requestedCoverage: "complete" };
  const first = await prepareRead(fixture.review, { ...localPrepareRequest(), launch: await launch(fixture.headSha),
    coverageAdmission }, "complete");
  const fixed = await approveLocalFixPass(fixture, first, "export const value = false;\n");
  expect(fixed.heldPass).toBeDefined();
  // the request names no grant, since the change holds the pass
  const input = { launch: await launch(fixed.head), coverageAdmission };
  const dispatch = async (retryOfLaunchId?: string) => {
    const { payload } = readResult(await fixture.prepareLocal({ ...input, retryOfLaunchId }), 0);
    expect(payload.target.headSha).toBe(fixed.head);
    const cancelled = readResult(await fixture.cancelLocal({ schemaVersion: 1, ...continuation(payload) }), 0);
    expect(cancelled).toMatchObject({ state: "cancelled", payload: { outcome: "recorded", sourceRelease: "released" } });
    const last = (await fixture.launches()).at(-1)?.value;
    if (last === undefined) throw new Error("Expected a cancelled launch");
    expect(last.codeRead).toMatchObject({ logicalPass: fixed.nextPass, heldPass: fixed.heldPass });
    expect(readResult(await resolve(fixture, fixed.head), 0)).toMatchObject({ closure: { blockers: expect.arrayContaining([
      expect.objectContaining({ kind: "additional-pass-owed", headSha: fixed.head, decisionKey: fixed.heldPass })]) } });
    return last;
  };
  const original = await dispatch();
  const replacement = await dispatch(original.id);
  expect(replacement.codeRead).toMatchObject({ retryGeneration: 1 });
  const { dispositionSetId, findingIds } = fixed;
  const stop = await accept(fixture, { fixes: [{ kind: "code", dispositionSetId, findingIds }], withdrawals: [], heldPass: fixed.heldPass });
  expect(stop.decision.subject.headSha).toBe(fixed.head);
  expect(readResult(await resolve(fixture, fixed.head), 0)).toMatchObject({
    state: "owner-accepted", payload: { terminus: { decisionKey: stop.reference.key } }, closure: { blockers: [] },
  });
  if (vehicle === "errand") {
    await writeFile(join(fixture.cwd, "change.ts"), "export const value = null;\n");
    await fixture.git("commit", "-am", "Change the value at a new head");
    const head = await fixture.git("rev-parse", "HEAD");
    await fixture.reportHead(head);
    const progress = await fixture.launchedProgress();
    if (progress === undefined) throw new Error("Expected launched pass progress");
    const freshLook = await prepareRead(fixture.review, { ...localPrepareRequest(), launch: await launch(head), coverageAdmission,
      policyJudgment: { additionalPassAuthorization: { headSha: head, completedPasses: progress.completedPasses,
        nextPass: progress.next, basis: { kind: "accepted-stop", decisionKey: stop.reference.key } } } }, "complete");
    const chosen = await heldPassKey(fixture);
    const fresh = await approveLocalFixPass(fixture, freshLook, "export const value = false;\n");
    expect(new Set([fixed.heldPass, chosen, fresh.heldPass]).size).toBe(3);
    const review = await prepareRead(fixture.review, { ...localPrepareRequest(), launch: await launch(fresh.head), coverageAdmission }, "complete");
    await attestRead(fixture.review, review, "fresh-approved-pass");
    expect((await fixture.outcomes.read(review.operationId))?.value).toMatchObject({ outcome: "clean", retryGeneration: 0 });
    expect((await fixture.launches()).at(-1)?.value.codeRead).toMatchObject({ heldPass: fresh.heldPass });
    expect(readResult(await resolve(fixture, fresh.head), 0)).toMatchObject({ closure: { blockers: [] } });
  }
}, doubleCancelTimeout);

function failedLocalPolicyRequest(fixture: Fixture) {
  return { schemaVersion: 1, lane: "standard", target: fixture.action.target, standardReview,
    completedPasses: 0, attempts: [{ sourceId: "delegated-agent", outcome: "terminal-failure" }] };
}

async function seedReceiptlessFailure(fixture: Fixture, operationId: string) {
  const { state } = await fixture.inFlight.readOperation(operationId);
  if (state?.kind !== "local-review") throw new Error("Expected a pending look");
  const attempt = await readAdmittedLocalLaneAttempt(fixture.inFlight, state);
  if (attempt === null) throw new Error("Expected the admitted attempt");
  await seedCancelMark(fixture, operationId);
  await recordLaneAttempt(fixture.inFlight, { lane: "standard", repositoryId: state.repositoryId, changeRequestId: null,
    headSha: state.target.headSha, lineage: state.lineage, logicalPass: state.logicalPass, retryGeneration: state.retryGeneration,
    attemptId: state.operationId, sourceId: state.laneSourceId, outcome: "terminal-failure", consumedPass: false,
    localOutcome: { state }, local: attempt.local, now: new Date().toISOString(), advancePendingAttempt: true });
  const ended = await fixture.outcomes.read(operationId);
  if (ended === null) throw new Error("Expected the older writer's outcome");
  return ended;
}

it.each(["singleton", "errand"] as const)("keeps an attested %s failure without a receipt or mark blocking at its head", async vehicle => {
  const fixture = await hostedCheckout(undefined, 5, vehicle, "delegated-agent, codex-pr", undefined, true);
  const { operation, result } = await pendingLocalLook(fixture, vehicle === "singleton");
  const admitted = result["result"] as Record<string, unknown>;
  const failed = await fixture.attestLocal({ ...result, result: { ...admitted, status: "failed", result: null } });
  expect(JSON.parse(failed.stdout), failed.stdout + failed.stderr).toMatchObject({ state: "not-attestable" });
  const ending = await fixture.outcomes.read(operation.operationId);
  expect(ending?.value).toMatchObject({ outcome: "terminal-failure" });
  expect(ending?.value.local?.receipt).toBeUndefined();
  expect(JSON.parse((await fixture.cancelLocal(operation)).stdout)).toMatchObject({ state: "terminal-operation" });
  expect(await fixture.outcomes.read(operation.operationId)).toEqual(ending);
  const resolution = failedLocalPolicyRequest(fixture);
  const blocked = { state: "blocked", payload: { sourceId: "delegated-agent", outcome: "terminal-failure" } };
  const switched = await fixture.resolve({ ...resolution, invocation: { mode: "force", sourceId: "codex-pr" } });
  expect(JSON.parse(switched.stdout), switched.stdout + switched.stderr).toMatchObject(blocked);
  const launched = await fixture.request({ launch: await fixture.launchInput() });
  expect(launched.exitCode, launched.stdout + launched.stderr).toBe(1);
  if (vehicle === "errand") expect(JSON.parse(launched.stdout)).toMatchObject({ error: {
    message: expect.stringMatching(/local review.*failed.*retry/i),
  } });
  await accept(fixture);
  expect(JSON.parse((await fixture.resolve(resolution)).stdout)).toMatchObject(blocked);
  await fixture.git("commit", "--allow-empty", "-m", "Move after the failed look");
  await fixture.git("push", "origin", "HEAD");
  const headSha = await fixture.git("rev-parse", "HEAD");
  await fixture.reportHead(headSha);
  expect(JSON.parse((await resolve(fixture, headSha)).stdout)).toMatchObject({ state: "owner-accepted", closure: { blockers: [] } });
}, scenarioTimeout);

it.each([["singleton", false], ["errand", false], ["singleton", true], ["errand", true]] as const)(
  "offers a stop from the %s status after a hosted failure (held=%s)", async (vehicle, held) => {
  const fixture = await hostedCheckout(undefined, 5, vehicle);
  const prior = held ? await accept(fixture) : undefined;
  await fixture.rejectRequest();
  const target = fixture.action.target;
  const started = await fixture.request({
    launch: { ...await fixture.launchInput(), ...(vehicle === "singleton" ? { criteriaReaderUnavailable: true } : {}) },
    ...(prior === undefined ? {} : { additionalPassAuthorization: { target, lane: "standard", completedPasses: 0, nextPass: 1,
      basis: { kind: "accepted-stop", decisionKey: prior.reference.key } } }),
  });
  expect(JSON.parse(started.stdout), started.stdout + started.stderr).toMatchObject({ state: "terminal-failure" });
  const status = await fixture.status();
  const failure = JSON.parse(status.stdout).routedObligation;
  const heldPass = (await fixture.launches()).at(-1)?.value.codeRead?.heldPass;
  if (held) {
    expect(heldPass).toBeDefined();
    expect(failure.stopRemedy).toMatchObject({ text: expect.stringContaining(heldPass!),
      stdin: { terms: { heldPass } } });
  }
  expect(failure).toMatchObject({ state: "blocked", reason: "source-attempt-terminal",
    remedy: { text: expect.stringContaining("new head") },
    stopRemedy: { argv: ["arc", "review", "stop", "-"], stdin: { schemaVersion: 1, action: "offer" } },
  });
  const offered = await fixture.review(failure.stopRemedy.argv.slice(2, -1), failure.stopRemedy.stdin);
  expect(offered.exitCode, offered.stdout + offered.stderr).toBe(0);
  const accepted = await fixture.stop({ schemaVersion: 1, action: "accept", offerReference: JSON.parse(offered.stdout).payload.offerReference,
    judgment: { mode: "owner-accepted", covers: "The remaining review.", reason: "Proceed with the accepted change." } });
  expect(accepted.exitCode, accepted.stdout + accepted.stderr).toBe(0);
  const decisionKey = JSON.parse(accepted.stdout).payload.reference.key;
  expect(JSON.parse((await fixture.status()).stdout)).toMatchObject({
    routedObligation: { state: "settled", acceptedStop: { decisionKey } },
  });
  expect(JSON.parse((await resolve(fixture)).stdout)).toMatchObject({ state: "owner-accepted", closure: { blockers: [] } });
}, scenarioTimeout);

it("directs a marked pending look to cancel before resuming another source", async () => {
  const fixture = await hostedCheckout(undefined, 5, "errand", "delegated-agent, codex-pr");
  const { operation, result } = await pendingLocalLook(fixture, false, 1);
  await seedCancelMark(fixture, operation.operationId);
  const resumed = await fixture.resumeLocal(operation);
  const pin = `refs/arc/review/local/${operation.operationId}`;
  expect.soft(await fixture.git("for-each-ref", pin)).not.toBe("");
  expect.soft(JSON.parse(resumed.stdout)).toMatchObject({ error: { message: expect.stringContaining("arc review local cancel") } });
  const reduced = await fixture.reduceLocal(operation);
  expect.soft(JSON.parse(reduced.stdout)).toMatchObject({ error: { message: expect.stringContaining("arc review local cancel") } });
  const repeated = await fixture.prepareLocal({ launchId: (await fixture.launches())[0]?.value.id });
  expect.soft(JSON.parse(repeated.stdout)).toMatchObject({ error: { message: expect.stringContaining("arc review local cancel") } });
  const status = await fixture.status();
  expect.soft(JSON.parse(status.stdout).routedObligation).toMatchObject({ state: "blocked",
    detail: expect.stringMatching(/marked cancelled.*arc review local cancel/) });
  const refused = await fixture.attestLocal(result);
  expect.soft(JSON.parse(refused.stdout)).toMatchObject({ error: { message: expect.stringContaining("arc review local cancel") } });
  const launch = await fixture.launchInput();
  const held = await fixture.request({ launch });
  expect.soft(JSON.parse(held.stdout)).toMatchObject({ reason: "local-review-pending", operationId: operation.operationId,
    exits: [{ kind: "cancel" }] });
  expect(JSON.parse((await fixture.cancelLocal(operation)).stdout)).toMatchObject({ state: "cancelled" });
  expect(await fixture.git("for-each-ref", pin)).toBe("");
  const push = await fixture.resolve({ ...failedLocalPolicyRequest(fixture), attempts: [],
    errandAct: "push", localCodeReaderUnavailable: true });
  expect(JSON.parse(push.stdout), push.stdout + push.stderr).toMatchObject({
    state: "act-ready", nextAction: "push", closure: { blockers: [] },
  });
  const requested = await fixture.request({ launch });
  expect(JSON.parse(requested.stdout), requested.stdout + requested.stderr).toMatchObject({ state: "requested" });
}, scenarioTimeout);

async function seedCancelMark(fixture: Fixture, operationId: string) {
  const state = (await fixture.inFlight.readOperation(operationId)).state;
  if (state?.kind !== "local-review") throw new Error("Expected a pending look");
  const decisions = createReviewDecisionPort(fixture.store, fixture.workItem);
  return decisions.create(localCancellationDecision(state, new Date().toISOString()));
}

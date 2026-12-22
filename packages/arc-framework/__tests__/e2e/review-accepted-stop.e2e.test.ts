import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { canonicalDigest } from "../../src/lib/kernel/index.js";
import { approveDispositionState } from "../../src/scripts/review-gate/core/dispositions.js";
import { RespondEnvelopeSchema } from "../../src/scripts/review-gate/core/review-command-envelope.js";
import { HostedAwaitCommandResultSchema } from "../../src/scripts/review-gate/hosted/await.js";
import { deriveLocalReviewTarget } from "../../src/scripts/review-gate/hosts/local/repository-target.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { responsePolicyRequest } from "../fixtures/review-response-policy.js";
import { withReviewReport } from "../fixtures/review-report-input.js";
import {
  hostedCheckout, identity, interruptedExit, repositoryId, requestResult, seedConcludedLocalRead, timestamp,
} from "../helpers/hosted-admission-e2e.js";
import { continuation } from "../helpers/review-protocol.js";
import { readResult } from "../helpers/review-closure-e2e.js";
import { localReviewResult, type PreparedLocalReview } from "../helpers/in-process-review.js";

type Fixture = Awaited<ReturnType<typeof hostedCheckout>>;

// hosted Windows runs these up to six times slower than Linux, whose slowest case takes 25 s
const caseTimeout = 180_000;
const scenarioTimeout = 360_000;

const standardReview = { obligation: "required", reasons: ["sensitive-change-set"], count: 1, retrigger: "full-final",
  rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest };

async function accept(fixture: Fixture, terms?: unknown) {
  const offer = await fixture.stop({ schemaVersion: 1, action: "offer", terms });
  expect(offer.exitCode, offer.stdout + offer.stderr).toBe(0);
  const request = { schemaVersion: 1, action: "accept", ...JSON.parse(offer.stdout).payload, judgment: {
    mode: "owner-accepted", covers: "The remaining review.", reason: "Proceed with the accepted change.",
  } };
  const answer = await fixture.stop(request);
  expect(answer.exitCode, answer.stdout + answer.stderr).toBe(0);
  return { ...JSON.parse(answer.stdout).payload, offerDisclosure: JSON.parse(offer.stdout).disclosure, request };
}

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
  const review = HostedAwaitCommandResultSchema.parse(JSON.parse(result.stdout));
  if (review.state !== "findings" || review.responseSourceRef === undefined) throw new Error(result.stdout);
  expect(review.findings).toHaveLength(2);
  const source = { kind: "hosted" as const, attemptRef: review.responseSourceRef };
  const proposal = fixProposal(review.findings);
  const proposed = await fixture.respond(withReviewReport({ schemaVersion: 1, source, proposal }));
  const offer = RespondEnvelopeSchema.parse(JSON.parse(proposed.stdout));
  if (offer.state !== "awaiting-approval") throw new Error(proposed.stdout);
  const dispositions = approveDispositionState({ proposed: offer.payload.proposal, approvedBy: identity, approvedAt: timestamp });
  const policyRequest = await responsePolicyRequest(fixture.cwd, source);
  const response = await fixture.respond(withReviewReport({ schemaVersion: 1, source, dispositions, policyRequest }));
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
  const acceptance = await fixture.stop({ schemaVersion: 1, action: "accept", offer,
    offerId: canonicalDigest({ domain: "arc.review.stop-offer/v1", offer }), judgment: {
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
  const offer = RespondEnvelopeSchema.parse(JSON.parse(proposed.stdout));
  if (offer.state !== "awaiting-approval") throw new Error(proposed.stdout + proposed.stderr);
  const successor = approveDispositionState({ approvedBy: identity, approvedAt: timestamp, proposed: offer.payload.proposal });
  const approved = await fixture.respond(withReviewReport({
    schemaVersion: 1, source, supersedes, policyRequest, dispositions: successor,
  }));
  expect(JSON.parse(approved.stdout), approved.stdout + approved.stderr).toMatchObject({
    state: "ready-to-fix", payload: { supersession: { status: "published",
      predecessorDispositionSetId: dispositionSetId, successorDispositionSetId: successor.dispositionSet.dispositionSetId } },
  });
  const replay = await fixture.respond(withReviewReport({
    schemaVersion: 1, source, supersedes, policyRequest, dispositions: successor,
  }));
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
  const prepared = await fixture.prepareLocal();
  expect(JSON.parse(prepared.stdout), prepared.stdout + prepared.stderr).toMatchObject({
    state: "ready", payload: { reviewerPayload: { readInput: {
      wholeChange: [fixture.mergeBase, headSha],
      difference: { commits: [fixture.headSha, headSha], trees: refused.closure.comparison.trees, conflictedPaths: [] },
    } } },
  });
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
  const stop = await accept(fixture);
  const accepted = { kind: "holds", decisionKey: stop.reference.key,
    risk: { outcome: "accepted-risk", reason: stop.decision.choice.reason, acceptedPassCount: 0 } };
  const status = async () => JSON.parse((await fixture.status()).stdout);
  expect.soft(await status()).toMatchObject({ routedObligation: { state: "settled", acceptedStop: accepted } });
  const tip = await fixture.advanceBase();
  await fixture.reportHead(fixture.headSha, tip);
  expect(await status()).toMatchObject({ routedObligation: { state: "settled", acceptedStop: accepted } });
}, caseTimeout);

async function pendingLocalLook(fixture: Fixture) {
  const prepared = await fixture.prepareLocal({ launch: await fixture.launchInput() });
  expect(prepared.exitCode, prepared.stdout + prepared.stderr).toBe(0);
  const payload = JSON.parse(prepared.stdout).payload as PreparedLocalReview;
  return { operation: { schemaVersion: 1, ...continuation(payload) }, result: {
    ...localReviewResult(payload, "completed-local", []), ...continuation(payload),
  } };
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
  requestResult(await fixture.request({ launch: await fixture.launchInput() }));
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

import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it } from "vitest";
import { canonicalDigest } from "../../src/lib/kernel/index.js";
import { OwnerIdentitySchema } from "../../src/lib/store/identity.js";
import { HostedAwaitCommandResultSchema, HostedAwaitResultSchema } from "../../src/scripts/review-gate/hosted/await.js";
import { withReviewReport } from "../fixtures/review-report-input.js";
import { responsePolicyRequest } from "../fixtures/review-response-policy.js";
import { approveDispositionState } from "../../src/scripts/review-gate/core/dispositions.js";
import { hostedAwaitAction } from "../../src/scripts/review-gate/hosted/request.js";
import { LaneAttemptSchema } from "../../src/scripts/review-gate/core/operation-state-schema.js";
import { bindNativeReviewOperationReference } from "../../src/scripts/review-gate/core/review-operation-reference.js";
import { acknowledgeHostedRequest, recordHostedRequestAdmission } from "../../src/scripts/review-gate/lane-progress-hosted-request.js";
import { HostedRequestOwnerIndex } from "../../src/scripts/review-gate/hosts/local/hosted-request-owner-index.js";
import { createHostedHandleFixture } from "../fixtures/hosted-review.js";
import { readLaneProgress, readLaneProgressOwner, recordLaneAttempt } from "../../src/scripts/review-gate/lane-progress.js";
import { createReviewDecisionPort } from "../../src/lib/store/kinds/review/decision/access.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { localOutcome } from "../fixtures/review-outcome.js";
import { createReviewLaunch, listReviewLaunches } from "../../src/lib/store/kinds/review/launch/access.js";
import { readLatestReviewStartingPoint } from "../../src/lib/store/kinds/review/launch/starting-point.js";
import { reviewLaunchRequestId, reviewOutcomeLaunchRequestId } from "../../src/lib/store/kinds/review/launch/request-id.js";
import { projectHostedReservationDischarge } from "../../src/scripts/review-gate/policy/hosted-reservation-discharge.js";
import { createStandardReviewReservation } from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { resolveEvidenceBoundReviewPolicy } from "../../src/scripts/review-gate/policy/review-policy-evidence.js";
import { createReviewStatusPort } from "../../src/scripts/review-gate/status-composition.js";
import { continuation, localPrepareRequest } from "../helpers/review-protocol.js";
import { ReviewCommandReads } from "../../src/scripts/review-gate/runtime/command-reads.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { observeHostedCompletion } from "../../src/scripts/review-gate/runtime/hosted-completion-observation.js";
import { adversarialPassFixture } from "../fixtures/review-adversarial-pass.js";
import { approveScenarioResponse, attestRead, olderCandidate, prepareRead, readResult } from "../helpers/review-closure-e2e.js";
import { readStoreRecord, seedStore } from "../helpers/store/seed-store.js";
import {
  slug, identity, branch, claimId, repositoryId, repository, pullRequest, timestamp, testTimeout, maxPasses,
  interruptedExit, type ReceiptChanges, hostedCheckout, requestFromOlderAdmission, requestResult, seedConcludedLocalRead, seedSingletonPredecessor
} from "../helpers/hosted-admission-e2e.js";
import { HostedAwaitPrintedResultSchema } from "../../src/scripts/review-gate/hosted/hosted-continuations.js";
import { printedRespond } from "../helpers/printed-respond.js";
import { timeLimit } from "../helpers/time-limit.js";

const laneBarTimeout = timeLimit("derived332526ms");

it("refuses hosted coverage when the remote adopts a reviewed commit during polling", async () => {
  const fixture = await hostedCheckout("base-advances-cleanly");
  const request = requestResult(await fixture.request({ launch: await fixture.launchInput() }));
  const nextTip = await fixture.git("commit-tree", `${fixture.baseTipSha}^{tree}`, "-p", fixture.baseTipSha,
    "-p", fixture.readTarget.headSha, "-m", "Adopt the reviewed commit on the remote");
  await fixture.deliverReceipt({ nextTip });
  expect(await fixture.git("rev-parse", "origin/main")).toBe(fixture.baseTipSha);
  const result = readResult(await fixture.awaitReview(request.action), 0);
  expect(result).toMatchObject({ state: "clean", completion: {
    kind: "refused-completion", reason: "merge-base-changed", observation: { baseTipSha: nextTip },
  } });
}, testTimeout);

it("reports whether the admitted singleton comparison shown to the hosted reader held a design copy on await and replay", async () => {
  const fixture = await hostedCheckout(undefined, maxPasses, "singleton");
  const requested = requestResult(await fixture.request({ launch: await fixture.launchInput() }));
  await fixture.deliverReceipt({});
  for (const call of ["await", "replay"]) {
    const result = await fixture.awaitReview(requested.action);
    expect(result.exitCode, `${call}: ${result.stdout}${result.stderr}`).toBe(0);
    expect(JSON.parse(result.stdout)).toMatchObject({ state: "clean", reviewCopyInDiff: "not-held" });
  }
}, testTimeout);

it("observes a hosted completion behind an earlier store capture", async () => {
  const fixture = await hostedCheckout();
  const command = new ReviewCommandReads(fixture.exec);
  const reads = command.forCheckout(fixture.cwd);
  await command.run(async () => {
    expect(await listReviewLaunches(reads.store, fixture.workItem)).toEqual([]);
    const requested = requestResult(await fixture.request({ launch: await fixture.launchInput() }));
    const tip = await fixture.completeOnBase();
    const completed = await fixture.awaitReview(requested.action);
    expect(completed.exitCode, completed.stdout + completed.stderr).toBe(0);
    const terminal = HostedAwaitCommandResultSchema.parse(JSON.parse(completed.stdout));
    if (terminal.state !== "clean") throw new Error(completed.stdout);
    const { completion, responseSourceRef, hostedResultId, attempt, reviewCopyInDiff, requiredChecks, requiredChecksDetail,
      hostReview, ...observed } = terminal;
    expect(reviewCopyInDiff).toBe("not-held");
    void [completion, responseSourceRef, hostedResultId, attempt, requiredChecks, requiredChecksDetail, hostReview];
    const context = { cwd: fixture.cwd, exec: reads.exec, reads, store: reads.store, workItem: fixture.workItem };
    const { family } = createReviewCompositionContext(context);
    const result = await observeHostedCompletion({ ...context, family }, {
      readPullRequestCoordinates: async () => ({ pullRequestHeadSha: fixture.headSha, pullRequestBase: "main" }),
    }, HostedAwaitResultSchema.parse(observed));
    expect(result).toMatchObject({ state: "clean", completion: { kind: "starting-point", observation: { baseTipSha: tip } } });
  });
}, testTimeout);

it("reads a hand-resolved base merge on an awaiting Errand before its push", async () => {
  const fixture = await hostedCheckout(undefined, maxPasses, "awaiting-errand", "codex-pr, delegated-agent");
  const { git, cwd } = fixture;
  await git("switch", "--detach", fixture.baseTipSha);
  await writeFile(join(cwd, "change.ts"), "export const value = false;\n");
  await git("add", "change.ts");
  await git("commit", "-m", "Add the base version of the change");
  await git("push", "origin", "HEAD:main");
  await git("fetch", "origin", "main");
  await git("switch", branch);
  await expect(git("merge", "origin/main")).rejects.toThrow("CONFLICT");
  await writeFile(join(cwd, "change.ts"), "export const value = Boolean(process.env.VALUE);\n");
  await git("add", "change.ts");
  await git("commit", "-m", "Resolve the base conflict");
  const ahead = await git("rev-parse", "HEAD");
  const status = await fixture.statusAt(ahead);
  expect(status.exitCode, status.stdout + status.stderr).toBe(0);
  expect(JSON.parse(status.stdout)).toMatchObject({ state: "review-required", nextAction: "run-review",
    target: { headSha: ahead }, requiredChecks: "unavailable" });
  expect(await git("ls-remote", "--heads", "origin", `refs/heads/${branch}`)).toBe(`${fixture.headSha}\trefs/heads/${branch}`);
  await git("push", "origin", branch);
  await fixture.reportHead(ahead);
  const published = JSON.parse((await fixture.statusAt(ahead)).stdout);
  expect(published).toMatchObject({ state: "review-required", nextAction: "run-review", target: { headSha: ahead } });
  expect(published).not.toHaveProperty("localReadRequired");
}, testTimeout);

it("prepares a delegated local read at an unpushed head ahead of the open request", async () => {
  const fixture = await hostedCheckout();
  await writeFile(join(fixture.cwd, ".arc", "system", "arc-config.yml"),
    "branch.base: main\nreview.standard_sources: [delegated-agent]\n");
  await writeFile(join(fixture.cwd, "change.ts"), "export const value = false;\n");
  await fixture.git("commit", "-am", "Advance the local branch");
  const ahead = await fixture.git("rev-parse", "HEAD");
  const prepared = await fixture.prepareLocal();
  expect(prepared.exitCode, prepared.stdout + prepared.stderr).toBe(0);
  const result = JSON.parse(prepared.stdout);
  expect(result).toMatchObject({ state: "ready", nextAction: "launch-review", payload: { target: { headSha: ahead } } });
  const cancelled = await fixture.cancelLocal({ schemaVersion: 1, ...continuation(result.payload) });
  expect(JSON.parse(cancelled.stdout)).toMatchObject({ state: "cancelled" });
  expect(await fixture.dispatches()).toBe("");
}, testTimeout);

const needsPublication = { state: "blocked", nextAction: "stop", detail: expect.stringContaining("published"),
  routedObligation: { laterRead: { kind: "hosted", sources: ["codex-pr"] } } };

it("requires live remote publication before hosted admission", async () => {
  const fixture = await hostedCheckout();
  await fixture.git("commit", "--allow-empty", "-m", "Advance the local branch");
  const headSha = await fixture.git("rev-parse", "HEAD");
  const status = await fixture.statusAt(headSha);
  expect(JSON.parse(status.stdout)).toMatchObject(needsPublication);
  await fixture.reportHead(headSha);
  const request = { target: { repository, pullRequest, headSha } };
  const refused = await fixture.request(request);
  expect(refused.exitCode, refused.stdout + refused.stderr).toBe(1);
  expect(JSON.parse(refused.stdout)).toMatchObject({
    error: { message: expect.stringContaining("remote branch ref does not match the exact head") },
  });
  expect(await fixture.dispatches()).toBe("");
  await fixture.git("push", "origin", branch);
  const admitted = await fixture.request(request);
  expect(admitted.exitCode, admitted.stdout + admitted.stderr).toBe(0);
  expect(await fixture.dispatches()).toBe("request");
}, testTimeout);

it.each(["diverged", "unrelated"])("refuses a %s live remote even when the retained pull request is an ancestor", async (history) => {
  const fixture = await hostedCheckout(undefined, maxPasses, "awaiting-errand");
  await fixture.git("commit", "--allow-empty", "-m", "Advance the local branch");
  const local = await fixture.git("rev-parse", "HEAD");
  const parents = history === "diverged" ? ["-p", fixture.headSha] : [];
  const remote = await fixture.git("commit-tree", `${fixture.headSha}^{tree}`, ...parents, "-m", "Advance the remote branch");
  await fixture.git("push", "--force", "origin", `${remote}:refs/heads/${branch}`);
  expect(JSON.parse((await fixture.statusAt(local)).stdout)).toMatchObject({ state: "blocked", nextAction: "stop",
    detail: expect.stringContaining(remote), remedy: { argv: expect.arrayContaining(["status"]) } });
  await fixture.git("merge", "--no-edit", "--allow-unrelated-histories", remote);
  const reconciled = await fixture.git("rev-parse", "HEAD");
  expect(JSON.parse((await fixture.statusAt(reconciled)).stdout)).toMatchObject(needsPublication);
}, testTimeout);

it.each(["repository", "base"])("refuses a foreign %s and accepts the corrected status target", async (field) => {
  const fixture = await hostedCheckout(undefined, maxPasses, "awaiting-errand");
  await fixture.git("commit", "--allow-empty", "-m", "Advance the local branch");
  const headSha = await fixture.git("rev-parse", "HEAD");
  if (field === "base") await fixture.retarget();
  const status = await fixture.statusAt(headSha, field === "repository" ? "owner/foreign" : repository);
  expect(JSON.parse(status.stdout)).toMatchObject({ state: "blocked",
    detail: expect.stringContaining(field === "base" ? "different base" : "repository") });
  if (field === "base") await fixture.retargetToMain();
  expect(JSON.parse((await fixture.statusAt(headSha)).stdout)).toMatchObject(needsPublication);
}, testTimeout);

it("refuses to report the local head under another Errand claim generation", async () => {
  const fixture = await hostedCheckout(undefined, maxPasses, "awaiting-errand");
  await fixture.git("commit", "--allow-empty", "-m", "Advance the local branch");
  const headSha = await fixture.git("rev-parse", "HEAD");
  const workItem = OwnerIdentitySchema.parse({ ...fixture.workItem, uid: "7a84b5ee-1f83-4fb4-9c4b-843c94241581" });
  const candidate = { number: pullRequest, url: `https://github.com/${repository}/pull/${pullRequest}`, state: "OPEN",
    baseRefName: "main", headRefName: branch, headRefOid: fixture.headSha };
  const result = await createReviewStatusPort({ cwd: fixture.cwd, store: fixture.store, workItem,
    exec: (command, args, options) => command === "git" ? fixture.exec(command, args, options)
      : Promise.resolve({ stdout: JSON.stringify(args[1] === "list" ? [candidate] : { ...candidate, isCrossRepository: false }) }),
  }).observe({ repository, headRef: branch, headSha });
  expect(result.routedObligation).toMatchObject({ state: "blocked", detail: expect.stringContaining("another claim generation") });
  expect(JSON.parse((await fixture.statusAt(headSha)).stdout)).toMatchObject(needsPublication);
}, testTimeout);

it.each(["errand", "singleton"] as const)("reports no read owed for a clean and equal local merge on %s", async (vehicle) => {
  const fixture = await hostedCheckout(undefined, maxPasses, vehicle);
  const requested = await fixture.request({ launch: { ...await fixture.launchInput(),
    ...(vehicle === "singleton" ? { criteriaReaderUnavailable: true } : {}) } });
  expect(requested.exitCode, requested.stdout + requested.stderr).toBe(0);
  await fixture.deliverReceipt({});
  const completed = await fixture.awaitReview(JSON.parse(requested.stdout).action);
  expect(JSON.parse(completed.stdout)).toMatchObject({ state: "clean", completion: { kind: "starting-point" } });
  const before = await fixture.launches();
  const base = await fixture.advanceBase();
  await fixture.git("merge", "--no-edit", base);
  const ahead = await fixture.git("rev-parse", "HEAD");
  const status = await fixture.statusAt(ahead);
  expect(JSON.parse(status.stdout)).toMatchObject({ state: "local-review-current", nextAction: "none",
    localReadRequired: false, currentBaseOid: base, requiredChecks: "unavailable", target: { headSha: ahead } });
  expect(await fixture.launches()).toEqual(before);
  await writeFile(join(fixture.cwd, "change.ts"), "export const value = false;\n");
  await fixture.git("commit", "-am", "Change the reviewed result");
  const changed = await fixture.git("rev-parse", "HEAD");
  expect(JSON.parse((await fixture.statusAt(changed)).stdout)).toMatchObject({ state: "blocked", nextAction: "stop",
    routedObligation: { laterRead: { kind: "hosted", sources: ["codex-pr"], coverage: "complete", scope: "whole-target" } } });
  expect(await fixture.launches()).toEqual(before);
}, testTimeout);

it("requires the author's walk on an unpushed singleton head with code review off", async () => {
  const fixture = await hostedCheckout(undefined, maxPasses, "singleton", "", undefined, true, true);
  await fixture.git("commit", "--allow-empty", "-m", "Advance the local branch");
  const headSha = await fixture.git("rev-parse", "HEAD");
  expect(readResult(await fixture.statusAt(headSha), 0)).toMatchObject({ state: "blocked", nextAction: "stop",
    target: { headSha }, detail: expect.stringContaining("Record the author's criteria walk"),
    remedy: { argv: ["arc", "review", "pre-publication", fixture.workItem.name] } });
}, testTimeout);

it("uses a credited hosted pair ahead of an older local pair", async () => {
  const fixture = await hostedCheckout("base-advances-cleanly");
  await seedConcludedLocalRead(fixture);
  const request = await fixture.request({ launch: await fixture.launchInput() });
  expect(request.exitCode, request.stdout + request.stderr).toBe(0);
  await fixture.completeOnBase();
  const completed = await fixture.awaitReview(JSON.parse(request.stdout).action);
  expect(completed.exitCode, completed.stdout + completed.stderr).toBe(0);
  expect(await readLatestReviewStartingPoint({ ...fixture, owner: fixture.workItem, repositoryId })).toEqual({
    kind: "read", startingPoint: { diffBaseSha: fixture.mergeBase, headSha: fixture.headSha },
  });
}, testTimeout);

it("settles a singleton's hosted reservation after a clean ordered local read at the ceiling", async () => {
  const fixture = await hostedCheckout("base-advances-cleanly", 1, "singleton", "codex-pr, delegated-agent");
  const first = requestResult(await fixture.request({ launch: { ...await fixture.launchInput(), criteriaReaderUnavailable: true } }));
  await fixture.deliverReceipt({});
  const completed = readResult(await fixture.awaitReview(first.action), 0);
  expect(completed).toMatchObject({ state: "clean", completion: { kind: "starting-point" } });
  const deletion = await fixture.git("commit-tree", `${fixture.baseTipSha}^{tree}`, "-p", fixture.baseTipSha,
    "-p", fixture.readTarget.headSha, "-m", "Adopt and drop the previously read content");
  await fixture.git("push", "origin", `${deletion}:main`);
  await fixture.git("fetch", "origin", "main");
  await fixture.reportHead(fixture.headSha, deletion);
  const prepared = await prepareRead(fixture.review, { ...localPrepareRequest(),
    routingFacts: { ...localPrepareRequest().routingFacts, reviewRisk: "sensitive" } }, "incremental");
  await attestRead(fixture.review, prepared, "local-read-after-hosted-reservation");
  expect(await fixture.launchedProgress()).toMatchObject({ completePasses: 1, completedPasses: 2 });
  const { obligation, reasons, count, retrigger, rubricVersion, rubricDigest } = first.handle.admission.requirement;
  const resolved = readResult(await fixture.resolve({ schemaVersion: 1, lane: "standard", target: fixture.action.target,
    standardReview: { obligation, reasons, count, retrigger, rubricVersion, rubricDigest }, attempts: [], completedPasses: 0 }), 0);
  expect(resolved, JSON.stringify(resolved)).toMatchObject({ closure: { blockers: [], codeBar: {
    critical: 0, major: 0, throughProducerId: prepared.operationId, completeProducerId: completed.attempt.reviewOperationId,
  } } });
  const settled = readResult(await fixture.status(), 0);
  expect(settled, JSON.stringify(settled)).toMatchObject({ routedObligation: { state: "settled" } });
  expect(await fixture.dispatches()).toBe("request");
}, laneBarTimeout);

it("holds a singleton's accepted stop ahead of a later hosted request", async () => {
  const fixture = await hostedCheckout("base-advances-cleanly", maxPasses, "singleton", "codex-pr", undefined, true);
  await seedSingletonPredecessor(fixture);
  const offered = await fixture.stop({ schemaVersion: 1, action: "offer" });
  expect(offered.exitCode, offered.stdout + offered.stderr).toBe(0);
  const stopped = await fixture.stop({ schemaVersion: 1, action: "accept", offerReference: JSON.parse(offered.stdout).payload.offerReference,
    judgment: { mode: "owner-accepted", covers: "The difference from the earlier read.", reason: "Accept the remaining review risk." } });
  expect(JSON.parse(stopped.stdout), stopped.stdout + stopped.stderr).toMatchObject({ state: "owner-accepted" });
  const before = await fixture.claims();
  const request = await fixture.request({ launch: { ...await fixture.launchInput(), localCodeReaderUnavailable: true } });
  expect(request.exitCode, request.stdout + request.stderr).toBe(1);
  expect(await fixture.claims()).toEqual(before);
  expect(await fixture.dispatches()).toBe("");
}, testTimeout);

it("keeps a refused look's findings and earlier pair after the pass is spent", async () => {
  const fixture = await hostedCheckout("base-advances-cleanly");
  await seedConcludedLocalRead(fixture);
  const request = await fixture.request({ launch: await fixture.launchInput() });
  expect(request.exitCode, request.stdout + request.stderr).toBe(0);
  const { action, handle } = JSON.parse(request.stdout);
  await fixture.deliverReceipt({ baseAfterReceipt: "other-base", finding: true });
  const completed = await fixture.awaitReview(action);
  expect(completed.exitCode, completed.stdout + completed.stderr).toBe(0);
  const reply = JSON.parse(completed.stdout);
  expect.soft(reply).toMatchObject({ state: "findings", nextAction: "triage", completion: {
    kind: "refused-completion", countsPass: true,
  }, findings: [{ severity: "major", locus: "change.ts:1" }] });
  const result = await fixture.resultReader.readResult(reply.attempt.reviewOperationId);
  expect.soft(result).toMatchObject({ admission: { effectiveCoverage: null }, findings: [{ locus: "change.ts:1" }] });
  const progress = await readLaneProgressOwner(fixture.inFlight, { repositoryId, headSha: fixture.headSha,
    lineage: handle.admission.lineage, lane: "standard",
  });
  expect.soft(progress).toMatchObject({ completedPasses: 2, attempts: expect.arrayContaining([
    expect.objectContaining({ outcome: "findings", logicalPass: 2, terminalProducer: true }),
  ]) });
  expect(await readLatestReviewStartingPoint({ ...fixture, owner: fixture.workItem, repositoryId })).toEqual({
    kind: "read", startingPoint: { diffBaseSha: fixture.readTarget.diffBaseSha, headSha: fixture.readTarget.headSha },
  });
  const { standardReview } = fixture.action.vehicle?.kind === "errand" ? fixture.action.vehicle : {};
  if (standardReview === undefined) throw new Error("Expected the Errand policy");
  await fixture.git("commit", "--allow-empty", "-m", "Move past the refused review");
  const headSha = await fixture.git("rev-parse", "HEAD");
  const resolve = await fixture.resolve({ schemaVersion: 1, lane: "standard", target: { repository, pullRequest, headSha },
    standardReview, completedPasses: 0, attempts: [] });
  expect(JSON.parse(resolve.stdout), resolve.stdout + resolve.stderr).toMatchObject({
    state: "closure-open",
    closure: { blockers: [{ kind: "findings-undisposed", headSha: fixture.headSha, producerId: reply.attempt.reviewOperationId }] },
  });
}, testTimeout);

it("shows the standing code bar on an earlier hosted findings ask", async () => {
  const fixture = await hostedCheckout("base-advances-cleanly", maxPasses, "errand", "codex-pr, delegated-agent");
  const requested = requestResult(await fixture.request({ launch: await fixture.launchInput() }));
  await fixture.deliverReceipt({ baseAfterReceipt: "other-base", finding: true });
  const returned = await fixture.awaitReview(requested.action);
  const review = HostedAwaitPrintedResultSchema.parse(JSON.parse(returned.stdout));
  if (review.state !== "findings" || review.responseSourceRef === undefined) throw new Error(returned.stdout);
  const retained = await seedConcludedLocalRead(fixture, { logicalPass: 2, target: requested.handle.admission.reviewTarget });
  const source = { kind: "hosted" as const, attemptRef: review.responseSourceRef };
  const forecast = await fixture.resolve(await responsePolicyRequest(fixture.cwd, source, repository));
  const codeBar = { critical: 0, major: 0, throughProducerId: retained.attemptId, completeProducerId: retained.attemptId };
  expect(readResult(forecast, 0)).toMatchObject({ closure: { codeBar } });
  const proposed = await fixture.respond(withReviewReport({ schemaVersion: 1, source,
    proposal: { severityGatingPolicy: { minorGating: "record-only" },
      findings: review.findings.map(finding => ({ findingId: finding.findingId, sourceVerification: "verified",
        verifiedSeverity: finding.severity, verificationRefs: ["source:change.ts:1"], disposition: "defer",
        title: "Preserve the default", issue: "The suggested alternative changes the result.", rationale: "The default is intentional.",
        recommendation: "Preserve the public default.", openQuestions: [] })) },
  }));
  expect(readResult(proposed, 0)).toMatchObject({ state: "awaiting-approval", payload: { closure: { codeBar } } });
}, timeLimit("derived332526ms"));

it.each([maxPasses, 1])("offers the hosted fix read before approval at a ceiling of %s and keeps it open before performance", async ceiling => {
  const fixture = await hostedCheckout(undefined, ceiling);
  const request = requestResult(await fixture.request({ launch: await fixture.launchInput() }));
  await fixture.deliverReceipt({ finding: true });
  const returned = await fixture.awaitReview(request.action);
  const review = HostedAwaitPrintedResultSchema.parse(JSON.parse(returned.stdout));
  if (review.state !== "findings" || review.responseSourceRef === undefined || !("reviewOperationId" in review.attempt)) {
    throw new Error(JSON.stringify(review));
  }
  const source = { kind: "hosted" as const, attemptRef: review.responseSourceRef };
  const proposed = await fixture.respond(withReviewReport({
    schemaVersion: 1, source, proposal: { severityGatingPolicy: { minorGating: "record-only" },
      findings: review.findings.map(finding => ({ findingId: finding.findingId, sourceVerification: "verified",
        verifiedSeverity: "minor", verificationRefs: ["source:change.ts:1"], disposition: "fix",
        title: "Correct the default", issue: "The default changes the public result.", rationale: "The source shows the wrong default.",
        recommendation: "Restore the public default.", openQuestions: [] })) },
  }));
  const offer = printedRespond(JSON.parse(proposed.stdout));
  if (offer.state !== "awaiting-approval") throw new Error(proposed.stdout);
  expect(offer.payload.provisionalPassAssessment).toMatchObject({
    capPosition: ceiling === 1 ? "at-ceiling" : "below-ceiling",
    fixConsequence: ceiling === 1 ? { kind: "ceiling-decision" } : { kind: "next-pass", coverage: "complete" },
    laneOffer: { critical: 0, major: 0, closeOnLocalFixReads: false, acceptedStop: true,
      completePass: { sources: ["codex-pr"], ceilingOverrideRequired: ceiling === 1 } },
  });
  const dispositions = approveDispositionState({ proposed: offer.payload.proposal, approvedBy: identity, approvedAt: timestamp });
  const policyRequest = await responsePolicyRequest(fixture.cwd, source, repository);
  const response = await fixture.respond(withReviewReport({ schemaVersion: 1, source, dispositions, policyRequest }));
  expect(JSON.parse(response.stdout), response.stdout + response.stderr).toMatchObject({ state: "ready-to-fix" });
  const resolved = await fixture.resolve({ ...policyRequest, attempts: [], completedPasses: 0 });
  expect(JSON.parse(resolved.stdout), resolved.stdout + resolved.stderr).toMatchObject({
    state: "closure-open",
    closure: { blockers: [{ kind: "response-unperformed", producerId: review.attempt.reviewOperationId,
      dispositionSetId: dispositions.dispositionSet.dispositionSetId }] },
  });
}, laneBarTimeout);

it.each(["reject", "fix", "carry"] as const)("disposes a refused hosted finding after movement with %s", async scenario => {
  const fixture = await hostedCheckout();
  const disposition = scenario === "carry" ? "fix" : scenario;
  const prior = scenario === "carry" ? await seedConcludedLocalRead(fixture) : undefined;
  const request = requestResult(await fixture.request({ launch: await fixture.launchInput(),
    ...(prior === undefined ? {} : { additionalPassAuthorization: { target: fixture.action.target, lane: "standard",
      precedingProducerId: prior.attemptId, completedPasses: 1, nextPass: 2 } }) }));
  await fixture.deliverReceipt({ baseAfterReceipt: "other-base", finding: true });
  const returned = await fixture.awaitReview(request.action);
  const review = HostedAwaitPrintedResultSchema.parse(JSON.parse(returned.stdout));
  if (review.state !== "findings" || review.responseSourceRef === undefined) throw new Error(returned.stdout);
  const source = { kind: "hosted" as const, attemptRef: review.responseSourceRef };
  if (scenario === "carry") await writeFile(join(fixture.cwd, "change.ts"), "export const value = false;\n");
  await fixture.git("commit", "--allow-empty", "-am", "Move after the refused completion");
  const proposed = await fixture.respond(withReviewReport({
    schemaVersion: 1, source,
    proposal: { severityGatingPolicy: { minorGating: "record-only" },
      findings: review.findings.map(finding => ({ findingId: finding.findingId, sourceVerification: "verified",
        verifiedSeverity: finding.severity, verificationRefs: ["source:change.ts:1"], disposition,
        title: "Preserve the default", issue: "The suggested alternative changes the result.", rationale: "The default is intentional.",
        recommendation: "Preserve the public default.", openQuestions: [] })) },
  }));
  expect(JSON.parse(proposed.stdout), proposed.stdout + proposed.stderr).toMatchObject({
    state: "awaiting-approval", payload: { approvalPolicyBinding: { headSha: fixture.headSha } },
  });
  const offer = printedRespond(JSON.parse(proposed.stdout));
  if (offer.state !== "awaiting-approval") throw new Error(proposed.stdout);
  const dispositions = approveDispositionState({ proposed: offer.payload.proposal, approvedBy: identity, approvedAt: timestamp });
  const policyRequest = await responsePolicyRequest(fixture.cwd, source, repository);
  const response = await fixture.respond(withReviewReport({ schemaVersion: 1, source, dispositions, policyRequest }));
  const released = JSON.parse(response.stdout) as { payload: { fixRound?: string }; continuation: { stdin: object } };
  expect(released, response.stdout + response.stderr).toMatchObject({ state: disposition === "fix" ? "ready-to-fix" : "settled" });
  const resolveCurrent = async (resume = false) => {
    const headSha = await fixture.git("rev-parse", "HEAD");
    const resolved = await fixture.resolve({ ...policyRequest, target: { ...policyRequest.target, headSha },
      ...(resume ? {} : { attempts: [], completedPasses: 0 }) });
    return JSON.parse(resolved.stdout) as unknown;
  };
  if (disposition === "reject") {
    expect(await resolveCurrent()).toMatchObject({ closure: { blockers: [] } });
    return;
  }
  await writeFile(join(fixture.cwd, "change.ts"), `export const value = ${scenario === "carry" ? "true" : "false"};\n`);
  await fixture.git("commit", "-am", "Apply the approved finding fix");
  const checkResult = readResult(await fixture.run(["check", "new-head", "--from", fixture.headSha, "--json"]), 0);
  // the older head's concluded pass is answered through the release's fix round, which names the fix and the next read
  const { fixRound } = released.payload;
  expect(released.continuation).toMatchObject({ argv: ["arc", "review", "respond", "-"], stdin: { schemaVersion: 1, fixRound } });
  const performed = await fixture.respond({ ...released.continuation.stdin, verifiedFix: { checkResult } });
  const advanced = JSON.parse(performed.stdout) as { continuation: { argv: string[]; stdin: unknown }; retry?: { stdin: unknown } };
  expect(advanced, performed.stdout + performed.stderr).toMatchObject({ state: "errand-advanced", payload: { fixRound } });
  const fixHead = await fixture.git("rev-parse", "HEAD");
  const result = await fixture.dispositions.list();
  expect(result).toMatchObject({ status: "complete", records: [{ value: { performance: {
    originatingHeadSha: fixture.headSha, producedHeadSha: await fixture.git("rev-parse", "HEAD"),
  } } }] });
  if (scenario === "carry") {
    // the held pass names its own complete request, and the lane's recheck stays the return
    expect(advanced).toMatchObject({ continuation: { argv: ["arc", "review", "hosted", "request", "-"],
      stdin: { target: { headSha: fixHead }, coverage: "complete", vehicle: { kind: "errand" }, launch: { purpose: "follow-up" } } },
    retry: { argv: ["arc", "review", "resolve", "-"], stdin: { target: { headSha: fixHead }, attempts: [] } } });
    expect(JSON.parse((await fixture.resolve(advanced.retry?.stdin)).stdout)).toMatchObject({ closure: { blockers: [
      { kind: "additional-pass-owed", producerId: prior?.attemptId },
    ] } });
    return;
  }
  expect(advanced.continuation).toMatchObject({ argv: ["arc", "review", "hosted", "request", "-"],
    stdin: { target: { headSha: fixHead }, provider: "codex-pr", coverage: "complete" } });
  expect(await resolveCurrent()).toMatchObject({ laterRead: { kind: "hosted", sources: ["codex-pr"], coverage: "complete" },
    closure: { blockers: [{ kind: "code-fix-read-owed" }] } });
  await writeFile(join(fixture.cwd, ".arc/system/arc-config.yml"), "branch.base: main\nreview.standard_sources: []\n");
  await fixture.git("commit", "-am", "Disable further code review");
  expect(await resolveCurrent(true)).toMatchObject({ state: "no-op", closure: { blockers: [],
    skippedCodeFixReads: [{ reason: "review-off", dispositionSetId: dispositions.dispositionSet.dispositionSetId }] } });
}, timeLimit("derived498789ms"));

it("holds an acknowledged look at its head and retires it on movement", async () => {
  const fixture = await hostedCheckout();
  const request = requestResult(await fixture.request({ launch: await fixture.launchInput() }));
  const { saved } = await firstHostedLaunch(fixture);
  const vehicle = fixture.action.vehicle;
  if (vehicle?.kind !== "errand") throw new Error("Expected the Errand policy");
  const resolve = async (headSha: string) => {
    const result = await fixture.resolve({ schemaVersion: 1, lane: "standard", target: { repository, pullRequest, headSha },
      standardReview: vehicle.standardReview, completedPasses: 0, attempts: [] });
    return JSON.parse(result.stdout) as unknown;
  };
  expect(await resolve(fixture.headSha)).toMatchObject({ state: "closure-open",
    closure: { blockers: [{ kind: "code-read-pending", launchId: saved.value.id }] } });
  await fixture.git("commit", "--allow-empty", "-m", "Move past the pending review");
  expect(await resolve(await fixture.git("rev-parse", "HEAD"))).toMatchObject({
    closure: { blockers: [], retired: [{ launchId: saved.value.id, headSha: fixture.headSha }] },
  });
  await fixture.deliverReceipt({ finding: true });
  const late = await fixture.awaitReview(request.action);
  expect(JSON.parse(late.stdout)).toMatchObject({ error: { message: expect.stringContaining("stale-target") } });
  expect(await fixture.receiptReads()).toBe("");
}, testTimeout);

it("recovers closure with a moved dispatch, a criteria fix and undisposed refused findings", async () => {
  const fixture = await hostedCheckout(undefined, maxPasses, "singleton");
  const request = requestResult(await fixture.request({ launch: await fixture.launchInput() }));
  await fixture.deliverReceipt({ baseAfterReceipt: "other-base", finding: true });
  const returned = await fixture.awaitReview(request.action, "outcome");
  expect(returned.exitCode).toBe(interruptedExit);
  const { saved, look } = await firstHostedLaunch(fixture);
  const { artifacts, codeHead, ...criteria } = adversarialPassFixture("criteria");
  void artifacts; void codeHead;
  const approved = await fixture.recordAdversarial({ ...criteria, workUnit: slug, launchId: saved.value.id, approvedBy: identity,
    dispositions: [{ findingId: "C1", action: "fix", account: "Correct the missed criterion." }] });
  expect(JSON.parse(approved.stdout), approved.stdout + approved.stderr).toMatchObject({ state: "recorded" });
  const pending = await seedPendingOnEarlierCandidate(fixture, saved.value, look);
  await writeFile(join(fixture.cwd, ".arc/system/arc-config.yml"), "branch.base: main\nreview.standard_sources: []\n");
  await fixture.git("commit", "-am", "Move the head and disable code review");
  const headSha = await fixture.git("rev-parse", "HEAD");
  const { obligation, reasons, count, retrigger, rubricVersion, rubricDigest } = request.handle.admission.requirement;
  const input = { schemaVersion: 1, lane: "standard", target: { repository, pullRequest, headSha }, attempts: [], completedPasses: 0,
    standardReview: { obligation, reasons, count, retrigger, rubricVersion, rubricDigest } };
  const resolved = await fixture.resolve(input);
  expect(JSON.parse(resolved.stdout), resolved.stdout + resolved.stderr).toMatchObject({
    state: "closure-open", closure: { retired: [{ launchId: pending.id, headSha: fixture.headSha }],
      blockers: [{ kind: "criteria-fix-unperformed", findingIds: ["C1"] }, { kind: "findings-undisposed" }] },
  });
  const late = await fixture.awaitReview(hostedAwaitAction(pending.handle, bindNativeReviewOperationReference({
    repositoryId, workItem: fixture.workItem, operationId: pending.handle.admission.admissionId,
  })));
  expect(JSON.parse(late.stdout)).toMatchObject({ error: { message: expect.stringContaining("stale-target") } });
  expect(JSON.parse((await fixture.resolve(input)).stdout)).toEqual(JSON.parse(resolved.stdout));
}, testTimeout);

async function seedPendingOnEarlierCandidate(fixture: Awaited<ReturnType<typeof hostedCheckout>>,
  launch: Awaited<ReturnType<typeof firstHostedLaunch>>["saved"]["value"],
  look: Awaited<ReturnType<typeof firstHostedLaunch>>["look"]) {
  if (!("artifacts" in launch)) throw new Error("Expected a singleton launch");
  const earlier = createHostedHandleFixture({ repositoryId, reviewTarget: fixture.readTarget, provider: "codex-pr",
    target: fixture.action.target, lineage: { kind: "candidate", candidateId: canonicalDigest({ candidate: "earlier" }) } });
  const id = randomUUID();
  const admitted = await recordHostedRequestAdmission(fixture.inFlight, {
    repositoryId, lineage: earlier.admission.lineage, reviewTarget: fixture.readTarget, requirement: earlier.admission.requirement,
    request: fixture.action, actorIdentity: earlier.admission.actorIdentity, readPassClaims: fixture.claims,
    authorizeCapacity: async () => {}, now: new Date().toISOString(),
    publishLaunch: async admission => {
      const { criteriaRead: removed, ...binding } = launch;
      void removed;
      await createReviewLaunch(fixture.store, fixture.workItem, { ...binding, id, recordedAt: new Date().toISOString(),
        codeRead: { ...look, logicalPass: admission.logicalPass, requestId: reviewLaunchRequestId({ kind: "hosted",
          logicalPass: admission.logicalPass, retryGeneration: 0, hostedAdmissionId: admission.admissionId }) } }, []);
    },
  });
  if (admitted.state !== "admitted") throw new Error(JSON.stringify(admitted));
  const handle = { ...earlier, admission: admitted.admission };
  await acknowledgeHostedRequest(fixture.inFlight, { admission: admitted.admission, handle, now: new Date().toISOString() });
  return { id, handle };
}

it("runs a held complete pass again when the head moves during its hosted request", async () => {
  const fixture = await hostedCheckout(undefined, 1);
  const prior = await seedConcludedLocalRead(fixture);
  const request = requestResult(await fixture.request({ launch: await fixture.launchInput(), additionalPassAuthorization: {
    target: fixture.action.target, lane: "standard", precedingProducerId: prior.attemptId, completedPasses: 1, nextPass: 2,
  } }));
  await fixture.git("commit", "--allow-empty", "-m", "Advance during the held pass");
  await fixture.git("push", "origin", "HEAD");
  const headSha = await fixture.git("rev-parse", "HEAD");
  await fixture.reportHead(headSha);
  const stale = await fixture.awaitReview(request.action);
  expect(JSON.parse(stale.stdout), stale.stdout + stale.stderr).toMatchObject({ state: "stale-target", actualHeadSha: headSha });
  const retry = requestResult(await fixture.request({
    target: { ...fixture.action.target, headSha }, launch: await fixture.launchInput(headSha),
  }));
  expect(retry.handle.admission).toMatchObject({ logicalPass: 3, reviewTarget: { headSha } });
  expect(await fixture.dispatches()).toBe("requestrequest");
}, testTimeout);

it("releases the held pass on the hosted launch's sealed current-head completion", async () => {
  const fixture = await hostedCheckout();
  const prior = await seedConcludedLocalRead(fixture);
  const request = requestResult(await fixture.request({ launch: await fixture.launchInput(), additionalPassAuthorization: {
    target: fixture.action.target, lane: "standard", precedingProducerId: prior.attemptId, completedPasses: 1, nextPass: 2,
  } }));
  const { target, vehicle } = fixture.action;
  if (vehicle?.kind !== "errand") throw new Error("Expected an Errand review");
  const resolve = async () => JSON.parse((await fixture.resolve({ schemaVersion: 1, lane: "standard", target,
    standardReview: vehicle.standardReview, completedPasses: 0, attempts: [] })).stdout);
  expect(await resolve()).toMatchObject({ closure: { blockers: expect.arrayContaining([
    expect.objectContaining({ kind: "additional-pass-owed", decisionKey: expect.any(String) }),
  ]) } });
  await fixture.deliverReceipt({});
  const completed = await fixture.awaitReview(request.action);
  expect(JSON.parse(completed.stdout), completed.stdout + completed.stderr).toMatchObject({
    state: "clean", completion: { kind: "starting-point", startingPoint: { headSha: fixture.headSha } },
  });
  expect(await resolve()).toMatchObject({ closure: { blockers: [] } });
}, testTimeout);

it("admits a singleton's held hosted pass at the ceiling with its older Candidate stored", async () => {
  const fixture = await hostedCheckout(undefined, 1, "singleton", "coderabbit-pr, codex-pr");
  const { reference, content } = olderCandidate(fixture.workItem, identity, fixture.headSha);
  await seedStore(fixture.cwd, identity, [{ reference, content }]);
  const before = await readStoreRecord(fixture.cwd, identity, reference);
  await fixture.watchCandidate();
  expect((await fixture.run(["status", "--json"])).exitCode).toBe(0);
  const launch = { ...await fixture.launchInput(), criteriaReaderUnavailable: true };
  const first = requestResult(await fixture.request({ launch }));
  await fixture.deliverReceipt({});
  const finished = HostedAwaitPrintedResultSchema.parse(JSON.parse((await fixture.awaitReview(first.action)).stdout));
  if (finished.state !== "clean" || !("reviewOperationId" in finished.attempt)) throw new Error(JSON.stringify(finished));
  const target = fixture.action.target;
  const choice = { target, lane: "standard", basis: { kind: "producer", producerId: finished.attempt.reviewOperationId },
    completedPasses: 1, nextPass: 2 };
  const status = await fixture.status("--additional-pass", JSON.stringify(choice));
  const action = JSON.parse(status.stdout).routedObligation?.action;
  expect(JSON.parse(status.stdout), status.stdout + status.stderr).toMatchObject({ routedObligation: {
    state: "review-required", action: { target, coverage: "complete",
      additionalPassAuthorization: { ...choice, decisionKey: expect.any(String) } },
  } });
  expect(JSON.parse((await fixture.status()).stdout)).toMatchObject({ routedObligation: { action } });
  const { obligation, reasons, count, retrigger, rubricVersion, rubricDigest } = first.handle.admission.requirement;
  const entry = { schemaVersion: 1, lane: "standard", target, standardReview: { obligation, reasons, count, retrigger, rubricVersion, rubricDigest },
    completedPasses: 0, attempts: [], localCodeReaderUnavailable: true };
  const resolved = readResult(await fixture.resolve(entry), 0);
  expect(resolved).toMatchObject({ state: "closure-open", continuation: {
    argv: ["arc", "review", "hosted", "request", "-"], stdin: { provider: "codex-pr" },
  } });
  const next = requestResult(await fixture.review(resolved.continuation.argv.slice(2, -1), resolved.continuation.stdin));
  expect(next.handle.admission.logicalPass).toBe(2);
  expect((await fixture.launches()).at(-1)?.value.codeRead).toMatchObject({ heldPass: expect.any(String) });
  expect((await readStoreRecord(fixture.cwd, identity, reference)).content).toBe(before.content);
}, testTimeout);

it("keeps an additional complete pass held after its hosted receipt is refused", async () => {
  const fixture = await hostedCheckout();
  const prior = await seedConcludedLocalRead(fixture);
  const request = await fixture.request({ launch: await fixture.launchInput(), additionalPassAuthorization: {
    target: fixture.action.target, lane: "standard", precedingProducerId: prior.attemptId, completedPasses: 1, nextPass: 2,
  } });
  expect(request.exitCode, request.stdout + request.stderr).toBe(0);
  await fixture.deliverReceipt({ baseAfterReceipt: "other-base" });
  const completed = await fixture.awaitReview(JSON.parse(request.stdout).action);
  expect(completed.exitCode, completed.stdout + completed.stderr).toBe(0);
  await fixture.retargetToMain();
  const status = await fixture.status();
  expect(status.exitCode, status.stdout + status.stderr).toBe(0);
  expect(JSON.parse(status.stdout)).toMatchObject({ routedObligation: { state: "review-required", action: {
    coverage: "complete", additionalPassAuthorization: { basis: { kind: "producer", producerId: prior.attemptId }, completedPasses: 2, nextPass: 3 },
  } } });
  const vehicle = fixture.action.vehicle;
  if (vehicle?.kind !== "errand") throw new Error("Expected the Errand policy");
  const resolve = await fixture.resolve({ schemaVersion: 1, lane: "standard", target: fixture.action.target,
    standardReview: vehicle.standardReview, completedPasses: 0, attempts: [] });
  expect(JSON.parse(resolve.stdout)).toMatchObject({ state: "closure-open",
    closure: { blockers: [{ kind: "additional-pass-owed", headSha: fixture.headSha, producerId: prior.attemptId }] } });
}, testTimeout);

it("keeps an unobserved request and takes the later receipt on an await-only retry", async () => {
  const fixture = await hostedCheckout();
  const request = await fixture.request({ launch: await fixture.launchInput() });
  expect(request.exitCode, request.stdout + request.stderr).toBe(0);
  const { action, handle } = JSON.parse(request.stdout);
  await fixture.deliverReceipt({ nextTip: null });
  const first = await fixture.awaitReview(action);
  const stopped = JSON.parse(first.stdout);
  expect.soft(first.exitCode, first.stdout + first.stderr).toBe(0);
  expect.soft(stopped).toMatchObject({ state: "completion-not-observed", nextAction: "await",
    completion: { providerRunSpent: true, requestOpen: true, countsPass: false }, action: expect.objectContaining({ handle }) });
  expect(await fixture.outcomes.list()).toMatchObject({ status: "complete", records: [] });
  expect((await fixture.claims()).filter(claim => claim.pendingOperationId !== undefined))
    .toMatchObject([{ logicalPass: 1, pendingOperationId: handle.admission.admissionId }]);
  await fixture.deliverReceipt({ nextTip: fixture.baseTipSha, finding: true });
  const retry = await fixture.awaitReview(stopped.action ?? action);
  expect(retry.exitCode, retry.stdout + retry.stderr).toBe(0);
  expect(JSON.parse(retry.stdout)).toMatchObject({ state: "findings", completion: { kind: "starting-point" },
    findings: [{ locus: "change.ts:1" }] });
  expect(await fixture.launchedProgress()).toMatchObject({ completedPasses: 1, completePasses: 1, next: 2 });
  expect(await fixture.dispatches()).toBe("request");
  expect(await fixture.receiptReads()).toBe("receiptreceipt");
}, testTimeout);

it.each([
  { movement: "head", reason: "pull-request-head-changed" },
  { movement: "retarget", reason: "pull-request-base-changed" },
  { movement: "unrelated", reason: "merge-base-changed" },
  { movement: "ambiguous", reason: "merge-base-changed" },
  { movement: "earlier coverage", reason: "earlier-coverage-changed" },
  { movement: "rewind", reason: "base-tip-not-descendant" },
] as const)("refuses a receipt after $movement moves during polling", async ({ movement, reason }) => {
  const fixture = await hostedCheckout(movement === "ambiguous" ? "crisscross"
    : movement === "rewind" || movement === "earlier coverage" ? "base-advances-cleanly" : undefined);
  if (movement === "earlier coverage") await seedConcludedLocalRead(fixture);
  const request = await fixture.request({ launch: await fixture.launchInput() });
  expect(request.exitCode, request.stdout + request.stderr).toBe(0);
  await fixture.deliverReceipt(await completionMovement(fixture, movement));
  const result = await fixture.awaitReview(JSON.parse(request.stdout).action);
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  expect.soft(JSON.parse(result.stdout)).toMatchObject({ state: "clean", completion: {
    kind: "refused-completion", countsPass: true, reason,
    ...(movement === "unrelated" || movement === "ambiguous" ? { observation: { mergeBase: { status: movement } } } : {}),
  } });
  const count = movement === "earlier coverage" ? 2 : 1;
  expect(await fixture.launchedProgress()).toMatchObject({ completePasses: count, completedPasses: count, next: count + 1 });
  expect(await fixture.dispatches()).toBe("request");
  expect(await fixture.receiptReads()).toBe("receipt");
}, testTimeout);

async function completionMovement(fixture: Awaited<ReturnType<typeof hostedCheckout>>,
  movement: "head" | "retarget" | "unrelated" | "ambiguous" | "earlier coverage" | "rewind"): Promise<ReceiptChanges> {
  const { git, cwd, baseTipSha } = fixture;
  switch (movement) {
    case "head": return { headAfterReceipt: await git("commit-tree", "HEAD^{tree}", "-p", "HEAD", "-m", "Move PR head") };
    case "retarget": return { baseAfterReceipt: "other-base" };
    case "unrelated": return { nextTip: await git("commit-tree", `${baseTipSha}^{tree}`, "-m", "Unrelated base") };
    case "ambiguous": {
      if (fixture.ambiguousTip === undefined) throw new Error("Missing crisscross base tip");
      return { nextTip: fixture.ambiguousTip };
    }
    case "earlier coverage": {
      await git("switch", "--detach", baseTipSha);
      await writeFile(join(cwd, "change.ts"), "export const value = false;\n");
      await git("add", "change.ts");
      await git("commit", "-m", "Edit a path from the earlier review");
      const tip = await git("rev-parse", "HEAD");
      await git("switch", branch);
      return { nextTip: tip };
    }
    case "rewind": return { nextTip: fixture.mergeBase };
  }
}

it("omits inadmissible hosted coverage and reads the difference locally at the ceiling after a refusal", async () => {
  const fixture = await hostedCheckout("base-advances-cleanly", 2, "errand", "codex-pr, delegated-agent");
  await seedConcludedLocalRead(fixture);
  const request = requestResult(await fixture.request({ launch: { ...await fixture.launchInput(), localCodeReaderUnavailable: true } }));
  const nextTip = await fixture.git("commit-tree", `${fixture.baseTipSha}^{tree}`,
    "-p", fixture.baseTipSha, "-p", fixture.readTarget.headSha, "-m", "Adopt the reviewed commit and remove its content");
  await fixture.deliverReceipt({ nextTip });
  const done = HostedAwaitPrintedResultSchema.parse(readResult(await fixture.awaitReview(request.action), 0));
  if (done.state !== "clean" || fixture.action.vehicle?.kind !== "errand") throw new Error(JSON.stringify(done));
  expect(done).toMatchObject({ completion: { kind: "refused-completion", reason: "merge-base-changed" } });
  const resolve = { schemaVersion: 1, lane: "standard", target: fixture.action.target,
    standardReview: fixture.action.vehicle.standardReview, completedPasses: 2, attempts: [done.attempt] };
  const blocked = readResult(await fixture.resolve({ ...resolve, localCodeReaderUnavailable: true }), 0);
  expect(blocked, JSON.stringify(blocked)).toMatchObject({ state: "unavailable", nextAction: "stop", laneOffer: { completePass: null, acceptedStop: true } });
  const recovered = readResult(await fixture.resolve(resolve), 0);
  expect(recovered, JSON.stringify(recovered)).toMatchObject({ state: "ready", nextAction: "local-prepare", payload: { coverage: "incremental" },
    laterRead: { kind: "local" } });
  const prepared = await prepareRead(fixture.review, { ...localPrepareRequest(),
    routingFacts: { ...localPrepareRequest().routingFacts, reviewRisk: "sensitive" } }, "incremental");
  await attestRead(fixture.review, prepared, "fresh-difference-after-refusal");
  expect(await fixture.launchedProgress()).toMatchObject({ completePasses: 2, completedPasses: 3 });
}, laneBarTimeout);

it("charges a refused completion once after reload and gives it no coverage or bar", async () => {
  const fixture = await hostedCheckout(undefined, 1);
  const request = await fixture.request({ launch: await fixture.launchInput() });
  expect(request.exitCode, request.stdout + request.stderr).toBe(0);
  const { action } = JSON.parse(request.stdout);
  await fixture.completeOnBase("other-base");
  const first = await fixture.awaitReview(action);
  expect(first.exitCode, first.stdout + first.stderr).toBe(0);
  expect(JSON.parse(first.stdout)).toMatchObject({ state: "clean", completion: { kind: "refused-completion" } });
  expect(await fixture.awaitReview(action)).toMatchObject({ exitCode: 0 });
  const saved = await fixture.outcomes.list();
  expect.soft(saved).toMatchObject({ status: "complete", records: [{ value: { effectiveCoverage: null,
    hosted: { effectiveCoverage: null, sealedResult: { completion: { kind: "refused-completion" } } } } }] });
  const counts = await fixture.launchedProgress();
  expect.soft(counts).toMatchObject({ completedPasses: 1, completePasses: 1, next: 2 });
  expect.soft(counts?.lastComplete).toBeUndefined();
  await fixture.retarget();
  const refused = await fixture.request({ launch: await fixture.launchInput() });
  expect(refused.exitCode).toBe(1);
  expect(JSON.parse(refused.stdout)).toMatchObject({ reason: "base-mismatch",
    exits: [{ kind: "restore-admitted-base", base: "main" }] });
  await fixture.retargetToMain();
  const status = await fixture.status();
  expect(status.exitCode, status.stdout + status.stderr).toBe(0);
  expect(JSON.parse(status.stdout)).toMatchObject({ routedObligation: { state: "approval-required",
    consequence: { exhaustedPassCount: 1, nextPass: 2 } } });
  const { attempt } = JSON.parse(first.stdout);
  const vehicle = fixture.action.vehicle;
  if (vehicle?.kind !== "errand") throw new Error("Expected an Errand review");
  const resolve = { schemaVersion: 1, lane: "standard", target: fixture.action.target, standardReview: vehicle.standardReview,
    attempts: [attempt], completedPasses: 1 };
  const offered = await fixture.resolve(resolve);
  expect(offered.exitCode, offered.stdout + offered.stderr).toBe(0);
  const offer = JSON.parse(offered.stdout);
  const { argv, stdin } = offer.continuation;
  const decisions = createReviewDecisionPort(fixture.store, fixture.workItem);
  const before = await decisions.list();
  const replay = readResult(await fixture.review(argv.slice(2, -1), stdin), 0);
  expect.soft(await decisions.list()).toEqual(before);
  expect.soft(replay).toMatchObject({ state: "approval-required" });
  expect(offer).toMatchObject({ state: "approval-required", nextAction: "obtain-ceiling-override",
    laneOffer: { completePass: { sources: ["codex-pr"], ceilingOverrideRequired: true }, acceptedStop: true },
    continuation: { argv: ["arc", "review", "resolve", "-"], awaits: "owner-decision",
      supply: [{ path: ["ceilingOverride"], detail: expect.stringMatching(/exhaustedPassCount.*1.*nextPass.*2/u) }] } });
  expect(stdin).not.toHaveProperty("ceilingOverride");
  const override = { target: resolve.target, lane: "standard", exhaustedPassCount: 1, nextPass: 2 };
  const retry = await fixture.review(argv.slice(2, -1), { ...stdin, ceilingOverride: override });
  expect(JSON.parse(retry.stdout), retry.stderr).toMatchObject({ state: "ready", nextAction: "hosted-request",
    payload: { coverage: "complete", ceilingOverrideApplied: true } });
  await fixture.deliverReceipt({});
  const admitted = requestResult(await fixture.request({ launch: await fixture.launchInput(), ceilingOverride: override }));
  const completed = await fixture.awaitReview(admitted.action);
  expect(JSON.parse(completed.stdout), completed.stderr).toMatchObject({ state: "clean", completion: { kind: "starting-point" } });

}, laneBarTimeout);

it("keeps a reservation open for a fresh read after a refused completion", async () => {
  const fixture = await hostedCheckout();
  const request = await fixture.request({ launch: await fixture.launchInput() });
  expect(request.exitCode, request.stdout + request.stderr).toBe(0);
  const { action, handle } = JSON.parse(request.stdout);
  await fixture.completeOnBase("other-base");
  const completed = await fixture.awaitReview(action);
  expect(completed.exitCode, completed.stdout + completed.stderr).toBe(0);
  const { attempt } = JSON.parse(completed.stdout);
  const target = { repository, pullRequest, headSha: fixture.headSha };
  const standardReview = fixture.action.vehicle?.kind === "errand" ? fixture.action.vehicle.standardReview : undefined;
  if (standardReview === undefined) throw new Error("Expected standard Errand review terms");
  const reservation = createStandardReviewReservation({ candidateId: canonicalDigest(target), sourceId: "codex-pr",
    obligation: standardReview, repository, headSha: fixture.headSha });
  const resolveTerminalPolicy = () => resolveEvidenceBoundReviewPolicy(
    { schemaVersion: 1, lane: "standard", target, standardReview, attempts: [attempt], completedPasses: 1 },
    { sources: ["codex-pr"], maxPasses, resultReader: fixture.resultReader, dispositionStore: fixture.dispositions,
      nextPassContext: { completePasses: 1, convergence: "none", incremental: null, responseDue: false },
      confirmTarget: async current => current });
  const discharge = await projectHostedReservationDischarge({ reservation, span: [fixture.headSha], target,
    readLaneProgress: headSha => readLaneProgress(fixture.inFlight, {
      repositoryId, headSha, lane: "standard", lineage: handle.admission.lineage,
    }), resolveTerminalPolicy, resolveEarlierTerminalPolicy: resolveTerminalPolicy });
  expect(discharge).toMatchObject({ discharged: false, nextSource: "codex-pr", completedPasses: 1 });
  await fixture.retargetToMain();
  const resolved = readResult(await fixture.resolve({ schemaVersion: 1, lane: "standard", target, standardReview,
    completedPasses: 1, attempts: [attempt] }), 0);
  expect(resolved).toMatchObject({ state: "ready", nextAction: "hosted-request",
    laneOffer: { completePass: { sources: ["codex-pr"], ceilingOverrideRequired: false } },
    payload: { pass: 2, coverage: "complete" } });
}, laneBarTimeout);

/** a printed await result without the waited head's checks and host review, which every call reads again */
function sealedPart(stdout: string): unknown {
  const { requiredChecks, requiredChecksDetail, hostReview, ...sealed } = JSON.parse(stdout) as Record<string, unknown>;
  expect(requiredChecks).toEqual(expect.any(String));
  expect(hostReview).toMatchObject({ state: expect.any(String) });
  void requiredChecksDetail;
  return sealed;
}

it("seals completion observations in the result identity and replays them", async () => {
  const fixture = await hostedCheckout();
  const request = await fixture.request({ launch: await fixture.launchInput() });
  expect(request.exitCode, request.stdout + request.stderr).toBe(0);
  const { action } = JSON.parse(request.stdout);
  await fixture.completeOnBase();
  const first = await fixture.awaitReview(action);
  expect(first.exitCode, first.stdout + first.stderr).toBe(0);
  const { completion, hostedResultId } = JSON.parse(first.stdout);
  const saved = await fixture.outcomes.list();
  expect(saved.status).toBe("complete");
  if (saved.status !== "complete") throw new Error("Completion could not be reloaded");
  const outcome = saved.records[0]?.value;
  const seal = outcome?.hosted?.sealedResult;
  expect(seal).toMatchObject({ hostedResultId, completion });
  expect(ReviewOutcomeSchema.safeParse({ ...outcome, hosted: { ...outcome?.hosted,
    sealedResult: { ...seal, completion: { ...completion, observation: { ...completion.observation,
      baseTipSha: fixture.baseTipSha } } } } }).success).toBe(false);
  await fixture.retarget();
  await fixture.unavailableBase();
  const replay = await fixture.awaitReview(action);
  expect(replay.exitCode, replay.stdout + replay.stderr).toBe(0);
  expect(sealedPart(replay.stdout)).toEqual(sealedPart(first.stdout));
}, testTimeout);

it("replays a hosted result with no launch or completion observation", async () => {
  const fixture = await hostedCheckout();
  const request = await requestFromOlderAdmission(fixture);
  expect(request.exitCode, request.stdout + request.stderr).toBe(0);
  const { action } = JSON.parse(request.stdout);
  await fixture.completeOnBase();
  const first = await fixture.awaitReview(action);
  expect(first.exitCode, first.stdout + first.stderr).toBe(0);
  const completed = JSON.parse(first.stdout);
  expect(completed.state).toBe("clean");
  expect(completed).not.toHaveProperty("completion");
  const saved = await fixture.outcomes.list();
  expect(saved).toMatchObject({ status: "complete", records: [{ value: { effectiveCoverage: "complete",
    hosted: { sealedResult: { hostedResultId: completed.hostedResultId } } } }] });
  expect(JSON.parse((await fixture.status()).stdout)).toMatchObject({ routedObligation: { state: "review-required" } });
  const vehicle = fixture.action.vehicle;
  if (vehicle?.kind !== "errand") throw new Error("Expected the Errand policy");
  const policy = await fixture.resolve({ schemaVersion: 1, lane: "standard", target: fixture.action.target,
    standardReview: vehicle.standardReview, completedPasses: 1, attempts: [completed.attempt] });
  expect(JSON.parse(policy.stdout)).toMatchObject({ state: "ready", nextAction: "hosted-request", payload: { pass: 2 } });
  await fixture.retarget();
  await fixture.unavailableBase();
  const replay = await fixture.awaitReview(action);
  expect(replay.exitCode, replay.stdout + replay.stderr).toBe(0);
  expect(sealedPart(replay.stdout)).toEqual(sealedPart(first.stdout));
}, testTimeout);

it("admits the live remote base even when the tracking ref is stale", async () => {
  const fixture = await hostedCheckout("base-advances-cleanly");
  const tip = await fixture.git("commit-tree", `${fixture.baseTipSha}^{tree}`, "-p", fixture.baseTipSha,
    "-p", fixture.readTarget.headSha, "-m", "Adopt the earlier commit on the remote");
  await fixture.git("push", fixture.origin, `${tip}:main`);
  // Git 2.56 moves the tracking ref on a push by path; older versions leave it
  await fixture.git("update-ref", "refs/remotes/origin/main", fixture.baseTipSha);
  const { handle } = requestResult(await fixture.request());
  expect(handle.admission.reviewTarget.diffBaseSha).toBe(fixture.readTarget.headSha);
}, testTimeout);

it("records the admitted observation under the hosted request ID in its launch", async () => {
  const fixture = await hostedCheckout();
  const result = await fixture.request({ launch: await fixture.launchInput() });
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  const { handle: { admission } } = JSON.parse(result.stdout);
  const launches = await fixture.launches();
  expect(launches.map(({ value }) => value.codeRead)).toEqual([{
    kind: "hosted", logicalPass: 1, retryGeneration: 0,
    requestId: reviewLaunchRequestId({ kind: "hosted", hostedAdmissionId: admission.admissionId,
      logicalPass: 1, retryGeneration: 0 }),
    admission: { headSha: fixture.headSha, admittedBase: "main", earlierStartingPoint: null,
      observation: { baseTipSha: fixture.mergeBase, mergeBaseSha: fixture.mergeBase, pullRequestBase: "main" } },
  }]);
}, testTimeout);

it.each(["errand", "singleton"] as const)("keys the %s owner index on the request ID named by its launch", async vehicle => {
  const fixture = await hostedCheckout(undefined, maxPasses, vehicle);
  const result = await fixture.request({ launch: await fixture.launchInput() });
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  const [saved] = await fixture.launches();
  const look = saved?.value.codeRead;
  if (look?.kind !== "hosted") throw new Error("Expected a hosted look");
  const entries = await fixture.publisher.snapshot({ root: "review-gate", namespace: "identity" });
  expect(entries.filter(entry => entry.name.startsWith("hosted-request-owner-"))).toEqual([{
    kind: "file", name: `hosted-request-owner-${look.requestId.slice("sha256:".length)}.json`,
    content: expect.stringContaining(look.requestId),
  }]);
  expect(await fixture.claims()).toContainEqual(expect.objectContaining({
    hostedReservation: look.requestId, logicalPass: look.logicalPass,
  }));
}, testTimeout);

it("admits a same-terms redo after an ended request and replays each exact launch", async () => {
  const fixture = await hostedCheckout();
  const launch = await fixture.launchInput();
  const first = requestResult(await fixture.request({ launch }));
  const firstLaunch = (await fixture.launches())[0];
  if (firstLaunch === undefined) throw new Error("Expected the first launch");
  await fixture.deliverReceipt({ baseAfterReceipt: "other-base" });
  const completed = await fixture.awaitReview(first.action);
  expect(completed.exitCode, completed.stdout + completed.stderr).toBe(0);
  expect(JSON.parse(completed.stdout)).toMatchObject({ state: "clean", completion: { kind: "refused-completion" } });
  await fixture.retargetToMain();
  const redo = requestResult(await fixture.request({ launch }));
  expect(redo.handle.admission).toMatchObject({ logicalPass: 2, target: first.handle.target });
  expect(redo.handle.admission.admissionId).not.toBe(first.handle.admission.admissionId);
  const secondLaunch = (await fixture.launches()).find(record => record.value.id !== firstLaunch.value.id);
  if (secondLaunch === undefined) throw new Error("Expected the redo's launch");
  await fixture.unavailableBase();
  expect(requestResult(await fixture.request({ launchId: firstLaunch.value.id }))).toEqual(first);
  expect(requestResult(await fixture.request({ launchId: secondLaunch.value.id }))).toEqual(redo);
  expect(await fixture.dispatches()).toBe("requestrequest");
}, testTimeout);

it("keeps a legacy terms entry readable and treats its launched redo as a new request", async () => {
  const fixture = await hostedCheckout(undefined, 1);
  const legacy = requestResult(await requestFromOlderAdmission(fixture));
  const index = new HostedRequestOwnerIndex(fixture.publisher);
  const terms = await index.read(repositoryId, fixture.action);
  expect(terms).toMatchObject({ phase: "admitted", logicalPass: 1 });
  expect(await fixture.launches()).toEqual([]);
  expect(requestResult(await fixture.request())).toEqual(legacy);
  await fixture.deliverReceipt({});
  const completed = await fixture.awaitReview(legacy.action);
  expect(completed.exitCode, completed.stdout + completed.stderr).toBe(0);
  expect(JSON.parse(completed.stdout)).toMatchObject({ state: "clean" });

  const redo = requestResult(await fixture.request({ launch: await fixture.launchInput() }));
  expect(redo.handle.admission.logicalPass).toBe(2);
  expect(await index.read(repositoryId, fixture.action)).toEqual(terms);
  expect(await fixture.dispatches()).toBe("requestrequest");
}, testTimeout);

it("completes one hosted pass at logical pass two after an older terminal failure", async () => {
  const fixture = await hostedCheckout();
  const { finished, request } = await completeAfterOlderFailure(fixture);
  expect(request.handle.admission.logicalPass).toBe(2);
  expect(finished).toMatchObject({ state: "clean", completion: { kind: "starting-point" } });
  expect(await fixture.launchedProgress()).toMatchObject({ terminal: 2, completedPasses: 1, completePasses: 1, next: 3 });
  const outcomes = await fixture.outcomes.list();
  expect(outcomes).toMatchObject({ status: "complete" });
  if (outcomes.status !== "complete") throw new Error("Expected the ended requests");
  expect(outcomes.records.map(({ value }) => [value.logicalPass, value.outcome, value.retryGeneration]).sort()).toEqual([
    [1, "terminal-failure", 0], [2, "clean", 0],
  ]);
}, testTimeout);

it("admits and discharges a singleton's sparse hosted redo under its new launch", async () => {
  const fixture = await hostedCheckout(undefined, 1, "singleton");
  const { request, finished } = await completeAfterOlderFailure(fixture, {}, { criteriaReaderUnavailable: true });
  expect(request.handle.admission.logicalPass).toBe(2);
  expect(finished).toMatchObject({ state: "clean", completion: { kind: "starting-point" } });
  expect(await fixture.launchedProgress()).toMatchObject({ terminal: 2, completedPasses: 1, next: 3 });
  const status = await fixture.status();
  expect(status.exitCode, status.stdout + status.stderr).toBe(0);
  expect(JSON.parse(status.stdout), status.stdout).toMatchObject({ routedObligation: { state: "settled" } });
  const { saved } = await firstHostedLaunch(fixture);
  await fixture.unavailableBase();
  expect(requestResult(await fixture.request({ launchId: saved.value.id }))).toEqual(request);
}, testTimeout);

it("gives a singleton a fresh launch after a legacy clean result at the ceiling", async () => {
  const fixture = await hostedCheckout(undefined, 1, "singleton");
  const original = requestResult(await requestFromOlderAdmission(fixture));
  await fixture.deliverReceipt({});
  const completed = await fixture.awaitReview(original.action);
  expect(completed.exitCode, completed.stdout + completed.stderr).toBe(0);
  expect(JSON.parse(completed.stdout)).toMatchObject({ state: "clean" });
  const status = await fixture.status();
  expect(status.exitCode, status.stdout + status.stderr).toBe(0);
  expect(JSON.parse(status.stdout)).toMatchObject({ routedObligation: { state: "review-required" } });
  const redo = requestResult(await fixture.request({ launch: await fixture.launchInput() }));
  expect(redo.handle.admission.logicalPass).toBe(2);
  expect(await fixture.dispatches()).toBe("requestrequest");
}, testTimeout);

it("can launch again after a hosted terminal failure and replay the original failure", async () => {
  const fixture = await hostedCheckout();
  const launch = await fixture.launchInput();
  await fixture.rejectRequest();
  const stopped = await fixture.request({ launch });
  const failure = JSON.parse(stopped.stdout);
  expect(failure).toMatchObject({ state: "terminal-failure", reason: expect.stringContaining("HTTP 422") });
  const { saved } = await firstHostedLaunch(fixture);
  await fixture.deliverReceipt({});
  const redo = requestResult(await fixture.request({ launch }));
  expect(redo.handle.admission.logicalPass).toBe(2);
  expect(JSON.parse((await fixture.request({ launchId: saved.value.id })).stdout)).toEqual(failure);
  expect(await fixture.dispatches()).toBe("request");
}, testTimeout);

async function completeAfterOlderFailure(fixture: Awaited<ReturnType<typeof hostedCheckout>>,
  changes: ReceiptChanges = {}, readerAvailability?: Parameters<typeof completeHostedLook>[2]) {
  await fixture.rejectRequest();
  const failed = await requestFromOlderAdmission(fixture);
  expect(JSON.parse(failed.stdout)).toMatchObject({ state: "terminal-failure", reason: expect.stringContaining("HTTP 422") });
  expect(await fixture.launches()).toEqual([]);
  return completeHostedLook(fixture, changes, readerAvailability);
}

async function completeHostedLook(fixture: Awaited<ReturnType<typeof hostedCheckout>>, changes: ReceiptChanges,
  readerAvailability?: { localCodeReaderUnavailable?: true; criteriaReaderUnavailable?: true }) {
  await fixture.deliverReceipt(changes);
  const request = requestResult(await fixture.request({ launch: { ...await fixture.launchInput(), ...readerAvailability } }));
  const done = await fixture.awaitReview(request.action);
  expect(done.exitCode, done.stdout + done.stderr).toBe(0);
  return { request, finished: HostedAwaitPrintedResultSchema.parse(JSON.parse(done.stdout)) };
}

/** a proposal that fixes each finding a hosted completion reported, at the finding's own grade */
function fixEveryFinding(findings: readonly { findingId: string; severity: string }[]) {
  return { severityGatingPolicy: { minorGating: "record-only" }, findings: findings.map(finding => ({ findingId: finding.findingId,
    sourceVerification: "verified", verifiedSeverity: finding.severity, verificationRefs: ["source:change.ts:1"], disposition: "fix",
    title: "Correct the default", issue: "The default changes the public result.", rationale: "The source shows the new default.",
    recommendation: "Restore the public default.", openQuestions: [] })) };
}

it("offers the Errand's next logical pass at the one-pass ceiling after a refusal", async () => {
  const fixture = await hostedCheckout(undefined, 1);
  await completeAfterOlderFailure(fixture, { baseAfterReceipt: "other-base" });
  await fixture.retargetToMain();
  const status = await fixture.status();
  expect(status.exitCode, status.stdout + status.stderr).toBe(0);
  expect(JSON.parse(status.stdout)).toMatchObject({ routedObligation: { state: "approval-required",
    consequence: { exhaustedPassCount: 1, nextPass: 3 },
  } });
}, testTimeout);

it("offers a fresh override after a refused Errand pass spends the previous override across a logical pass gap", async () => {
  const fixture = await hostedCheckout(undefined, 1);
  await completeAfterOlderFailure(fixture, { baseAfterReceipt: "other-base" });
  await fixture.retargetToMain();
  const firstStatus = readResult(await fixture.status(), 0);
  const granted = readResult(await fixture.status("--ceiling-override", JSON.stringify(firstStatus.routedObligation.consequence)), 0);
  const requested = requestResult(await fixture.requestHosted(granted.action));
  expect(requested.handle.admission.logicalPass).toBe(3);
  await fixture.deliverReceipt({ baseAfterReceipt: "other-base" });
  expect(readResult(await fixture.awaitReview(requested.action), 0)).toMatchObject({ completion: { kind: "refused-completion" } });
  await fixture.retargetToMain();
  expect(await fixture.launchedProgress()).toMatchObject({ completedPasses: 2, terminal: 3, next: 4 });
  expect(readResult(await fixture.status(), 0)).toMatchObject({ nextAction: "obtain-ceiling-override",
    routedObligation: { consequence: { exhaustedPassCount: 2, nextPass: 4 } },
  });
}, testTimeout);

it("reports the hosted response at pass two with one complete pass charged", async () => {
  const fixture = await hostedCheckout(undefined, 1);
  const { finished } = await completeAfterOlderFailure(fixture, { finding: true });
  if (finished.state !== "findings" || finished.responseSourceRef === undefined) throw new Error(JSON.stringify(finished));
  const response = await fixture.respond(withReviewReport({ schemaVersion: 1,
    source: { kind: "hosted", attemptRef: finished.responseSourceRef },
    proposal: { severityGatingPolicy: { minorGating: "record-only" },
      findings: finished.findings.map(finding => ({ findingId: finding.findingId, sourceVerification: "verified",
        verifiedSeverity: finding.severity, verificationRefs: ["source:change.ts:1"], disposition: "defer",
        title: "Verify the default", issue: "The default changes the public result.", rationale: "The source shows the new default.",
        recommendation: "Check the public default.", openQuestions: [] })) } }));
  expect(response.exitCode, response.stdout + response.stderr).toBe(0);
  expect(JSON.parse(response.stdout)).toMatchObject({ state: "awaiting-approval", payload: {
    provisionalPassAssessment: { admittedLogicalPass: 2, ceilingPassCount: 1, capPosition: "at-ceiling",
      positionText: expect.stringContaining("complete passes 1 of 1 (limit reached)") },
    approvalPolicyBinding: { completedPasses: 1 },
  } });
}, testTimeout);

it.each([
  { vehicle: "singleton", ceiling: 1 }, { vehicle: "errand", ceiling: 1 },
  { vehicle: "singleton", ceiling: 2 }, { vehicle: "errand", ceiling: 2 },
] as const)("runs the command from the refused hosted result for $vehicle at ceiling $ceiling", async ({ vehicle, ceiling }) => {
  const standing = ceiling === 2;
  const fixture = await hostedCheckout(standing ? "base-advances-cleanly" : undefined, ceiling, vehicle,
    standing ? "codex-pr, delegated-agent" : "codex-pr");
  const changes = { finding: true, baseAfterReceipt: "other-base" };
  if (standing) {
    if (vehicle === "singleton") await seedSingletonPredecessor(fixture);
    else await seedConcludedLocalRead(fixture);
  }
  const { finished } = standing ? await completeHostedLook(fixture, changes, { localCodeReaderUnavailable: true,
    ...(vehicle === "singleton" ? { criteriaReaderUnavailable: true } : {}) }) : await completeAfterOlderFailure(fixture, changes);
  if (finished.state !== "findings" || finished.responseSourceRef === undefined) throw new Error(JSON.stringify(finished));
  await fixture.retargetToMain();
  const source = { kind: "hosted", attemptRef: finished.responseSourceRef };
  const request = withReviewReport({ schemaVersion: 1, source,
    proposal: { severityGatingPolicy: { minorGating: "record-only" },
      findings: finished.findings.map(finding => ({ findingId: finding.findingId, sourceVerification: "verified",
        verifiedSeverity: finding.severity, verificationRefs: ["source:change.ts:1"], disposition: "defer",
        title: "Verify the default", issue: "The default changes the public result.", rationale: "The source shows the new default.",
        recommendation: "Check the public default.", openQuestions: [] })) },
  });
  const first = readResult(await fixture.respond(request), 0);
  expect(first).toMatchObject({ state: "awaiting-approval", payload: {
    refusedHostedCompletion: { kind: "refused-completion", reason: "pull-request-base-changed", countsPass: true },
    dispositionReportText: expect.stringContaining(
      "A pull-request review was refused after it finished. It used one of the allowed reviews and covers nothing."),
    provisionalPassAssessment: { ceilingPassCount: ceiling, configuredMaxPasses: ceiling,
      laneOffer: { completePass: { sources: expect.arrayContaining(["codex-pr"]), ceilingOverrideRequired: true }, acceptedStop: true } },
  } });
  const resumed = readResult(await fixture.respond(request), 0);
  expect(resumed).toEqual(first);
  const point = await readLatestReviewStartingPoint({ ...fixture, owner: fixture.workItem, repositoryId });
  expect(point).toMatchObject({ kind: "read", startingPoint: standing ? {
    headSha: fixture.readTarget.headSha, diffBaseSha: fixture.readTarget.diffBaseSha,
  } : null });
  expect(first.payload.provisionalPassAssessment.laneOffer.completePass.authorizationCommand)
    .toBe("arc review status --ceiling-override");
  expect(first.payload.dispositionReportText).toContain("Run another complete review past the limit.");
  expect(first.payload.dispositionReportText).not.toContain("arc review status --ceiling-override");
  const response = await fixture.respond(withReviewReport({ schemaVersion: 1, source,
    dispositions: approveDispositionState({ proposed: first.payload.proposal, approvedBy: identity, approvedAt: timestamp }),
    policyRequest: first.continuation.stdin.reply.policyRequest }));
  expect(readResult(response, 0)).toMatchObject({ state: "settled" });
  const override = { target: fixture.action.target, lane: "standard", exhaustedPassCount: ceiling, nextPass: 3 };
  if (!standing) expect(readResult(await fixture.status(), 0)).toMatchObject({ state: "approval-required", nextAction: "obtain-ceiling-override",
    routedObligation: { consequence: override } });
  const approved = readResult(await fixture.status("--ceiling-override", JSON.stringify(override)), 0);
  expect(approved.routedObligation, JSON.stringify(approved)).toMatchObject({ state: "review-required" });
}, laneBarTimeout);

it("requires the reply for a published design fix and its corrected approval", async () => {
  const f = await hostedCheckout(undefined, maxPasses, "singleton");
  const requested = requestResult(await f.request({ launch: await f.launchInput() }));
  await f.deliverReceipt({ finding: true });
  const finished = HostedAwaitPrintedResultSchema.parse(readResult(await f.awaitReview(requested.action), 0));
  if (finished.state !== "findings" || finished.responseSourceRef === undefined) throw new Error(JSON.stringify(finished));
  const source = { kind: "hosted", attemptRef: finished.responseSourceRef };
  const request = { schemaVersion: 1, source, proposal: fixEveryFinding(finished.findings) };
  const approval = { approvedBy: identity, approvedAt: timestamp };
  const first = readResult(await f.respond(withReviewReport(request)), 0);
  const direct = (offer: typeof first) => withReviewReport({ schemaVersion: 1, source,
    dispositions: approveDispositionState({ proposed: offer.payload.proposal, ...approval }),
    policyRequest: offer.continuation.stdin.reply.policyRequest, supersedes: offer.continuation.stdin.supersedes });
  const approve = (offer: typeof first) => f.respond({ ...offer.continuation.stdin, reply: {
    ...offer.continuation.stdin.reply, approval, groupIds: offer.payload.ask.groups.map((group: { groupId: string }) => group.groupId),
    postPublicationFixAnswers: offer.payload.postPublicationFixQuestions.map((question: object) =>
      ({ ...question, shippedOutcomeChanged: false, addsDeferral: true })),
  } });
  expect(first.payload.postPublicationFixQuestions).toHaveLength(1);
  expect(readResult(await f.respond(direct(first)), 1).error.message).toContain("reply to its ask");
  const initial = readResult(await approve(first), 0);
  expect(initial.state).toBe("ready-to-fix");
  expect(readResult(await f.respond(direct(first)), 1).error.message).toContain("same short approval reply");
  expect(readResult(await approve(first), 0).payload.fixRound).toBe(initial.payload.fixRound);
  const predecessorDispositionSetId = initial.payload.dispositions.dispositionSet.dispositionSetId;
  const supersedes = { predecessorDispositionSetId, expectedFixPaths: [] };
  const corrected = readResult(await f.respond(withReviewReport({ ...request, supersedes, proposal: { ...request.proposal,
    findings: request.proposal.findings.map(row => ({ ...row, rationale: "New source evidence narrows the repair." })),
  } })), 0);
  expect(corrected.continuation.stdin.supersedes).toEqual(supersedes);
  expect(readResult(await f.respond(direct(corrected)), 1).error.message).toContain("reply to its ask");
  const successor = readResult(await approve(corrected), 0);
  expect(successor).toMatchObject({ state: "ready-to-fix", payload: {
    supersession: { status: "published", predecessorDispositionSetId },
    postPublicationFixAnswers: [{ read: "code", addsDeferral: true }],
  } });
  expect(readResult(await f.respond(direct(corrected)), 1).error.message).toContain("same short approval reply");
  const replay = readResult(await approve(corrected), 0);
  expect(replay.payload).toMatchObject({ fixRound: successor.payload.fixRound, supersession: { status: "replayed" } });
}, laneBarTimeout);

it.each(["singleton", "errand"] as const)("owes the pass the Owner takes in the ask of a refused hosted completion at the fix's head on the %s", async vehicle => {
  const fixture = await hostedCheckout(undefined, 1, vehicle);
  const { finished } = await completeAfterOlderFailure(fixture, { finding: true, baseAfterReceipt: "other-base" });
  if (finished.state !== "findings" || finished.responseSourceRef === undefined) throw new Error(JSON.stringify(finished));
  await fixture.retargetToMain();
  const source = { kind: "hosted" as const, attemptRef: finished.responseSourceRef };
  const ask = readResult(await fixture.respond(withReviewReport({ schemaVersion: 1, source,
    proposal: fixEveryFinding(finished.findings) })), 0);
  const offered = printedRespond(ask);
  if (offered.state !== "awaiting-approval") throw new Error(JSON.stringify(offered));
  const passes = { exhaustedPassCount: 1, nextPass: 3 };
  const policyRequest = { ...await responsePolicyRequest(fixture.cwd, source), completedPasses: 1 };
  const approved = { schemaVersion: 1, source,
    dispositions: approveDispositionState({ proposed: offered.payload.proposal, approvedBy: identity, approvedAt: timestamp }),
    policyRequest: { ...policyRequest, ceilingOverride: { target: policyRequest.target, lane: "standard", ...passes } },
    conditionalNextPassAuthorization: { authorizedBy: identity, ...passes } };
  const reply = approveScenarioResponse(ask, approved);
  const respond = async (approval: unknown) => {
    const response = readResult(await fixture.respond(approval), 0);
    expect(response).toMatchObject({ state: "ready-to-fix" });
    expect(await createReviewDecisionPort(fixture.store, fixture.workItem).list()).toMatchObject({ status: "complete",
      records: [{ value: { choice: { kind: "held-additional-pass", completedPasses: 1,
        basis: { kind: "producer", producerId: offered.payload.operationId } } } }] });
    return response;
  };
  const release = await respond(reply);
  await respond(vehicle === "singleton" ? { schemaVersion: 1, fixRound: release.payload.fixRound } : withReviewReport(approved));
  await writeFile(join(fixture.cwd, "change.ts"), "export const value = false;\n");
  await fixture.git("commit", "-am", "Apply the approved fix");
  const headSha = await fixture.git("rev-parse", "HEAD");
  const resolved = JSON.parse((await fixture.resolve({ schemaVersion: 1, lane: "standard", target: { ...fixture.action.target, headSha },
    standardReview: policyRequest.standardReview, completedPasses: 1, attempts: [] })).stdout);
  expect(resolved, JSON.stringify(resolved)).toMatchObject({ state: "closure-open", closure: { blockers: expect.arrayContaining([
    expect.objectContaining({ kind: "additional-pass-owed", headSha, producerId: offered.payload.operationId })]) } });
}, laneBarTimeout);

it("asks for no further grant in the ask of a look that leaves the Owner's additional pass still owed", async () => {
  const fixture = await hostedCheckout(undefined, 1);
  const prior = await seedConcludedLocalRead(fixture);
  const request = requestResult(await fixture.request({ launch: await fixture.launchInput(), additionalPassAuthorization: {
    target: fixture.action.target, lane: "standard", precedingProducerId: prior.attemptId, completedPasses: 1, nextPass: 2,
  } }));
  await fixture.deliverReceipt({ baseAfterReceipt: "other-base", finding: true });
  const finished = HostedAwaitPrintedResultSchema.parse(readResult(await fixture.awaitReview(request.action), 0));
  if (finished.state !== "findings" || finished.responseSourceRef === undefined) throw new Error(JSON.stringify(finished));
  await fixture.retargetToMain();
  const ask = readResult(await fixture.respond(withReviewReport({ schemaVersion: 1,
    source: { kind: "hosted", attemptRef: finished.responseSourceRef }, proposal: fixEveryFinding(finished.findings) })), 0);
  expect(ask).toMatchObject({ state: "awaiting-approval", payload: { provisionalPassAssessment: { ceilingPassCount: 2, configuredMaxPasses: 1,
    laneOffer: { completePass: { sources: ["codex-pr"], ceilingOverrideRequired: false }, acceptedStop: true } } } });
  const supplied = (ask.continuation as { supply: { path: string[] }[] }).supply.map(({ path }) => path.join("."));
  expect(supplied).toContain("reply.approval");
  expect(supplied).not.toContain("reply.policyRequest.ceilingOverride");
}, testTimeout);

it("resolves the hosted result with the complete-pass budget and separate admission identity", async () => {
  const fixture = await hostedCheckout();
  const { finished } = await completeAfterOlderFailure(fixture);
  if (finished.state !== "clean" || fixture.action.vehicle?.kind !== "errand") throw new Error(JSON.stringify(finished));
  const resolved = await fixture.resolve({ schemaVersion: 1, lane: "standard", target: fixture.action.target,
    standardReview: fixture.action.vehicle.standardReview, completedPasses: 1, attempts: [finished.attempt] });
  expect(resolved.exitCode, resolved.stdout + resolved.stderr).toBe(0);
  expect(JSON.parse(resolved.stdout)).toMatchObject({ state: "pass-complete", nextAction: "none",
    passBudget: { completePasses: 1, ceiling: maxPasses }, payload: { pass: 2 },
  });
}, testTimeout);

it("admits a held additional hosted pass three on a completed count of one", async () => {
  const fixture = await hostedCheckout(undefined, 1);
  const { finished } = await completeAfterOlderFailure(fixture);
  if (finished.state !== "clean" || finished.attempt.outcome !== "clean") throw new Error(JSON.stringify(finished));
  const grant = { target: fixture.action.target, lane: "standard", completedPasses: 1, nextPass: 3,
    precedingProducerId: finished.attempt.reviewOperationId };
  const refused = await fixture.status("--additional-pass", JSON.stringify({ ...grant, nextPass: 2 }));
  expect(JSON.parse(refused.stdout), refused.stdout + refused.stderr).toMatchObject({
    routedObligation: { state: "blocked", detail: expect.stringMatching(/completedPasses 1.*nextPass 3/u) },
  });
  const status = await fixture.status("--additional-pass", JSON.stringify(grant));
  expect(status.exitCode, status.stdout + status.stderr).toBe(0);
  const { routedObligation } = JSON.parse(status.stdout);
  expect(routedObligation).toMatchObject({ state: "review-required", action: {
    additionalPassAuthorization: { basis: { kind: "producer", producerId: grant.precedingProducerId }, decisionKey: expect.any(String) },
  } });
  const carried = routedObligation.action.additionalPassAuthorization;
  const configPath = ".arc/system/arc-config.yml";
  const configFile = join(fixture.cwd, configPath);
  const config = await readFile(configFile, "utf8");
  await fixture.git("update-index", "--assume-unchanged", configPath);
  try {
    await writeFile(configFile, config.replace("branch.protection: full", "branch.protection: partial"));
    const missing = await fixture.request({ additionalPassAuthorization: carried });
    expect(JSON.parse(missing.stdout), missing.stdout + missing.stderr).toMatchObject({
      error: { message: expect.stringContaining("launch") }, remedy: { text: expect.stringContaining("changeset resolve") },
    });
  } finally {
    await writeFile(configFile, config);
    await fixture.git("update-index", "--no-assume-unchanged", configPath);
  }
  const request = requestResult(await fixture.request({ additionalPassAuthorization: carried }));
  expect(request.handle.admission.logicalPass).toBe(3);
  expect((await fixture.launches()).at(-1)?.value.codeRead).toMatchObject({ heldPass: carried.decisionKey });
  expect(await createReviewDecisionPort(fixture.store, fixture.workItem).list()).toMatchObject({ status: "complete",
    records: [{ value: { choice: { kind: "held-additional-pass", completedPasses: 1,
      basis: { kind: "producer", producerId: finished.attempt.reviewOperationId } } } }],
  });
}, testTimeout);

it("resumes the saved launch after interruption at the owner-index reservation", async () => {
  const fixture = await hostedCheckout();
  const stopped = await fixture.request({ launch: await fixture.launchInput() }, "reservation");
  expect(stopped.exitCode, stopped.stdout + stopped.stderr).toBe(interruptedExit);
  const [saved] = await fixture.launches();
  expect(saved?.value.codeRead).toMatchObject({ kind: "hosted", logicalPass: 1 });
  if (saved === undefined) throw new Error("Expected the launch to name the reservation");
  expect((await fixture.claims()).filter(claim => claim.hostedReservation !== undefined))
    .toMatchObject([{ logicalPass: 1, hostedReservation: expect.any(String) }]);
  expect(await fixture.dispatches()).toBe("");
  const retried = requestResult(await fixture.request({ launchId: saved.value.id }));
  expect(retried.handle.admission.logicalPass).toBe(1);
  expect(await fixture.launches()).toEqual([saved]);
  expect(await fixture.dispatches()).toBe("request");
}, testTimeout);

it("dispatches once after interruption at the pending hosted attempt", async () => {
  const fixture = await hostedCheckout();
  const stopped = await fixture.request({ launch: await fixture.launchInput() }, "pending");
  expect(stopped.exitCode, stopped.stdout + stopped.stderr).toBe(interruptedExit);
  const { saved, look } = await firstHostedLaunch(fixture);
  expect(await fixture.claims()).toEqual(expect.arrayContaining([
    expect.objectContaining({ logicalPass: look.logicalPass, pendingOperationId: expect.any(String) }),
  ]));
  expect(await fixture.dispatches()).toBe("");
  const retried = requestResult(await fixture.request({ launchId: saved.value.id }));
  expect(retried.handle.admission.logicalPass).toBe(look.logicalPass);
  expect(await fixture.dispatches()).toBe("request");
}, testTimeout);

it.each(["reservation", "pending", "ambiguous"] as const)(
  "retires hosted %s work after movement without sending it again", async stage => {
    const fixture = await hostedCheckout();
    const launch = await fixture.launchInput();
    if (stage === "ambiguous") await fixture.deliverReceipt({ ambiguousRequest: true });
    const started = await fixture.request({ launch }, stage === "ambiguous" ? undefined : stage);
    if (stage === "ambiguous") expect(JSON.parse(started.stdout)).toMatchObject({ state: "ambiguous-delivery" });
    else expect(started.exitCode, started.stdout + started.stderr).toBe(interruptedExit);
    const { saved } = await firstHostedLaunch(fixture);
    const vehicle = fixture.action.vehicle;
    if (vehicle?.kind !== "errand") throw new Error("Expected the Errand policy");
    const resolve = async () => {
      const headSha = await fixture.git("rev-parse", "HEAD");
      const result = await fixture.resolve({ schemaVersion: 1, lane: "standard", target: { repository, pullRequest, headSha },
        standardReview: vehicle.standardReview, completedPasses: 0, attempts: [] });
      return JSON.parse(result.stdout) as unknown;
    };
    expect(await resolve()).toMatchObject({ state: "closure-open", closure: { blockers: [{ kind: "code-read-pending" }] } });
    await fixture.git("commit", "--allow-empty", "-m", "Move past the interrupted look");
    expect(await resolve()).toMatchObject({ closure: { blockers: [], retired: [{ launchId: saved.value.id, headSha: fixture.headSha }] } });
    const records = stage === "reservation" ? [] : [{ value: { outcome: stage === "pending" ? "stale-target" : "ambiguous-delivery" } }];
    expect(await fixture.outcomes.list()).toMatchObject({ status: "complete", records });
    if (stage === "ambiguous") {
      const replay = await fixture.request({ launchId: saved.value.id });
      expect(JSON.parse(replay.stdout)).toMatchObject({ state: "ambiguous-delivery" });
      await fixture.git("reset", "--hard", fixture.headSha);
      expect(await resolve()).toMatchObject({ state: "closure-open", closure: { blockers: [{ kind: "code-read-pending" }] } });
    }
    expect(await fixture.dispatches()).toBe(stage === "ambiguous" ? "request" : "");
  }, testTimeout);

async function firstHostedLaunch(fixture: Awaited<ReturnType<typeof hostedCheckout>>) {
  const [saved] = await fixture.launches();
  if (saved?.value.codeRead?.kind !== "hosted") throw new Error("Expected the saved hosted launch");
  return { saved, look: saved.value.codeRead };
}

it.each([["admission", ""], ["provider", "request"]] as const)(
  "stops without dispatching again after interruption at the hosted %s write", async (interruption, dispatches) => {
    const fixture = await hostedCheckout();
    const stopped = await fixture.request({ launch: await fixture.launchInput() }, interruption);
    expect(stopped.exitCode, stopped.stdout + stopped.stderr).toBe(interruptedExit);
    const { saved, look } = await firstHostedLaunch(fixture);
    const index = new HostedRequestOwnerIndex(fixture.publisher);
    expect(await index.read(repositoryId, fixture.action, look.requestId)).toMatchObject({ phase: "admitted" });
    expect(await fixture.dispatches()).toBe(dispatches);
    const retried = await fixture.request({ launchId: saved.value.id });
    expect(retried.exitCode, retried.stdout + retried.stderr).toBe(0);
    expect(JSON.parse(retried.stdout)).toMatchObject({ state: "ambiguous-delivery", nextAction: "stop" });
    expect(await fixture.dispatches()).toBe(dispatches);
  }, testTimeout);

it("replays the durable hosted ending after interruption before cleaning up pending state", async () => {
  const fixture = await hostedCheckout();
  const request = requestResult(await fixture.request({ launch: await fixture.launchInput() }));
  const { saved, look } = await firstHostedLaunch(fixture);
  await fixture.deliverReceipt({});
  const stopped = await fixture.awaitReview(request.action, "outcome");
  expect(stopped.exitCode, stopped.stdout + stopped.stderr).toBe(interruptedExit);
  const listing = await fixture.outcomes.list();
  if (listing.status !== "complete") throw new Error(listing.reason);
  const [outcome] = listing.records;
  expect(outcome?.value).toMatchObject({ logicalPass: 1, outcome: "clean" });
  expect(outcome === undefined ? null : reviewOutcomeLaunchRequestId(outcome.value)).toBe(look.requestId);
  await fixture.publisher.update({ root: "review-gate", namespace: "identity" },
    `hosted-request-owner-${look.requestId.slice("sha256:".length)}.json`,
    () => ({ kind: "delete", result: undefined }));
  await fixture.unavailableBase();
  expect(requestResult(await fixture.request({ launchId: saved.value.id }))).toEqual(request);
  const awaited = await fixture.awaitReview(request.action);
  expect(awaited.exitCode, awaited.stdout + awaited.stderr).toBe(0);
  expect(JSON.parse(awaited.stdout)).toMatchObject({ state: "clean", completion: { kind: "starting-point" } });
  expect(await fixture.receiptReads()).toBe("receipt");
  expect(await fixture.dispatches()).toBe("request");
  expect(await fixture.launchedProgress()).toMatchObject({ completedPasses: 1, terminal: 1 });
}, testTimeout);

it("reuses a launch that never reached reservation at the same head and tip", async () => {
  const fixture = await hostedCheckout();
  const stopped = await fixture.request({ launch: await fixture.launchInput() }, "before-reservation");
  expect(stopped.exitCode, stopped.stdout + stopped.stderr).toBe(interruptedExit);
  const { saved, look } = await firstHostedLaunch(fixture);
  expect(await fixture.claims()).toMatchObject([{ hostedIntent: look.requestId, logicalPass: look.logicalPass }]);
  const request = requestResult(await fixture.request({ launchId: saved.value.id }));
  expect(request.handle.admission.logicalPass).toBe(look.logicalPass);
  expect(await fixture.launches()).toEqual([saved]);
  expect(await fixture.dispatches()).toBe("request");
}, testTimeout);

it("starts a different hosted launch when the unreserved launch's base tip moved", async () => {
  const fixture = await hostedCheckout();
  const stopped = await fixture.request({ launch: await fixture.launchInput() }, "before-reservation");
  expect(stopped.exitCode, stopped.stdout + stopped.stderr).toBe(interruptedExit);
  const { saved, look } = await firstHostedLaunch(fixture);
  const nextTip = await fixture.advanceBase();
  const stale = await fixture.request({ launchId: saved.value.id });
  expect(stale.exitCode).toBe(1);
  expect(JSON.parse(stale.stdout)).toMatchObject({ error: { message: expect.stringContaining("head or base changed") } });
  expect(await fixture.claims()).toMatchObject([{ hostedIntent: look.requestId, logicalPass: look.logicalPass }]);
  expect(await fixture.dispatches()).toBe("");
  const request = requestResult(await fixture.request({ launch: await fixture.launchInput() }));
  const current = (await fixture.launches()).find(record => record.value.id !== saved.value.id);
  expect(current?.value.codeRead).toMatchObject({ logicalPass: look.logicalPass + 1,
    admission: { observation: { baseTipSha: nextTip } } });
  expect(current?.value.codeRead?.requestId).not.toEqual(look.requestId);
  expect(request.handle.admission.logicalPass).toBe(look.logicalPass + 1);
  expect(await fixture.dispatches()).toBe("request");
}, testTimeout);

it("refuses when base removed earlier reviewed coverage without spending a pass", async () => {
  const fixture = await hostedCheckout("base-drops-reviewed-change");
  await seedConcludedLocalRead(fixture);
  const [launches, claims] = await Promise.all([fixture.launches(), fixture.claims()]);
  const result = await fixture.request({ launch: await fixture.launchInput() });
  expect(result.exitCode, result.stdout + result.stderr).toBe(1);
  expect(JSON.parse(result.stdout)).toMatchObject({
    reason: "earlier-coverage-changed",
    exits: [{ kind: "accepted-stop" }],
  });
  expect(await fixture.dispatches()).toBe("");
  expect(await fixture.launches()).toEqual(launches);
  expect(await fixture.claims()).toEqual(claims);
}, testTimeout);

it("names the pending local operation and how it can end", async () => {
  const fixture = await hostedCheckout();
  const running = ReviewOutcomeSchema.parse(localOutcome({
    target: fixture.readTarget, vehicle: { kind: "errand", identity: slug, claimId },
    lineage: { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: claimId, headSha: fixture.headSha },
  }));
  const local = LaneAttemptSchema.shape.local.unwrap().strip().parse(running.local);
  await recordLaneAttempt(fixture.inFlight, {
    repositoryId, lane: "standard", lineage: running.lineage, logicalPass: running.logicalPass,
    attemptId: running.attemptId, headSha: running.target.headSha, changeRequestId: null, sourceId: running.source.sourceId,
    local: { ...local, effectiveCoverage: null }, outcome: "pending", consumedPass: false, now: timestamp,
  });
  const result = await fixture.request({ launch: await fixture.launchInput() });
  expect(result.exitCode, result.stdout + result.stderr).toBe(1);
  expect(JSON.parse(result.stdout)).toMatchObject({
    reason: "local-review-pending", operationId: local.operationId, requestId: local.requestId,
    exits: [{ kind: "attest" }, { kind: "cancel" }],
    error: { message: expect.stringContaining(local.operationId) },
  });
  expect(await fixture.dispatches()).toBe("");
  expect(await fixture.launches()).toEqual([]);
}, testTimeout);

async function seedReservedHostedLaunch(fixture: Awaited<ReturnType<typeof hostedCheckout>>, pending: boolean) {
  const { action, baseTipSha, headSha, inFlight, mergeBase, publisher, readTarget, store, workItem } = fixture;
  const standardReview = action.vehicle?.kind === "errand" ? action.vehicle.standardReview : undefined;
  if (standardReview === undefined) throw new Error("Expected the Errand policy action");
  const { admission } = createHostedHandleFixture({ repositoryId, reviewTarget: readTarget, provider: action.provider,
    target: action.target, actorIdentity: "123", standardReview,
    vehicle: { kind: "errand", key: slug, claimId, branch, sources: [action.provider], standardReview } });
  const launchId = randomUUID();
  const requestId = reviewLaunchRequestId({ kind: "hosted", hostedAdmissionId: admission.admissionId,
    logicalPass: 1, retryGeneration: 0 });
  const index = new HostedRequestOwnerIndex(publisher);
  expect(await index.reserve({ repositoryId, workItem, request: action, requestId, lineage: admission.lineage, logicalPass: 1,
    completedPassesAtAdmission: 0, oldAdmissionAbsent: async () => true, oldPassCompleted: async () => false }))
    .toBe("reserved");
  await createReviewLaunch(store, workItem, { schemaVersion: 1, id: launchId, repositoryId,
    recordedAt: timestamp, binding: { kind: "errand", headSha },
    codeRead: { kind: "hosted", logicalPass: 1, retryGeneration: 0, requestId,
      admission: { headSha, admittedBase: "main", earlierStartingPoint: null,
        observation: { baseTipSha, mergeBaseSha: mergeBase, pullRequestBase: "main" } } },
  }, []);
  if (pending) {
    await expect(recordHostedRequestAdmission(inFlight, {
      request: action, repositoryId, lineage: admission.lineage, reviewTarget: readTarget, requirement: admission.requirement,
      progressVehicle: admission.vehicle, actorIdentity: admission.actorIdentity, authorizeCapacity: async () => {}, now: timestamp,
    })).resolves.toMatchObject({ state: "admitted", admission });
  }
  return { launchId, admission };
}

it.each([true, false])("resumes the exact reserved launch with pending state=%s", async pending => {
  const fixture = await hostedCheckout();
  const { launchId, admission } = await seedReservedHostedLaunch(fixture, pending);
  const before = await fixture.launches();
  const result = await fixture.request({ launchId });
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  expect(JSON.parse(result.stdout)).toMatchObject({ state: "requested", handle: { admission } });
  expect(await fixture.dispatches()).toBe("request");
  expect(await fixture.launches()).toEqual(before);
}, testTimeout);

it("binds the standing local pair and keeps the base tip distinct from the merge base", async () => {
  const fixture = await hostedCheckout("base-advances-cleanly");
  const { olderTarget } = fixture;
  if (olderTarget === undefined) throw new Error("Missing earlier local target");
  await seedConcludedLocalRead(fixture, { logicalPass: 2, recordedAt: "2026-10-19T12:02:00Z" });
  await seedConcludedLocalRead(fixture, { target: olderTarget, logicalPass: 1, recordedAt: "2026-10-19T12:01:00Z" });
  await seedConcludedLocalRead(fixture, { target: olderTarget, logicalPass: 3, unlaunched: true });
  const result = await fixture.request({ launch: await fixture.launchInput() });
  expect(result.exitCode, result.stdout + result.stderr).toBe(0);
  expect(fixture.baseTipSha).not.toBe(fixture.mergeBase);
  const latest = (await fixture.launches()).at(-1);
  expect(latest?.value.codeRead).toMatchObject({
    kind: "hosted", logicalPass: 4, retryGeneration: 0,
    admission: { earlierStartingPoint: {
      diffBaseSha: fixture.readTarget.diffBaseSha, headSha: fixture.readTarget.headSha,
    }, observation: { baseTipSha: fixture.baseTipSha, mergeBaseSha: fixture.mergeBase, pullRequestBase: "main" } },
  });
}, testTimeout);

it.each([
  { change: "unavailableRemoteBase", reason: "observation-unavailable", exit: { kind: "retry" } },
  { change: "retarget", reason: "base-mismatch", exit: { kind: "restore-admitted-base", base: "main" } },
] as const)("returns the typed $reason exit before reserving a pass", async ({ change, reason, exit }) => {
  const fixture = await hostedCheckout();
  const launch = await fixture.launchInput();
  await fixture[change]();
  const result = await fixture.request({ launch });
  expect(result.exitCode, result.stdout + result.stderr).toBe(1);
  expect(JSON.parse(result.stdout)).toMatchObject({ reason, exits: [exit] });
  expect(await fixture.dispatches()).toBe("");
  expect(await fixture.launches()).toEqual([]);
  expect(await fixture.claims()).toEqual([]);
}, testTimeout);

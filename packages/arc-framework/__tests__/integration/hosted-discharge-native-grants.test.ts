/** Native hosted discharge releases or reopens a clean terminal review by the extra-pass grants its owner stored. */
import { randomUUID } from "node:crypto";
import { createReviewLaunch } from "../../src/lib/store/kinds/review/launch/access.js";
import { reviewLaunchRequestId } from "../../src/lib/store/kinds/review/launch/request-id.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { localOutcome } from "../fixtures/review-outcome.js";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { bindNativeReviewPorts } from "../helpers/store/native-review-ports.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { createReviewDecisionPort } from "../../src/lib/store/kinds/review/decision/access.js";
import { createReviewRequirement, createReviewTarget } from "../../src/scripts/review-gate/core/gate-contract-v2.js";
import { acknowledgeHostedRequest, recordHostedAwaitAttempt, recordHostedRequestAdmission }
  from "../../src/scripts/review-gate/lane-progress.js";
import { hostedLaneAttemptId } from "../../src/scripts/review-gate/hosted/request.js";
import { createSingletonStandardReviewReservation } from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { createHostedReservationDischargeReader } from "../../src/scripts/review-gate/policy/hosted-reservation-discharge.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { resolveNativeExtraPassJudgment } from "../../src/scripts/review-gate/runtime/native-extra-pass.js";
import { SingletonPublicationBoundarySchema } from "../../src/lib/store/kinds/review/integration-boundary/singleton.js";
import { writeSubmissionBoundary } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { singletonReadinessFixture } from "../helpers/store/publication-fixture.js";
import { verificationTaskList } from "../fixtures/verification-task.js";
import { readHeadBoundSingletonStatus } from "../../src/scripts/review-gate/status-singleton.js";
import { singletonPublicationLineage } from "../../src/scripts/review-gate/runtime/singleton-publication.js";
import { readNativeDecisionSubject } from "../../src/scripts/review-gate/runtime/native-policy-grants.js";
import { handleReviewHostedAwait } from "../../src/handlers/review.js";
import type { HostedProcessRunner } from "../../src/scripts/review-gate/hosted/gh-process.js";
import { timeLimit } from "../helpers/time-limit.js";

// use an exact published head so the grants belong to the singleton and its launched look
async function hostedReview(launched = false) {
  const h = await createReviewRepositoryHarness();
  onTestFinished(h.cleanup);
  const { cwd, exec } = h.native, store = h.reference.store;
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  const projectId = "123e4567-e89b-42d3-a456-426614174099", name = "example", branch = "feat/example";
  await h.reference.seedProject(projectId);
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"),
    "branch.base: main\nreview.standard_sources: [codex-pr]\nreview.standard_max_passes: 1\n");
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/\n");
  await writeFile(join(cwd, "example.ts"), "export const value = 0;\n");
  await git("add", "."); await git("commit", "-m", "Configure project");
  const baseRevision = await git("rev-parse", "HEAD");
  await git("push", "origin", "HEAD:main");
  await git("switch", "-c", branch);
  await writeFile(join(cwd, "example.ts"), "export const value = 1;\n");
  await git("commit", "-am", "Implement example");
  const headSha = await git("rev-parse", "HEAD");
  const primary = await h.reference.seedMeta(name, { owner: "andrew", branch: null, state: "Integrating",
    currentWorkflow: "integrate-work-unit", taskList: "tasks-example.md" }, { kind: "active" }, {
    branches: [{ repository: projectId, ref: branch, linkedAs: "adopted", excluded: [] }],
  });
  const { owner } = primary.reference;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected the native owner generation");
  await h.reference.seed(recordReferences["work-item/task-list"](owner), verificationTaskList("x"));
  const ownerUid = owner.uid;
  const ports = bindNativeReviewPorts({ store, owner, publisher: new RepositoryGitCommonStatePublisher(exec, cwd),
    projectId: h.reference.projectId });
  const lineage = singletonPublicationLineage(ownerUid, headSha);
  const target = { repository: "owner/repository", pullRequest: 42, headSha };
  const reviewTarget = createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "change-set",
    repositoryId: projectId, baseRef: "main", diffBaseSha: baseRevision,
    diffBaseTree: await git("rev-parse", `${baseRevision}^{tree}`), headSha, headTree: await git("rev-parse", `${headSha}^{tree}`) });
  const obligation = { obligation: "required" as const, reasons: ["sensitive-change-set" as const],
    rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest,
    retrigger: "full-final" as const, count: 1 as const };
  const requirement = createReviewRequirement({ target: reviewTarget, projection: obligation,
    acceptableSources: [{ sourceKind: "hosted", qualifier: "codex-pr" }], initialAdmission: "automatic" });
  if (requirement === null) throw new Error("Expected a review requirement");
  const reservation = createSingletonStandardReviewReservation({ ownerUid, sourceId: "codex-pr",
    sources: ["codex-pr"], repository: target.repository, headSha, obligation });
  const readinessBinding = await singletonReadinessFixture({ cwd, exec, store, owner, repositoryId: projectId });
  const boundary = SingletonPublicationBoundarySchema.parse({ schemaVersion: 3, mode: "integration-boundary",
    locus: "publication-claimed", workUnit: name, ownerUid, headSha, readinessBinding, reservation,
    nextAction: { kind: "continue-publication", command: `git push -u origin ${branch}`, interactionText: "Continue publication." } });
  await writeSubmissionBoundary(cwd, boundary, null, { store, owner });
  if (launched) await ports.outcomes.create(ReviewOutcomeSchema.parse(localOutcome({
    target: reviewTarget, lineage, outcome: "terminal-failure",
  })));
  const admitted = await recordHostedRequestAdmission(ports.inFlight, { repositoryId: projectId, lineage,
    request: { schemaVersion: 1, target, provider: "codex-pr", coverage: "complete" }, reviewTarget, requirement,
    ...(launched ? { readPassClaims: () => ports.inFlight.readReviewPassClaims() } : {}),
    actorIdentity: "test-reviewer", authorizeCapacity: async () => undefined, now: "2026-10-30T15:01:00.000Z" });
  if (admitted.state !== "admitted") throw new Error(JSON.stringify(admitted));
  {
    const { admission } = admitted;
    await createReviewLaunch(store, owner, { schemaVersion: 1, id: randomUUID(), repositoryId: projectId,
      binding: { kind: "singleton", singleton: { workUnit: owner.name, uid: owner.uid, headSha } },
      artifacts: { design: [{ part: "spec", version: primary.version }], taskList: primary.version },
      criteria: [], recordedAt: "2026-10-30T15:01:00Z", codeRead: { kind: "hosted", admission: { headSha: reviewTarget.headSha, admittedBase: reviewTarget.baseRef, earlierStartingPoint: null,
          observation: { baseTipSha: reviewTarget.diffBaseSha, mergeBaseSha: reviewTarget.diffBaseSha, pullRequestBase: reviewTarget.baseRef } },
        logicalPass: admission.logicalPass, retryGeneration: 0, requestId: reviewLaunchRequestId({
          kind: "hosted", hostedAdmissionId: admission.admissionId, logicalPass: admission.logicalPass, retryGeneration: 0,
        }) } }, []);
  }
  const handle = { schemaVersion: 1 as const, provider: "codex-pr" as const, requestedCoverage: "complete" as const,
    effectiveCoverage: "complete" as const, target, admission: admitted.admission,
    artifact: { kind: "issue-comment" as const, id: "request-1", url: "https://example.test/request-1",
      createdAt: "2026-10-30T15:01:00.000Z" } };
  await acknowledgeHostedRequest(ports.inFlight, { admission: admitted.admission, handle, now: handle.artifact.createdAt });
  const invocation = { ...h.native, workItem: owner };
  const reader = createHostedReservationDischargeReader({ ...invocation, observedBaseTipSha: baseRevision });
  const discharge = () => reader({ reservation, approvedHead: headSha, baseRevision,
    changeRequest: { repository: target.repository, pullRequest: target.pullRequest }, singletonOwnerUid: ownerUid });
  const subject = await readNativeDecisionSubject({ ...invocation, target: reviewTarget, lineage, baseBranch: "main" });
  const grant = (extra: Pick<Parameters<typeof resolveNativeExtraPassJudgment>[0], "additionalPassAuthorization">) =>
    resolveNativeExtraPassJudgment({ facts: { decisions: createReviewDecisionPort(store, owner), readProjectId: h.reference.projectId },
      repositoryId: projectId, subject, lane: "standard", policyTarget: target,
      completedPasses: 1, ...(launched ? { nextLogicalPass: 3 } : {}), actor: "andrew", now: "2026-10-30T15:03:00Z", ...extra });
  const status = () => readHeadBoundSingletonStatus({ ...invocation, boundary, target, baseTipSha: baseRevision,
    statusRoute: { kind: "target", target: { repository: target.repository, headRef: branch, headSha } } });
  return { h, ports, projectId, branch, baseRevision, headSha, target, handle, discharge, grant, status };
}

it("discharges a clean terminal pass at the ceiling, then admits another pass once its owner stores an additional-pass "
  + "grant", async () => {
  const { ports, projectId, target, handle, discharge, grant } = await hostedReview();
  await recordHostedAwaitAttempt(ports.inFlight, { repositoryId: projectId, now: "2026-10-30T15:02:00.000Z",
    result: { schemaVersion: 1, mode: "review-hosted-await", handle, state: "clean", nextAction: "complete",
      reviewUrl: "https://example.test/clean-1" } });

  expect(await discharge()).toMatchObject({ discharged: true, nextSource: null });
  await grant({ additionalPassAuthorization: { target, lane: "standard", precedingProducerId: hostedLaneAttemptId(handle),
    completedPasses: 1, nextPass: 2 } });
  expect(await discharge()).toMatchObject({ discharged: false, nextSource: "codex-pr", terminalPolicyState: "ready",
    detail: "The recorded extra-pass judgment admits another review.", requestCoverage: "complete", completedPasses: 1,
    terminalAttempt: { sourceId: "codex-pr", outcome: "clean", reviewOperationId: hostedLaneAttemptId(handle) } });
}, timeLimit("derived43790ms"));

it("follows the pending await a native discharge emits, from a checkout naming no work item, to its clean verdict",
  async () => {
    const { h, branch, baseRevision, headSha, target, discharge } = await hostedReview();
    const pending = await discharge();
    expect(pending).toMatchObject({ discharged: false, nextSource: null, awaitAction: { operationRef: expect.any(String) } });
    const hostedRunner: HostedProcessRunner = { run: async args => {
      const endpoint = args[1] ?? "";
      const value = endpoint === `repos/${target.repository}/pulls/42` ? { number: 42, state: "open", merged: false,
        draft: false, head: { ref: branch, sha: headSha, repo: { full_name: target.repository } },
        base: { ref: "main", sha: baseRevision, repo: { full_name: target.repository } } }
        : endpoint.startsWith(`repos/${target.repository}/issues/42/comments?`) ? [[{ node_id: "clean-comment",
          html_url: "https://example.test/clean-1", user: { id: 199175422 }, performed_via_github_app: { id: 1144995 },
          body: `Codex Review: didn't find any major issues\nReviewed commit: ${headSha}`,
          created_at: "2026-10-30T15:02:00Z", updated_at: "2026-10-30T15:02:00Z" }]]
        : endpoint.startsWith(`repos/${target.repository}/pulls/42/reviews?`) ? [[]]
        : endpoint === "graphql" ? { data: { repository: { pullRequest: {
          reviewThreads: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } } } } } }
        : undefined;
      if (args[0] !== "api" || value === undefined) throw new Error(`Unexpected hosted command: ${args.join(" ")}`);
      return { stdout: JSON.stringify(value), stderr: "" };
    } };
    let output = "";
    await handleReviewHostedAwait("-", { readText: async () => JSON.stringify(pending.awaitAction),
      write: text => { output += text; }, setExitCode: () => undefined }, undefined, { ...h.native, hostedRunner });
    expect(JSON.parse(output)).toMatchObject({ state: "clean", nextAction: "complete" });
    expect(await discharge()).toMatchObject({ discharged: true, nextSource: null });
  }, timeLimit("derived43790ms"));

it("discharges an exact hosted producer at logical two and keeps an additional grant at completed count one", async () => {
  const { ports, projectId, target, handle, discharge, grant, status } = await hostedReview(true);
  expect(handle.admission.logicalPass).toBe(2);
  await recordHostedAwaitAttempt(ports.inFlight, { repositoryId: projectId, now: "2026-10-30T15:02:00.000Z",
    result: { schemaVersion: 1, mode: "review-hosted-await", handle, state: "clean", nextAction: "complete",
      reviewUrl: "https://example.test/clean-2" } });
  expect(await discharge()).toMatchObject({ discharged: true, nextSource: null });
  await grant({ additionalPassAuthorization: { target, lane: "standard", precedingProducerId: hostedLaneAttemptId(handle),
    completedPasses: 1, nextPass: 3 } });
  expect(await status()).toMatchObject({ state: "review-required", action: {
    additionalPassAuthorization: { completedPasses: 1, nextPass: 3 },
  } });
  expect(await discharge()).toMatchObject({ discharged: false, nextSource: "codex-pr", terminalPolicyState: "ready",
    completedPasses: 1, terminalAttempt: { reviewOperationId: hostedLaneAttemptId(handle) } });
}, timeLimit("derived43790ms"));

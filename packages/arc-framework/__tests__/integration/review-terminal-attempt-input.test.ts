import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";

import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { createReviewRequirement } from "../../src/scripts/review-gate/core/gate-contract-v2.js";
import { ReviewCommandErrorEnvelopeSchema } from "../../src/scripts/review-gate/core/review-command-envelope.js";
import { createHostedAdmission } from "../../src/scripts/review-gate/hosted/request.js";
import { resolveRepositoryIdentity } from "../../src/scripts/review-gate/hosts/local/git-common-state.js";
import { LocalReviewOperationStateStore } from "../../src/scripts/review-gate/hosts/local/operation-state-store.js";
import { deriveLocalReviewTarget } from "../../src/scripts/review-gate/hosts/local/repository-target.js";
import { laneProgressOperationId } from "../../src/scripts/review-gate/lane-progress.js";
import { ReviewPolicyCommandRequestSchema } from "../../src/scripts/review-gate/policy/review-policy-driver.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { pendingFrontlineRun } from "../fixtures/stored-frontline/operations.js";
import { FrontlineRunStateSchema } from "../../src/scripts/review-gate/core/operation-state-schema.js";
import { runArcWithStdin } from "../e2e/helpers.js";
import { responsePolicyRequestFixture } from "../fixtures/review-response-policy.js";
import { createHostedTerminalAttemptFixture, publishHostedTerminalProgressFixture } from "../fixtures/hosted-review.js";
import { makeGitExec } from "../helpers/integration.js";
import { runCli } from "../helpers/run-cli.js";
import { createTempRepoCore, removeGitBackedDirs } from "../helpers/temp-repo.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";

const roots: string[] = [];
afterEach(async () => {
  await removeGitBackedDirs(roots.splice(0));
});

describe("terminal attempt recovery through the CLI and repository records", () => {
  // The store reads review evidence from its records, keyed to a work item, so recovery from the repository's
  // machine-local operation records is the in-repo implementation's.
  useInRepoStoreForEach();
  it("refuses a frontline lane submitted to review resolve on stdin", async () => {
    const root = await createTempRepoCore({ prefix: "arc-resolve-input-", identity: "andrew" });
    roots.push(root);
    const exec = makeGitExec(root);
    await mkdir(join(root, ".arc/system"), { recursive: true });
    await writeFile(join(root, ".arc/system/arc-config.yml"), "branch.base: main\n");
    await exec("git", ["add", "."]);
    await exec("git", ["commit", "-m", "Configure review"]);
    const headSha = (await exec("git", ["rev-parse", "HEAD"])).stdout.trim();
    const request = responsePolicyRequestFixture({ headSha, sourceId: "codex-pr" });
    const result = await runArcWithStdin(["review", "resolve", "-", "--json"], root, JSON.stringify({
      ...request, lane: "frontline", completedPasses: 0, attempts: [],
    }));

    expect(JSON.parse(result.stdout)).toMatchObject({
      mode: "review-resolve",
      error: { code: "invalid-input", message: expect.stringMatching(/lane[\s\S]*standard/iu) },
    });
    expect(result.exitCode, result.stderr).toBe(1);
  });

  it.each(["short pass count", "duplicate source", "forced source", "grant progress"])("recovers %s through the unchanged terminal producer", async scenario => {
    const root = await createTempRepoCore({ prefix: "arc-terminal-input-", identity: "andrew" });
    roots.push(root);
    const exec = makeGitExec(root);
    await mkdir(join(root, ".arc/system"), { recursive: true });
    const provider = scenario === "forced source" ? "coderabbit-pr" : "codex-pr";
    await writeFile(join(root, ".arc/system/arc-config.yml"),
      "review.standard_sources: [codex-pr, coderabbit-pr]\nreview.standard_max_passes: 2\n");
    await exec("git", ["add", "."]);
    await exec("git", ["commit", "-m", "base"]);
    await exec("git", ["update-ref", "refs/remotes/origin/main", "HEAD"]);
    await exec("git", ["switch", "-c", "feature"]);
    await exec("git", ["commit", "--allow-empty", "-m", "review target"]);
    const publisher = new RepositoryGitCommonStatePublisher(exec, root);
    const repositoryId = await resolveRepositoryIdentity(publisher);
    const reviewTarget = await deriveLocalReviewTarget({ exec, cwd: root, baseRef: "main", repositoryId });
    const target = { repository: "owner/repo", pullRequest: 42, headSha: reviewTarget.headSha };
    const standardReview = {
      obligation: "required" as const, reasons: ["sensitive-change-set" as const],
      rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest,
      retrigger: "full-final" as const, count: 1 as const,
    };
    const requirement = createReviewRequirement({ target: reviewTarget, projection: standardReview,
      acceptableSources: [{ sourceKind: "hosted", qualifier: provider }], initialAdmission: "automatic" });
    if (requirement === null) throw new Error("expected hosted review requirement");
    const lineage = { kind: "head-bound" as const, vehicleKind: "review-target" as const,
      vehicleIdentity: reviewTarget.targetId, headSha: target.headSha };
    const store = new LocalReviewOperationStateStore(publisher);
    const operationId = laneProgressOperationId({ lane: "standard", repositoryId, headSha: target.headSha, lineage });
    let producerId = "";
    for (const logicalPass of [1, 2]) {
      const admission = createHostedAdmission({ schemaVersion: 1, repositoryId, lineage, logicalPass,
        sourceId: provider, target, requestedCoverage: "complete", reviewTarget, requirement,
        actorIdentity: "github-user-1" });
      const terminal = createHostedTerminalAttemptFixture({ admission, outcome: "clean" });
      producerId = terminal.attemptId;
      await publishHostedTerminalProgressFixture(store, { operationId, repositoryId, lineage, logicalPass,
        changeRequestId: "pull/42", headSha: target.headSha, sourceId: provider, outcome: "clean", terminal,
        now: "2026-10-13T00:00:00Z" });
    }
    const request = ReviewPolicyCommandRequestSchema.parse({ schemaVersion: 1, target, lane: "standard",
      frontlineActive: false, standardReview, completedPasses: scenario === "short pass count" ? 1 : scenario === "grant progress" ? 3 : 2,
      attempts: scenario !== "duplicate source"
        ? [{ sourceId: "codex-pr", outcome: "clean", reviewOperationId: producerId }]
        : [{ sourceId: "codex-pr", outcome: "rate-limited" },
          { sourceId: "coderabbit-pr", outcome: "clean", reviewOperationId: producerId }],
      scopeSelection: { mode: "whole-target", target }, invocation: { mode: "force", sourceId: "codex-pr" },
      ...(scenario === "grant progress" ? {
        ceilingOverride: { target, lane: "standard", exhaustedPassCount: 2, nextPass: 3 },
        additionalPassAuthorization: { target, lane: "standard", precedingProducerId: producerId, completedPasses: 3, nextPass: 4 },
      } : {}) });
    const input = join(root, ".git/terminal-request.json");
    await writeFile(input, JSON.stringify(request));
    const before = await store.readOperation(operationId);
    const refusal = await runCli(["review", "resolve", input, "--json"], { cwd: root });
    expect(refusal.exitCode, refusal.stderr).toBe(1);
    const error = ReviewCommandErrorEnvelopeSchema.parse(JSON.parse(refusal.stdout));
    expect(error.error.code).toBe("invalid-input");
    if (error.mode !== "review-resolve" || !("remedy" in error) || error.remedy === undefined) throw new Error("expected a corrected-input remedy");
    expect(error.remedy.text).toContain(scenario === "short pass count" || scenario === "grant progress" ? "completedPasses to 2" : `sourceId to ${provider}`);
    expect(error.remedy.argv).toEqual(["arc", "review", "resolve", "-"]);
    const { invocation, ...expectedRequest } = request;
    delete expectedRequest.ceilingOverride;
    delete expectedRequest.additionalPassAuthorization;
    expect(error.remedy.stdin).toMatchObject({ ...expectedRequest, completedPasses: 2,
      attempts: [{ sourceId: provider, outcome: "clean", reviewOperationId: producerId }] });
    expect(ReviewPolicyCommandRequestSchema.parse(error.remedy.stdin).invocation)
      .toEqual(scenario === "forced source" ? undefined : invocation);
    if (scenario === "grant progress") {
      expect(error.remedy.stdin).not.toHaveProperty("ceilingOverride");
      expect(error.remedy.stdin).not.toHaveProperty("additionalPassAuthorization");
    }
    await writeFile(input, JSON.stringify(error.remedy.stdin));
    const replay = await runCli(["review", "resolve", input, "--json"], { cwd: root });
    expect(replay.exitCode, replay.stderr).toBe(0);
    expect(JSON.parse(replay.stdout)).toMatchObject({ state: "pass-complete", nextAction: "none",
      passBudget: { completePasses: 2, ceiling: 2 },
      payload: { verifiedTerminalSignal: { coverageAdequate: true, confirmedFindingCount: 0 } } });
    expect(await store.readOperation(operationId)).toEqual(before);
  });

  it("refuses to replay a frontline correction and preserves the stored producer", async () => {
    const root = await createTempRepoCore({ prefix: "arc-terminal-lane-", identity: "andrew" });
    roots.push(root);
    const exec = makeGitExec(root);
    await mkdir(join(root, ".arc/system"), { recursive: true });
    await writeFile(join(root, ".arc/system/arc-config.yml"),
      "review.standard_sources: [codex-pr]\nreview.standard_max_passes: 3\n");
    await exec("git", ["add", "."]);
    await exec("git", ["commit", "-m", "base"]);
    await exec("git", ["update-ref", "refs/remotes/origin/main", "HEAD"]);
    await exec("git", ["switch", "-c", "feature"]);
    await exec("git", ["commit", "--allow-empty", "-m", "review target"]);
    const publisher = new RepositoryGitCommonStatePublisher(exec, root);
    const repositoryId = await resolveRepositoryIdentity(publisher);
    const target = await deriveLocalReviewTarget({ exec, cwd: root, baseRef: "main", repositoryId });
    const run = FrontlineRunStateSchema.parse({ ...pendingFrontlineRun.expected.state, repositoryId,
      targetId: target.targetId, lineage: { kind: "head-bound", vehicleKind: "review-target",
        vehicleIdentity: target.targetId, headSha: target.headSha } });
    const store = new LocalReviewOperationStateStore(publisher);
    await store.publishOperation(run, 0);
    const request = responsePolicyRequestFixture({ headSha: target.headSha,
      sourceId: "codex-pr", reviewOperationId: run.operationId });
    const input = join(root, ".git/terminal-request.json");
    const submitted = { ...request, frontlineActive: true,
      attempts: request.attempts.map(attempt => ({ ...attempt, outcome: "clean" })),
      ceilingOverride: { target: request.target, lane: "standard", exhaustedPassCount: 0, nextPass: 1 },
      additionalPassAuthorization: { target: request.target, lane: "standard",
        precedingProducerId: run.operationId, completedPasses: 1, nextPass: 2 } };
    await writeFile(input, JSON.stringify(submitted));
    const before = await store.readOperationSnapshot();
    const refusal = await runCli(["review", "resolve", input, "--json"], { cwd: root });
    expect(refusal.exitCode, refusal.stderr).toBe(1);
    const error = ReviewCommandErrorEnvelopeSchema.parse(JSON.parse(refusal.stdout));
    expect(error).toMatchObject({
      error: { code: "invalid-input", message: "This ARC version has no frontline review lane." },
      remedy: { text: expect.stringContaining("Finish the unit, through its merge") },
    });
    expect(error).toMatchObject({ remedy: { argv: ["arc", "review", "resolve", "-"], stdin: submitted } });
    expect(await store.readOperationSnapshot()).toEqual(before);
  });
});

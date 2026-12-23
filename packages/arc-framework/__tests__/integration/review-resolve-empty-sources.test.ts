/** Standard review resolution with an empty configured source list. */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { handleReviewResolve } from "../../src/handlers/review.js";
import { serializeTransientIdentityRecord, TransientIdentityRecordV3Schema } from "../../src/lib/errand/identity-record.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { createRepositoryReviewResultReader } from "../../src/scripts/review-gate/hosts/local/review-result-reader-composition.js";
import { projectReviewPolicyAttempt } from "../../src/scripts/review-gate/policy/review-policy-driver.js";
import { projectStandardReviewObligation } from "../../src/scripts/review-gate/policy/standard-review-projection.js";
import { resolveReviewRouting } from "../../src/scripts/review-gate/policy/routing.js";
import { responsePolicyRequestFixture } from "../fixtures/review-response-policy.js";
import { runHandlerAt } from "../helpers/handler.js";
import { inProcessReview, localReviewResult } from "../helpers/in-process-review.js";
import { makeGitExec } from "../helpers/integration.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";
import { createTempRepoCore, removeGitBackedDir } from "../helpers/temp-repo.js";
import { LocalPrepareCommandEnvelopeSchema } from "../../src/scripts/review-gate/core/review-local-continuations.js";

useInRepoStoreForEach();

const routingFacts = {
  contentKind: "code-bearing", reviewRisk: "sensitive", changeDeterminacy: "ordinary",
  ownership: "self", surfaceAuthority: "ordinary",
};

async function errand() {
  const primary = await createTempRepoCore({ prefix: "arc-resolve-empty-sources-", identity: "andrew" });
  const root = `${primary}-errand`;
  onTestFinished(async () => {
    await removeGitBackedDir(root);
    await removeGitBackedDir(primary);
  });
  const exec = makeGitExec(primary);
  const git = async (cwd: string, ...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  const branch = "fix/small-change";
  const identity = TransientIdentityRecordV3Schema.parse({
    version: 3, kind: "errand", slug: "small-change", branch,
    claimId: "0123456789abcdef0123456789abcdef",
    purpose: "errand", origin: "description", originEntry: null, intent: "Change a source file",
    state: "open", savedHead: null, changeRequest: null,
    createdAt: "2026-10-18T00:00:00Z", updatedAt: "2026-10-18T00:00:00Z",
  });
  await writeFile(join(primary, identity.slug), serializeTransientIdentityRecord(identity));
  await git(primary, "add", identity.slug);
  await git(primary, "commit", "-m", "Record Errand identity");
  const origin = join(primary, ".git", "origin.git");
  await git(primary, "init", "--bare", origin);
  await git(primary, "remote", "add", "origin", origin);
  await git(primary, "push", "origin", "main");
  await git(primary, "update-ref", "refs/arc/user/andrew/errands", "HEAD");
  await git(primary, "worktree", "add", "-b", branch, root, "HEAD");
  await writeFile(join(primary, ".git/info/exclude"), ".arc/system/\n", { flag: "a" });
  await writeWorktreeMarker(root, { spawnedByArc: true,
    createdFor: { kind: "errand", slug: identity.slug, claimId: identity.claimId },
    spawningIdentity: "andrew", createdAt: identity.createdAt, provisioning: "ready" });
  await mkdir(join(root, ".arc/system"), { recursive: true });
  const setSources = (sources: readonly string[]) => writeFile(join(root, ".arc/system/arc-config.yml"),
    `branch.base: main\nreview.standard_sources: [${sources.join(", ")}]\n`);
  await setSources([]);
  await writeFile(join(root, "change.txt"), "Reviewed change\n");
  await git(root, "add", "change.txt");
  await git(root, "commit", "-m", "Make the change");
  const headSha = await git(root, "rev-parse", "HEAD");
  const request = {
    schemaVersion: 1, lane: "standard", frontlineActive: false,
    target: { repository: "owner/repo", pullRequest: null, headSha },
    standardReview: projectStandardReviewObligation(resolveReviewRouting({}).decision),
    completedPasses: 0, attempts: [],
  };
  const resolve = async (input: unknown) => {
    const result = await runHandlerAt(root, () => handleReviewResolve("-", {
      readText: async () => JSON.stringify(input),
    }));
    return { exitCode: result.exitCode, envelope: JSON.parse(result.stdout) as unknown };
  };
  return { root, request, resolve, setSources };
}

async function reviewedErrand(outcome: "clean" | "findings") {
  const fixture = await errand();
  await fixture.setSources(["delegated-agent"]);
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await inProcessReview.prepare(fixture.root, {
    schemaVersion: 1, evaluatorIdentity: "independent-reviewer", routingFacts,
  }));
  if (prepared.state !== "ready") throw new Error(`Expected a local review: ${JSON.stringify(prepared)}`);
  const { payload } = prepared;
  const findings = outcome === "clean" ? [] : [
    { findingId: "finding-1", severity: "major", locus: "change.txt:1", evidenceUrlOrId: "test://finding" },
  ];
  await inProcessReview.attest(fixture.root, localReviewResult(payload, "errand-review", findings));
  const publisher = new RepositoryGitCommonStatePublisher(makeGitExec(fixture.root), fixture.root);
  const result = await createRepositoryReviewResultReader(publisher).readResult(payload.operationId);
  const { obligation, reasons, rubricVersion, rubricDigest, retrigger, count } = result.requirement;
  const request = responsePolicyRequestFixture({
    repository: `local/${result.repositoryId}`, headSha: result.target.headSha,
    reviewOperationId: result.producerId, completedPasses: result.admission.logicalPass,
    standardReview: { obligation, reasons, rubricVersion, rubricDigest, retrigger, count },
  });
  await fixture.setSources([]);
  return { ...fixture, request: { ...request, attempts: [projectReviewPolicyAttempt({
    attemptId: result.producerId, sourceId: "delegated-agent", outcome: result.originalOutcome,
  })] } };
}

it("resolves an Errand with a recorded clean attempt when standard review is off", async () => {
  const { request, resolve } = await reviewedErrand("clean");
  expect(await resolve(request)).toMatchObject({
    exitCode: 0, envelope: { state: "no-op", payload: { attemptedSources: request.attempts } },
  });
});

it("resolves an Errand with an explicit source when standard review is off", async () => {
  const { request, resolve } = await errand();
  expect(await resolve({ ...request, invocation: { mode: "force", sourceId: "codex-pr" } }))
    .toMatchObject({ exitCode: 0, envelope: { state: "no-op" } });
});

it("refuses a source attempted after a non-fall-through outcome when standard review is off", async () => {
  const { request, resolve } = await errand();
  const attempts = [
    projectReviewPolicyAttempt({ attemptId: "hosted-attempt", sourceId: "codex-pr", outcome: "terminal-failure" }),
    projectReviewPolicyAttempt({ attemptId: "local-attempt", sourceId: "delegated-agent", outcome: "transient-unavailable" }),
  ];
  expect(await resolve({ ...request, target: { ...request.target, pullRequest: 42 }, attempts })).toMatchObject({ exitCode: 1, envelope: { error: {
    message: expect.stringContaining("no source may be attempted after a non-fall-through outcome"),
  } } });
});

it("refuses an Errand findings result without approved dispositions when standard review is off", async () => {
  const { request, resolve } = await reviewedErrand("findings");
  expect(await resolve(request)).toMatchObject({ exitCode: 1, envelope: { error: {
    message: expect.stringContaining("terminal findings producer has no approved disposition record"),
  } } });
});

it("retains fallback attempts in a corrected terminal request when standard review is off", async () => {
  const { request, resolve } = await reviewedErrand("clean");
  const attempts = [
    projectReviewPolicyAttempt({ attemptId: "hosted-attempt", sourceId: "codex-pr", outcome: "rate-limited" }),
    ...request.attempts,
  ];
  expect(await resolve({ ...request, target: { ...request.target, pullRequest: 42 }, attempts, completedPasses: 2 }))
    .toMatchObject({ exitCode: 1, envelope: {
      error: { message: expect.stringContaining("review producer logical pass does not match completed progress") },
      remedy: { stdin: { completedPasses: 1, attempts } },
    } });
});

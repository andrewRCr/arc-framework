/** Provisional successors after a repository empties its standard review source list */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { TransientIdentityRecordSchema } from "../../src/lib/errand/identity-record.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { createCandidateAttestation } from "../../src/lib/work-unit/candidate-attestation.js";
import { writeCandidateRecord } from "../../src/lib/work-unit/candidate-record-store.js";
import { collectGitCandidateSubject } from "../../src/lib/work-unit/git-candidate-subject.js";
import { readSubmissionBoundaryVersioned, writeSubmissionBoundary } from "../../src/lib/work-unit/submission-boundary-store.js";
import { createStandardReviewReservation, IntegrationBoundaryLocusSchema, projectPublicationBoundary } from
  "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { resolveReviewRouting } from "../../src/scripts/review-gate/policy/routing.js";
import { projectStandardReviewObligation } from "../../src/scripts/review-gate/policy/standard-review-projection.js";
import type { ReviewInvocationOptions } from "../../src/scripts/review-gate/runtime/invocation.js";
import { createLocalPrepareDependencies } from "../../src/scripts/review-gate/runtime/local-prepare-composition.js";
import { inProcessReview, localReviewResult } from "../helpers/in-process-review.js";
import { useInRepoStore } from "../helpers/in-repo-store-override.js";
import { makeGitExec } from "../helpers/integration.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { createTempRepoCore, removeGitBackedDir } from "../helpers/temp-repo.js";
import { LocalPrepareCommandEnvelopeSchema, ReduceCommandEnvelopeSchema } from "../../src/scripts/review-gate/core/review-local-continuations.js";
import { printedRespond } from "../helpers/printed-respond.js";
import { timeLimit } from "../helpers/time-limit.js";

const configPath = ".arc/system/arc-config.yml";
const timestamp = "2026-11-11T18:00:00Z";
const routingFacts = { contentKind: "code-bearing", reviewRisk: "sensitive", changeDeterminacy: "ordinary",
  ownership: "self", surfaceAuthority: "ordinary" } as const;

function writeReviewConfig(cwd: string, sources: readonly string[], maxPasses: number) {
  return writeFile(join(cwd, configPath),
    `branch.base: main\nreview.standard_sources: [${sources.join(", ")}]\nreview.standard_max_passes: ${maxPasses}\n`);
}

async function createContribution(cwd: string, branch: string, sources: readonly string[], maxPasses: number) {
  const exec = makeGitExec(cwd);
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  await git("config", "arc.identity", "andrew");
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  // keep the configuration change at the admitted head and exclude operational state from the contribution
  await writeFile(join(cwd, ".gitignore"), `${configPath}\n.arc/system/.internal/\n.arc/user/\n`);
  await writeReviewConfig(cwd, sources, maxPasses);
  await writeFile(join(cwd, "example.ts"), "export const value = 0;\n");
  await git("add", ".");
  await git("commit", "-m", "Configure review");
  const baseRevision = await git("rev-parse", "HEAD");
  await git("switch", "-c", branch);
  await writeFile(join(cwd, "example.ts"), "export const value = 1;\n");
  await git("commit", "-am", "Reviewed change");
  return { exec, git, baseRevision };
}

async function candidateRepository(reserved: boolean) {
  useInRepoStore();
  const cwd = await createTempRepoCore({ prefix: "arc-respond-review-off-" });
  onTestFinished(() => removeGitBackedDir(cwd));
  const branch = "feat/example", workUnit = "example";
  const sources = reserved ? ["codex-pr", "delegated-agent"] : ["delegated-agent"];
  const { exec, git, baseRevision } = await createContribution(cwd, branch, sources, 4);
  const origin = join(cwd, ".git", "origin.git");
  await git("init", "--bare", origin);
  await git("remote", "add", "origin", origin);
  await git("push", "origin", "main");
  const collected = await collectGitCandidateSubject({ cwd, name: workUnit, baseBranch: "main", exec });
  if (collected.status !== "collected") throw new Error(collected.detail);
  const subject = collected.target.subject;
  const attestation = createCandidateAttestation({ workUnit, subject, baseRevision, attestedBy: "andrew",
    attestedAt: timestamp, verificationEvidenceRef: "test://verified" });
  const { candidateId } = attestation;
  const candidateSubjectDigest = subject.subjectDigest;
  await mkdir(join(cwd, ".arc/active"), { recursive: true });
  await writeFile(join(cwd, ".arc/active/meta-example.md"), makeMetaFixture(workUnit, {
    state: "Integrating", currentWorkflow: "integrate-work-unit", owner: "andrew", branch, workClass: "Light",
    taskList: "tasks-example.md",
  }));
  await writeCandidateRecord(cwd, workUnit, { schemaVersion: 1, semanticsVersion: "candidate-attestation/v1",
    attestation, subject, transitions: [], lineageAttestations: [] }, null);
  await writeSubmissionBoundary(cwd, IntegrationBoundaryLocusSchema.parse({ schemaVersion: 1,
    mode: "pre-publication-review", workUnit, candidateId, candidateSubjectDigest, locus: "candidate-review-pending",
    nextAction: { kind: "run-self-review", command: "self-review", interactionText: "Review the Candidate." },
    policy: null, reservation: null }), null);
  await git("add", ".");
  await git("commit", "-m", "Record Candidate");
  if (reserved) {
    const dependencies = createLocalPrepareDependencies({ cwd, exec });
    const { authority } = await dependencies.resolveAuthority("independent-reviewer");
    const assurance = await dependencies.composeAssurance(authority);
    if (assurance.status !== "resolved") throw new Error("Expected resolved Candidate assurance");
    const obligation = projectStandardReviewObligation(resolveReviewRouting({ schemaVersion: 1, ...routingFacts,
      changeSetState: "known", assurance: assurance.assurance, activity: assurance.activity }).decision);
    const reservation = createStandardReviewReservation({ candidateId, sourceId: "codex-pr", sources, obligation,
      target: { kind: "pinned-head", repository: "owner/repo", headSha: await git("rev-parse", "HEAD") } });
    const current = await readSubmissionBoundaryVersioned(cwd, workUnit);
    await writeSubmissionBoundary(cwd, projectPublicationBoundary({ workUnit, branch, candidateId, candidateSubjectDigest,
      reservation, changeRequest: { repository: "owner/repo", pullRequest: 42 } }, 1), current.version);
  }
  return cwd;
}

async function errandRepository() {
  const harness = await createReviewRepositoryHarness();
  onTestFinished(harness.cleanup);
  const { cwd } = harness.native;
  const slug = "repair", branch = "chore/repair", claimId = "1".repeat(32);
  await harness.reference.seedProject("123e4567-e89b-42d3-a456-426614174099");
  await createContribution(cwd, branch, ["delegated-agent"], 1);
  const errand = TransientIdentityRecordSchema.parse({ version: 3, kind: "errand", purpose: "errand", slug,
    claimId, intent: "Repair example", owner: "andrew", origin: "description", originEntry: null, branch,
    state: "open", savedHead: null, changeRequest: null, createdAt: timestamp, updatedAt: timestamp });
  if (errand.kind !== "errand") throw new Error("Expected an Errand");
  const primary = await harness.reference.seedErrand(errand);
  await writeWorktreeMarker(cwd, { spawnedByArc: false, spawningIdentity: "andrew", createdAt: timestamp,
    provisioning: "ready", createdFor: { kind: "errand", slug, claimId } });
  return { cwd, invocation: { ...harness.native, workItem: primary.reference.owner } };
}

async function admitFinding(cwd: string, severity: "major" | "minor", invocation?: ReviewInvocationOptions,
  forceLocal = false) {
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await inProcessReview.prepare(cwd, { schemaVersion: 1,
    evaluatorIdentity: "independent-reviewer", routingFacts,
    ...(forceLocal ? { policyJudgment: { invocation: { mode: "force", sourceId: "delegated-agent" } } } : {}),
  }, invocation));
  if (prepared.state !== "ready") throw new Error(JSON.stringify(prepared));
  const { operationId, operationRef } = prepared.payload;
  const finding = { findingId: "finding-1", severity, locus: "example.ts:1", evidenceUrlOrId: "source:example.ts:1" };
  const attested = await inProcessReview.attest(cwd, { ...localReviewResult(prepared.payload, "local-review", [finding]),
    operationRef }, invocation);
  expect(attested.state).toBe("attested-current");
  const reduced = ReduceCommandEnvelopeSchema.parse(await inProcessReview.reduce(cwd, { schemaVersion: 1, operationId,
    operationRef }, invocation));
  if (reduced.state !== "findings") throw new Error(JSON.stringify(reduced));
  return { schemaVersion: 1, source: reduced.payload.responseSource, proposal: {
    proposedVerification: severity === "major" ? "full" : "focused", severityGatingPolicy: { minorGating: "record-only" },
    findings: [{ findingId: finding.findingId, sourceVerification: "verified", verificationRefs: [finding.evidenceUrlOrId],
      verifiedSeverity: severity, disposition: "fix", title: "Repair the value", issue: "The value needs repair.",
      rationale: "The source confirms this.", recommendation: "Correct the value.", openQuestions: [] }],
  } };
}

async function projectedResponse(cwd: string, request: unknown, invocation?: ReviewInvocationOptions) {
  const response = printedRespond(await inProcessReview.respond(cwd, request, invocation));
  if (response.state !== "awaiting-approval") throw new Error(JSON.stringify(response));
  return response.payload.provisionalPassAssessment;
}

it("projects review off for a material fix on a Candidate without a reservation", async () => {
  const cwd = await candidateRepository(false);
  const request = await admitFinding(cwd, "major");
  await writeReviewConfig(cwd, [], 4);
  expect(await projectedResponse(cwd, request)).toMatchObject({
    capPosition: "below-ceiling", proposedSignal: { materialFix: true }, fixConsequence: { kind: "review-off" },
    potentialStopReason: null, nextPassAuthority: "none",
    summaryText: expect.stringContaining("No further review runs at the fixed head because standard review is off."),
    nextActivityText: "no further review because standard review is off",
  });
}, timeLimit("derived65685ms"));

it("projects review off for a focused minor fix at an Errand's pass ceiling", async () => {
  const { cwd, invocation } = await errandRepository();
  const request = await admitFinding(cwd, "minor", invocation);
  await writeReviewConfig(cwd, [], 1);
  expect(await projectedResponse(cwd, request, invocation)).toMatchObject({
    capPosition: "at-ceiling", proposedSignal: { maxConfirmedSeverity: "minor", materialFix: false },
    fixConsequence: { kind: "review-off" }, potentialStopReason: null, nextPassAuthority: "none",
  });
}, timeLimit("derived65685ms"));

it("still projects a next pass for a material fix with a hosted-first reservation", async () => {
  const cwd = await candidateRepository(true);
  const request = await admitFinding(cwd, "major", undefined, true);
  await writeReviewConfig(cwd, [], 4);
  expect(await projectedResponse(cwd, request)).toMatchObject({
    capPosition: "below-ceiling", proposedSignal: { materialFix: true },
    fixConsequence: { kind: "next-pass", coverage: "incremental-when-proven" }, potentialStopReason: null,
  });
}, timeLimit("derived65685ms"));

/** Candidate chain confirmation through production pre-publication dependencies and real records. */
import { assertEvidenceBoundCandidateHostedReservationPolicyAdmission } from "../../src/scripts/review-gate/policy/hosted-reservation-admission.js";
import { readLaneProgressOwner, readLaneResponsePerformance } from "../../src/scripts/review-gate/lane-progress.js";
import type { LocalReviewCoverageAdmission } from "../../src/scripts/review-gate/core/local-review-coverage.js";
import { resolveCandidateRecordRelativePath } from "../../src/lib/store/kinds/review/paths.js";
import { readConfigSettings } from "../../src/lib/config/status-reader.js";
import type { ReviewStatusPolicyJudgment } from "../../src/scripts/review-gate/status-judgment.js";
import { composePublishedSingletonReview } from "../../src/scripts/review-gate/status-singleton.js";
import { resolveReviewStatus } from "../../src/scripts/review-gate/status.js";
import { runHandlerAt } from "../helpers/handler.js";
import { projectStandardReviewObligation } from "../../src/scripts/review-gate/policy/standard-review-projection.js";
import { resolveReviewRouting } from "../../src/scripts/review-gate/policy/routing.js";
import { deriveLocalReviewTargetFromCoordinates } from "../../src/scripts/review-gate/hosts/local/repository-target.js";
import { createHostedReservationDischargeReader } from "../../src/scripts/review-gate/policy/hosted-reservation-discharge.js";
import { SlugSchema } from "../../src/lib/kernel/schema/slug.js";
import { mkdir, writeFile } from "node:fs/promises";
import { join, sep } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { GitExec } from "../../src/lib/git/exec.js";
import { readSubmissionBoundaryVersioned, writeSubmissionBoundary } from "../../src/lib/work-unit/submission-boundary-store.js";
import { createStandardReviewReservation, IntegrationBoundaryLocusSchema, projectPublicationBoundary } from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { handleReviewHostedRequest, handleReviewHostedAwait, handleReviewLocalPrepare, handleReviewResolve } from "../../src/handlers/review.js";
import { createRespondDependencies } from "../../src/scripts/review-gate/runtime/respond-composition.js";
import { createLocalPrepareDependencies } from "../../src/scripts/review-gate/runtime/local-prepare-composition.js";
import { prepareLocalReview } from "../../src/scripts/review-gate/runtime/local-prepare.js";
import { quoteShellArgument } from "../../src/lib/release/commit-message-retry.js";
import { responsePolicyRequestFixture } from "../fixtures/review-response-policy.js";
import { resolveRealProgram, writeFakeProgram } from "../helpers/fake-program.js";
import { inProcessReview, localReviewResult, type PreparedLocalReview } from "../helpers/in-process-review.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { runWithPath } from "../helpers/process-path.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { CandidateReviewApplicabilitySelectionV1Schema, createCandidateAttestation, createCandidateReviewResponseEvidence,
  createCandidateVerificationResponseEvidence } from "../../src/lib/work-unit/candidate-attestation.js";
import { readCandidateRecordVersioned, writeCandidateRecord } from "../../src/lib/work-unit/candidate-record-store.js";
import { collectGitCandidateSubject } from "../../src/lib/work-unit/git-candidate-subject.js";
import { ApprovedDispositionRecordSchema } from "../../src/scripts/review-gate/core/advisory-records.js";
import { createFixAuthorization, consumeFixAuthorization } from "../../src/scripts/review-gate/core/fix-authorization.js";
import { canonicalDigest } from "../../src/lib/kernel/index.js";
import { createReviewRequirement, createReviewTarget } from "../../src/scripts/review-gate/core/gate-contract-v2.js";
import { createHostedAdmission, type HostedRequestHandle } from "../../src/scripts/review-gate/hosted/request.js";
import { LocalApprovedDispositionRecordStore } from "../../src/scripts/review-gate/hosts/local/disposition-record-store.js";
import { LocalReviewOperationStateStore } from "../../src/scripts/review-gate/hosts/local/operation-state-store.js";
import { resolveRepositoryIdentity } from "../../src/scripts/review-gate/hosts/local/git-common-state.js";
import { createRepositoryReviewResultReader } from "../../src/scripts/review-gate/hosts/local/review-result-reader-composition.js";
import { acknowledgeHostedRequest, bindHostedAttemptDisposition, hostedLaneAttemptId, recordHostedAwaitAttempt,
  recordHostedRequestAdmission, recordLaneResponsePerformance } from "../../src/scripts/review-gate/lane-progress.js";
import { createPrePublicationCompositionDependencies } from "../../src/scripts/review-gate/policy/pre-publication-composition.js";
import { confirmPrivateCandidateCorrectionBasis } from "../../src/scripts/review-gate/policy/candidate-correction-proof.js";
import { composePrePublicationReviewRequest } from "../../src/scripts/review-gate/policy/pre-publication-request.js";
import { resolveReviewPolicy } from "../../src/scripts/review-gate/policy/review-policy-driver.js";
import { projectPrePublicationReview } from "../../src/scripts/review-gate/policy/pre-publication-procedure.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { approvedRecord } from "../fixtures/review-response-proof.js";
import { makeGitExec } from "../helpers/integration.js";
import { createIntegrationCheckpointDependencies } from "../../src/scripts/integration/checkpoint-composition.js";
import { handleCandidateApplicabilityResolve } from "../../src/handlers/candidate.js";
import { createTempRepoCore, removeGitBackedDirs } from "../helpers/temp-repo.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";
import { LocalPrepareCommandEnvelopeSchema } from "../../src/scripts/review-gate/core/review-local-continuations.js";
import { HostedRequestCommandResultSchema } from "../../src/scripts/review-gate/hosted/hosted-continuations.js";
import { timeLimit } from "../helpers/time-limit.js";

const roots: string[] = [];
afterEach(async () => { await removeGitBackedDirs(roots.splice(0)); });
async function candidateFix(local = false, member = false, hostedFirst = false, unchecked = false, fullFinal = false,
  sources = ["codex-pr", "coderabbit-pr", "delegated-agent"], maxPasses = 4,
  minorFix?: { verification: "focused" | "full" }) {
  const cwd = await createTempRepoCore({ prefix: "arc-pre-publication-correction-", identity: "andrew" });
  roots.push(cwd);
  const realExec = makeGitExec(cwd);
  const exec: GitExec = async (command, args, options) => {
    if (command !== "gh") return realExec(command, args, options);
    if (args[0] === "pr" && args[1] === "list") return { stdout: "[]", stderr: "" };
    throw new Error(`Unexpected host invocation: ${args.join(" ")}`);
  };
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  await git("commit", "--allow-empty", "-m", "initial");
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"),
    `branch.base: main\nreview.standard_sources: [${sources.join(", ")}]\nreview.standard_max_passes: ${maxPasses}\n`);
  await writeFile(join(cwd, "source.ts"), "export const value = 0;\n");
  await git("add", "."); await git("commit", "-m", "base");
  const base = await git("rev-parse", "HEAD");
  await git("update-ref", "refs/remotes/origin/main", base);
  const baseTree = await git("rev-parse", "HEAD^{tree}");
  await git("switch", "-c", "feat/example");
  await writeFile(join(cwd, "source.ts"), "export const value = 1;\n");
  await git("commit", "-am", "contribution");
  const collect = async (revision: string) => {
    const collected = await collectGitCandidateSubject({ cwd, name: "example", baseBranch: "main", exec, revision: await git("rev-parse", revision) });
    if (collected.status !== "collected") throw new Error(collected.detail);
    return collected.target;
  };
  const subject = await collect("HEAD");
  const candidate = { schemaVersion: 1 as const, semanticsVersion: "candidate-attestation/v1" as const,
    attestation: createCandidateAttestation({ workUnit: "example", subject: subject.subject, baseRevision: base,
      attestedBy: "andrew", attestedAt: "2026-10-18T00:00:00Z", verificationEvidenceRef: "test://verified" }),
    subject: subject.subject, transitions: [], lineageAttestations: [] };
  await mkdir(join(cwd, ".arc/active"), { recursive: true });
  await writeFile(join(cwd, ".arc/active/meta-example.md"), makeMetaFixture("example", {
    owner: "andrew", branch: "feat/example", workClass: "Light", taskList: "tasks-example.md" }));
  await writeCandidateRecord(cwd, "example", candidate, null);
  await writeSubmissionBoundary(cwd, IntegrationBoundaryLocusSchema.parse({ schemaVersion: 1,
    mode: "pre-publication-review", workUnit: "example", candidateId: candidate.attestation.candidateId,
    candidateSubjectDigest: candidate.subject.subjectDigest, locus: "candidate-review-pending",
    nextAction: { kind: "run-self-review", command: "self-review", interactionText: "Review the Candidate." },
    policy: null, reservation: null }), null);
  await git("add", "."); await git("commit", "-m", "record candidate");
  const oldSubject = await collect("HEAD");
  const publisher = new RepositoryGitCommonStatePublisher(exec, cwd);
  const repositoryId = await resolveRepositoryIdentity(publisher);
  const store = new LocalReviewOperationStateStore(publisher);
  const dispositions = new LocalApprovedDispositionRecordStore(publisher);
  const reader = createRepositoryReviewResultReader(publisher);
  const memberIdentity = { kind: "delivery-member" as const, planId: "123e4567-e89b-12d3-a456-426614174000",
    deliverableId: canonicalDigest({ member: 1 }), workUnitId: SlugSchema.parse("example") };
  const lineage = member ? memberIdentity : { kind: "candidate" as const, candidateId: candidate.attestation.candidateId };
  const provider = member ? "coderabbit-pr" as const : "codex-pr" as const;
  const ordinaryProjection = { obligation: "required" as const, reasons: (local && !fullFinal) || member ? ["routine-code"] as const : ["sensitive-change-set"] as const,
    rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest,
    retrigger: (local && !fullFinal) || member ? "incremental" as const : "full-final" as const, count: 1 as const };
  const localDependencies = createLocalPrepareDependencies({ cwd, exec });
  const { authority } = await localDependencies.resolveAuthority("independent-reviewer");
  const assurance = await localDependencies.composeAssurance(authority);
  if (assurance.status !== "resolved") throw new Error("expected work-unit assurance");
  const projection = fullFinal ? projectStandardReviewObligation(resolveReviewRouting({ schemaVersion: 1,
    changeSetState: "known", contentKind: "code-bearing", reviewRisk: "sensitive", changeDeterminacy: "ordinary",
    ownership: "self", surfaceAuthority: "ordinary", assurance: assurance.assurance, activity: assurance.activity }).decision)
    : ordinaryProjection;
  const review = async (pass: number, findings: boolean) => {
    if (local && (!hostedFirst || pass > 1)) {
      const output: string[] = []; const exitCodes: number[] = [];
      const headSha = await git("rev-parse", "HEAD");
      let coverageAdmission: LocalReviewCoverageAdmission | undefined;
      if (fullFinal && pass > 1) {
        const offered = LocalPrepareCommandEnvelopeSchema.parse(await inProcessReview.prepare(cwd, { schemaVersion: 1, evaluatorIdentity: "independent-reviewer",
          routingFacts: { contentKind: "code-bearing", reviewRisk: "sensitive", changeDeterminacy: "ordinary",
            ownership: "self", surfaceAuthority: "ordinary" } }));
        if (offered.state !== "coverage-required") throw new Error("expected local coverage choices");
        expect(offered.payload.coverageSelectionAction.interactionText).toContain("Complete passes: 1 of 4");
        expect(offered.payload.coverageSelectionAction.interactionText).toContain("Correction chain: proven");
        expect(offered.payload.coverageSelectionAction.interactionText).toContain("Change signals after fixes:");
        coverageAdmission = offered.payload.coverageSelectionAction.choices.find(choice => choice.requestedCoverage === "incremental");
        if (coverageAdmission === undefined) throw new Error("expected a proved fix-check choice");
      }
      await handleReviewLocalPrepare("-", { resolveRoot: () => cwd,
        readText: async () => JSON.stringify({ schemaVersion: 1, evaluatorIdentity: "independent-reviewer",
          routingFacts: { contentKind: "code-bearing", reviewRisk: fullFinal ? "sensitive" : "routine", changeDeterminacy: "ordinary",
            ownership: "self", surfaceAuthority: "ordinary" },
          ...(coverageAdmission !== undefined ? { coverageAdmission } : pass === 1 ? {} : { coverageAdmission: { requestedCoverage: "incremental", correctionScope: {
            schemaVersion: 1, predecessorProducerId: firstProducerId, predecessorHeadSha: firstHead,
            basisHeadSha: firstHead, headSha,
            requiredFindings: [{ producerId: firstProducerId, findingId: "finding-1", locus: "source.ts:1" }] } } }),
        }),
        prepare: input => prepareLocalReview(input, createLocalPrepareDependencies({ cwd, exec })),
        write: text => output.push(text), setExitCode: code => exitCodes.push(code) });
      expect(exitCodes, output.join("")).toEqual([]);
      const envelope = JSON.parse(output.join(""));
      expect(envelope).toMatchObject({ state: "ready" });
      const prepared = envelope.payload as PreparedLocalReview;
      await inProcessReview.attest(cwd, localReviewResult(prepared, `local-run-${pass}`, findings ? [{
        findingId: "finding-1", severity: pass === 1 && minorFix !== undefined ? "minor" : "major", locus: "source.ts:1",
        evidenceUrlOrId: "test://finding-1" }] : []));
      return reader.readResult(prepared.operationId);
    }
    const headSha = await git("rev-parse", "HEAD");
    const target = { repository: "owner/repo", pullRequest: 42, headSha };
    const reviewTarget = createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: member ? "delivery-member" : "change-set",
      repositoryId, baseRef: "main", diffBaseSha: base, diffBaseTree: baseTree, headSha,
      headTree: await git("rev-parse", "HEAD^{tree}") });
    const requirement = createReviewRequirement({ target: reviewTarget, projection,
      acceptableSources: [{ sourceKind: "hosted", qualifier: provider }], initialAdmission: "automatic" });
    if (requirement === null) throw new Error("missing requirement");
    const vehicle = member ? { ...memberIdentity, head: headSha } : undefined;
    const coverage = member && pass > 1 ? "incremental" as const : "complete" as const;
    const correctionScope = coverage === "complete" ? undefined : {
      schemaVersion: 1 as const, predecessorProducerId: firstProducerId!, predecessorHeadSha: firstHead!,
      basisHeadSha: firstHead!, headSha,
      requiredFindings: [{ producerId: firstProducerId!, findingId: "finding-1", locus: "source.ts:1" }] };
    const admission = createHostedAdmission({ schemaVersion: 1, repositoryId, lineage, logicalPass: pass,
      sourceId: provider, target, requestedCoverage: coverage, ...(vehicle === undefined ? {} : { vehicle }),
      ...(correctionScope === undefined ? {} : { correctionScope }), reviewTarget, requirement, actorIdentity: "1" });
    const handle: HostedRequestHandle = { schemaVersion: 1, provider, requestedCoverage: coverage,
      effectiveCoverage: coverage, target, admission, ...(vehicle === undefined ? {} : { vehicle }),
      artifact: { kind: "issue-comment", id: `request-${pass}`, url: `https://example.test/request-${pass}`,
        createdAt: `2026-10-18T00:0${pass}:00Z` } };
    const recorded = await recordHostedRequestAdmission(store, { repositoryId, lineage, reviewTarget, requirement,
      request: { schemaVersion: 1, target, provider, coverage, ...(vehicle === undefined ? {} : { vehicle }),
        ...(correctionScope === undefined ? {} : { correctionScope }) },
      progressVehicle: vehicle, actorIdentity: "1",
      authorizeCapacity: async () => undefined, now: handle.artifact.createdAt });
    if (recorded.state !== "admitted") throw new Error("missing admission");
    await acknowledgeHostedRequest(store, { admission: recorded.admission, handle, now: handle.artifact.createdAt });
    await recordHostedAwaitAttempt(store, { repositoryId, now: handle.artifact.createdAt,
      result: { ...(coverage === "complete" ? {} : { coverageEvidence: {
            schemaVersion: 1, kind: "provider-native-incremental", sourceId: "coderabbit-pr", requestArtifactId: handle.artifact.id,
            status: "established", baselineSha: firstHead!, headSha,
            providerGeneration: { artifactId: "summary-2", url: "https://example.test/summary-2",
              createdAt: handle.artifact.createdAt, updatedAt: handle.artifact.createdAt, actorIdentity: "136622811", appId: "347564" },
          } }), ...(findings ? { schemaVersion: 1, mode: "review-hosted-await", handle, state: "findings", nextAction: "triage",
        reviewUrl: "https://example.test/review", findings: [{ findingId: "finding-1", origin: "review-body",
          reviewId: "review-1", fingerprint: "fingerprint-1", settlement: "not-applicable",
          severity: pass === 1 && minorFix === undefined ? "major" : "minor",
          locus: "source.ts:1", url: "https://example.test/review", body: "Fix the contribution.", sourceOrdinal: 1 }] }
        : { schemaVersion: 1, mode: "review-hosted-await", handle, state: "clean", nextAction: "complete",
          reviewUrl: "https://example.test/review",  }) } });
    return reader.readResult(hostedLaneAttemptId(handle));
  };
  const first = await review(1, true);
  const firstProducerId = first.producerId;
  const firstHead = first.target.headSha;
  let record = approvedRecord(first, [{ sourceVerification: "verified",
    verifiedSeverity: minorFix === undefined ? "major" : "minor", disposition: "fix" }], minorFix?.verification);
  if (member) record = ApprovedDispositionRecordSchema.parse({ ...record,
    deliveryMember: { ...memberIdentity, head: first.target.headSha },
    approvedDispositionLineage: record.approvedDispositionLineage.map(node => ({ ...node,
      fixAuthorization: createFixAuthorization({ dispositionState: node.approvedDisposition, oldTarget: first.target }) })) });
  await dispositions.appendDispositionRecord(record);
  if (first.kind === "hosted") await bindHostedAttemptDisposition(store, { operationId: first.laneOperationId, attemptId: first.producerId,
    dispositionSetId: record.currentDispositionSetId,
    findingDispositions: [{ findingId: "finding-1", disposition: "fix", channelAction: "record-only" }],
    now: "2026-10-18T00:01:10Z" });
  await writeFile(join(cwd, "source.ts"), "export const value = 2;\n");
  await git("commit", "-am", "fix");
  const fixed = await collect("HEAD");
  if (!member) {
  const response = createCandidateReviewResponseEvidence({ candidateId: candidate.attestation.candidateId,
    oldTarget: oldSubject, newTarget: fixed, dispositionId: record.currentDispositionSetId,
    approvedBy: "andrew", appliedBy: "review-agent", applicability: minorFix?.verification ?? "focused",
    approvedVerification: minorFix?.verification ?? "focused",
    verificationEvidenceRefs: ["test://fix"], implementationChanged: true });
  await recordLaneResponsePerformance(store, { lane: "standard", repositoryId, headSha: first.target.headSha, lineage,
    attemptId: first.producerId, dispositionSetId: record.currentDispositionSetId, producedHeadSha: fixed.revision,
    candidateResponseId: response.responseId, now: "2026-10-18T00:01:20Z" });
  await writeCandidateRecord(cwd, "example", { ...candidate, transitions: [response] },
    (await readCandidateRecordVersioned(cwd, "example")).version);
  await git("add", "."); await git("commit", "-m", "record response");
  } else {
    const newTarget = createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "delivery-member",
      repositoryId, baseRef: "main", diffBaseSha: base, diffBaseTree: baseTree, headSha: fixed.revision,
      headTree: await git("rev-parse", "HEAD^{tree}") });
    record = ApprovedDispositionRecordSchema.parse({ ...record,
      approvedDispositionLineage: record.approvedDispositionLineage.map(node => ({ ...node, deliveryMemberFixResponse: {
        oldTarget: first.target, newTarget, applicability: "focused",
        fixConsumption: consumeFixAuthorization({ authorization: node.fixAuthorization!, oldTarget: first.target, newTarget,
          appliedBy: "review-agent", consumedAt: "2026-10-18T00:01:20Z", verificationRefs: ["test://fix"], priorConsumptions: [] }),
        hostedTarget: first.kind === "hosted" ? first.hostedTarget : null,
        hostedFixTarget: first.kind === "hosted" ? { ...first.hostedTarget, headSha: fixed.revision } : null,
      } })) });
    await dispositions.appendDispositionRecord(record);
    await recordLaneResponsePerformance(store, { lane: "standard", repositoryId, headSha: first.target.headSha, lineage,
      attemptId: first.producerId, dispositionSetId: record.currentDispositionSetId,
      producedHeadSha: fixed.revision, now: "2026-10-18T00:01:20Z" });
  }
  let current = unchecked ? first : await review(2, member);
  if (member && !unchecked) {
    const settlement = approvedRecord(current, [{ sourceVerification: "verified", verifiedSeverity: "minor", disposition: "defer" }]);
    await dispositions.appendDispositionRecord(settlement);
    if (current.kind !== "hosted") throw new Error("expected hosted member result");
    await bindHostedAttemptDisposition(store, { operationId: current.laneOperationId, attemptId: current.producerId,
      dispositionSetId: settlement.currentDispositionSetId,
      findingDispositions: [{ findingId: "finding-1", disposition: "defer", channelAction: "record-only" }],
      now: "2026-10-18T00:02:10Z" });
    await recordLaneResponsePerformance(store, { lane: "standard", repositoryId, headSha: current.target.headSha, lineage,
      attemptId: current.producerId, dispositionSetId: settlement.currentDispositionSetId,
      producedHeadSha: current.target.headSha, now: "2026-10-18T00:02:20Z" });
    current = await reader.readResult(current.producerId);
  }
  const remote = join(await git("rev-parse", "--git-common-dir"), "fixture-origin.git");
  await git("init", "--bare", remote);
  await git("remote", "add", "origin", "git@github.com:owner/repo.git");
  await git("config", `url.${remote}.insteadOf`, "git@github.com:owner/repo.git");
  return { cwd, exec, git, base, candidate: (await readCandidateRecordVersioned(cwd, "example")).record, predecessor: await reader.readResult(first.producerId), current,
    dependencies: createPrePublicationCompositionDependencies({ cwd, exec }) };
}

async function singletonHost(cwd: string, git: (...args: string[]) => Promise<string>) {
  const bin = join(cwd, await git("rev-parse", "--git-common-dir"), "fixture-host");
  await mkdir(bin, { recursive: true });
  const requestTime = "2026-10-18T06:00:00Z";
  const requestArtifact = { node_id: "closing-request", html_url: "https://example.test/closing-request",
    user: { id: 123 }, body: "@codex review", created_at: requestTime, updated_at: requestTime };
  const basePath = process.env.PATH ?? "";
  const shellPath = (file: string) => quoteShellArgument(file.split(sep).join("/"));
  const realGit = shellPath(resolveRealProgram("git", basePath));
  const result = shellPath(join(bin, "result.json"));
  const body = [`head=$(${realGit} rev-parse HEAD)`, `base=$(${realGit} rev-parse main)`,
    'case "$1:$2" in',
    `repo:view) printf '%s\n' '{"nameWithOwner":"owner/repo"}' ;;`,
    `api:user) printf '%s\n' '{"id":123}' ;;`,
    `pr:list) printf '[{"number":42,"url":"https://example.test/pull/42","state":"OPEN","baseRefName":"main","headRefName":"feat/example","headRefOid":"%s"}]\n' "$head" ;;`,
    `api:repos/owner/repo/pulls/42) printf '{"number":42,"state":"open","merged":false,"draft":false,"head":{"ref":"feat/example","sha":"%s","repo":{"full_name":"owner/repo"}},"base":{"ref":"main","sha":"%s","repo":{"full_name":"owner/repo"}}}\n' "$head" "$base" ;;`,
    `api:repos/owner/repo/issues/42/comments) printf '%s\n' '${JSON.stringify(requestArtifact)}' ;;`,
    `api:repos/owner/repo/issues/42/comments\\?*) if test -f ${result}; then cat ${result}; else printf '%s\n' '[[]]'; fi ;;`,
    `api:repos/owner/repo/pulls/42/reviews\\?*) printf '%s\n' '[[]]' ;;`,
    `api:graphql) printf '%s\n' '{"data":{"repository":{"pullRequest":{"reviewThreads":{"nodes":[],"pageInfo":{"hasNextPage":false,"endCursor":null}}}}}}' ;;`,
    '*) echo "unexpected host invocation: $*" >&2; exit 1 ;;', "esac", ""].join("\n");
  const PATH = await writeFakeProgram(bin, "gh", { runtime: "shell", basePath, body });
  return { bin, withHost: <T>(action: () => Promise<T>): Promise<T> => runWithPath(PATH, action) };
}

async function publishedSingletonFix(maxPasses = 4) {
  const fixture = await candidateFix(true, false, true, true, true, undefined, maxPasses);
  const { cwd, exec, git, predecessor, candidate } = fixture;
  if (candidate === null || predecessor.kind !== "hosted") throw new Error("expected hosted Candidate predecessor");
  const requirement = predecessor.requirement;
  const reservation = createStandardReviewReservation({ candidateId: candidate.attestation.candidateId,
    sourceId: "codex-pr", sources: ["codex-pr", "delegated-agent"],
    target: { kind: "pinned-head", repository: "owner/repo", headSha: await git("rev-parse", "HEAD") },
    obligation: { obligation: requirement.obligation, reasons: requirement.reasons,
      rubricVersion: requirement.rubricVersion, rubricDigest: requirement.rubricDigest,
      retrigger: requirement.retrigger, count: requirement.count } });
  const boundary = await readSubmissionBoundaryVersioned(cwd, "example");
  await writeSubmissionBoundary(cwd, projectPublicationBoundary({ workUnit: "example", branch: "feat/example",
    candidateId: candidate.attestation.candidateId, candidateSubjectDigest: candidate.subject.subjectDigest,
    reservation, changeRequest: { repository: "owner/repo", pullRequest: 42 } }, 1), boundary.version);
  await writeFile(join(cwd, ".arc/active/meta-example.md"), makeMetaFixture("example", {
    state: "Integrating", currentWorkflow: "integrate-work-unit", owner: "andrew", branch: "feat/example",
    workClass: "Light", taskList: "tasks-example.md" }));
  await git("add", "."); await git("commit", "-m", "record published boundary");
  await git("push", "origin", "main", "feat/example");
  const host = await singletonHost(cwd, git);
  const status = async (judgment?: ReviewStatusPolicyJudgment) => {
    const headSha = await git("rev-parse", "HEAD");
    const target = { repository: "owner/repo", headRef: "feat/example", headSha };
    const live = await readCandidateRecordVersioned(cwd, "example");
    if (live.record === null || live.version === null) throw new Error("expected Candidate record");
    const routedObligation = await composePublishedSingletonReview({ cwd, exec,
      statusRoute: { kind: "target", target }, settings: (await readConfigSettings(cwd)).settings,
      reservation, record: live.record, recordVersion: live.version, baseRevision: await git("rev-parse", "main"),
      workUnit: "example", target: { repository: "owner/repo", pullRequest: 42, headSha }, judgment,
      readDischarge: createHostedReservationDischargeReader({ cwd, exec, host: {
        readRequest: async (repository, binding) => ({ status: "observed", request: { binding, repository,
          headRepository: repository, headRef: "feat/example", headSha: await git("rev-parse", "HEAD"),
          baseRef: "main", state: "open", draft: false } }),
      } }) });
    return resolveReviewStatus({ target }, { observe: async () => ({ actualHeadSha: headSha,
      currentBaseOid: await git("rev-parse", "main"), baseContained: true, requiredChecks: "green", routedObligation }) });
  };
  return { ...fixture, reservation, status, ...host };
}

async function selectSingletonFreshReview(fixture: Awaited<ReturnType<typeof publishedSingletonFix>>) {
  let local = await fixture.status();
  if (local.nextAction === "resolve-review-applicability") {
    const live = await readCandidateRecordVersioned(fixture.cwd, "example");
    if (live.record === null) throw new Error("expected Candidate");
    const offer = local.selectionAction;
    if (offer.kind !== "review-applicability-selection") throw new Error("expected one source selection");
    const selection = CandidateReviewApplicabilitySelectionV1Schema.parse({ transitionKind: "review-applicability-selection",
      schemaVersion: 1, semanticsVersion: "candidate-attestation/v1", candidateId: offer.candidateId,
      selector: offer.projection.selector, projectionDigest: offer.projection.projectionDigest,
      residualDigest: offer.projection.residualDigest, selectedBy: "andrew", selectedAt: "2026-10-18T00:03:00Z",
      choice: "review-required" });
    await writeCandidateRecord(fixture.cwd, "example", { ...live.record,
      transitions: [...live.record.transitions, selection] }, live.version);
    await fixture.git("add", "."); await fixture.git("commit", "-m", "select fresh review for fixed contribution");
    await fixture.git("push", "origin", "feat/example");
    local = await fixture.status();
  }
  return local;
}

async function recordAuthorSelection(fixture: Awaited<ReturnType<typeof candidateFix>>,
  choice: "covered" | "targeted-check", value: number) {
  const { cwd, git, base } = fixture;
  await writeFile(join(cwd, "source.ts"), `export const value = ${value};\n`);
  await git("commit", "-am", "apply author check fix");
  const checkpoint = createIntegrationCheckpointDependencies(fixture);
  const decision = await checkpoint.readCandidate("example", base);
  if (decision === null || !("state" in decision) || decision.state !== "decision-required") {
    throw new Error("expected an applicability decision");
  }
  const selector = await checkpoint.composeCandidateApplicabilityResolutionSelector("example", decision);
  const resolution = await runHandlerAt(cwd, () => handleCandidateApplicabilityResolve("example", "-", undefined, {
    readText: async () => JSON.stringify({ ...selector, choice, selectedBy: "andrew",
      ...(choice === "targeted-check" ? { targetedEvidenceRef: "test://author-check" } : {}) }),
  }));
  expect(resolution.exitCode, resolution.stdout).toBe(0);
  expect(JSON.parse(resolution.stdout)).toMatchObject({ state: "resolved", nextAction: "commit-selection" });
  expect(await git("diff", "--cached", "--name-only")).toBe(resolveCandidateRecordRelativePath("example"));
  await git("commit", "-m", "record applicability selection");
}

async function recordInterveningVerification(fixture: Awaited<ReturnType<typeof candidateFix>>) {
  const { cwd, git } = fixture;
  const { record, version } = await readCandidateRecordVersioned(cwd, "example");
  const response = record?.transitions.at(-1);
  if (record === null || response?.transitionKind !== "review-response") throw new Error("expected a recorded fix");
  const verification = createCandidateVerificationResponseEvidence({
    candidateId: response.candidateId, oldTarget: response.newTarget, newTarget: response.newTarget,
    authorityRef: canonicalDigest("intervening verification"), verifiedBy: "andrew", verifiedAt: "2026-10-18T00:02:00Z",
    applicability: "focused", verificationEvidenceRefs: ["test://independent-verification"], implementationChanged: false,
  });
  await writeCandidateRecord(cwd, "example", { ...record, transitions: [...record.transitions, verification] }, version);
  await git("add", "--", resolveCandidateRecordRelativePath("example"));
  await git("commit", "-m", "record intervening verification");
}

describe("pre-publication correction confirmation", () => {
  // Each Candidate rests on a committed meta, its reviews in the repository's own operation and disposition stores.
  useInRepoStoreForEach();

  it("proves the Candidate response at its admitted diff base when the local branch lags", async () => {
    const { git, base, dependencies, predecessor, current } = await candidateFix();
    await git("branch", "-f", "main", `${base}^`);
    const selected = await dependencies.deriveImmutableTarget(current.target.headSha);
    if (selected.status !== "resolved") throw new Error(selected.reason);
    const proof = await dependencies.readCandidateCorrectionProof?.("example");
    if (proof === undefined) throw new Error("Expected Candidate correction dependencies.");
    await expect(confirmPrivateCandidateCorrectionBasis({ ...proof, predecessor, currentTarget: selected.target,
      currentLineage: current.admission.lineage,
      readResponsePerformance: dependencies.readResponsePerformance })).resolves.toBe("applicable");
  });

  it.each([
    { sequence: "covered", choices: ["covered"], incremental: true },
    { sequence: "targeted-check", choices: ["targeted-check"], incremental: true },
    { sequence: "no selection", choices: [], incremental: false },
    { sequence: "successive selections", choices: ["covered", "targeted-check"], incremental: true },
    { sequence: "an intervening verification", choices: ["covered"], incremental: false, verification: true },
  ] as const)(
    "offers correction coverage after $sequence", async ({ choices, incremental, ...setup }) => {
      const fixture = await candidateFix(true, false, false, true, true);
      const { cwd, git, base, predecessor } = fixture;
      if ("verification" in setup) await recordInterveningVerification(fixture);
      for (const [index, choice] of choices.entries()) await recordAuthorSelection(fixture, choice, index + 3);
      if (choices.length === 0) {
        await writeFile(join(cwd, "source.ts"), "export const value = 3;\n");
        await git("commit", "-am", "apply author check fix");
      }
      const headSha = await git("rev-parse", "HEAD");
      const { obligation, reasons, rubricVersion, rubricDigest, retrigger, count } = predecessor.requirement;
      const target = await deriveLocalReviewTargetFromCoordinates({ cwd, exec: fixture.exec, repositoryId: predecessor.repositoryId,
        coordinates: { kind: "change-set", baseRef: "main", diffBaseSha: base, headSha } });
      const offered = await createLocalPrepareDependencies(fixture).validatePolicyAdmission({
        repositoryId: predecessor.repositoryId, target, lineage: predecessor.admission.lineage,
        workUnitId: "example", standardReview: { obligation, reasons, rubricVersion, rubricDigest, retrigger, count },
        completePasses: 1, completedPasses: 1, attempts: [], terminalResponsePerformed: true,
        predecessorOperationId: predecessor.producerId,
      });
      expect(offered).toMatchObject({ state: "coverage-required", action: {
        choices: incremental ? [{
          requestedCoverage: "incremental", correctionScope: { predecessorProducerId: predecessor.producerId,
            predecessorHeadSha: predecessor.target.headSha, headSha,
            requiredFindings: [expect.objectContaining({ findingId: "finding-1" })] },
        }, { requestedCoverage: "complete" }] : [{ requestedCoverage: "complete" }],
      } });
    });

  it("keeps a moved delivery member at its applicability stop without a delta check", async () => {
    const fixture = await candidateFix(false, true);
    const { cwd, exec, git, current, base, candidate } = fixture;
    if (current.kind !== "hosted" || current.vehicle === undefined || candidate === null) throw new Error("expected member review");
    await writeFile(join(cwd, "source.ts"), "export const value = 3;\n");
    await git("commit", "-am", "move reviewed member");
    const headSha = await git("rev-parse", "HEAD");
    const vehicle = { ...current.vehicle, head: headSha };
    const { obligation, reasons, rubricVersion, rubricDigest, retrigger, count } = current.requirement;
    const reservation = createStandardReviewReservation({ candidateId: candidate.attestation.candidateId,
      sourceId: "coderabbit-pr", sources: ["coderabbit-pr", "delegated-agent"],
      target: { kind: "delivery", repository: "owner/repo", workUnitId: vehicle.workUnitId, planId: vehicle.planId },
      obligation: { obligation, reasons, rubricVersion, rubricDigest, retrigger, count } });
    const discharge = createHostedReservationDischargeReader({ cwd, exec,
      delivery: { resolveDischargeTargets: async () => ({ status: "resolved", targets: [{ ...vehicle,
        position: 1, memberCount: 1, chunkKey: vehicle.deliverableId, title: "Member", ref: "refs/heads/feat/example",
        providerId: "github", changeRequestId: "42", base, head: headSha }] }) },
      host: { readRequest: async (repository, binding) => ({ status: "observed", request: { binding, repository,
        headRepository: repository, headRef: "feat/example", headSha, baseRef: "main", state: "open", draft: false } }) },
    });
    const result = await discharge({ reservation, baseRevision: base, approvedHead: headSha, vehicle, candidate,
      changeRequest: { repository: "owner/repo", pullRequest: 42 } });
    expect(result).toMatchObject({ discharged: false, nextSource: null, applicability: { state: "decision-required" } });
    expect(result.correctionScope).toBeUndefined();
  });

  it.each([false, true])("keeps the published singleton's plain-commit cadence with full-final=%s", async fullFinal => {
    const fixture = await candidateFix(true, false, true, false, fullFinal);
    const { cwd, exec, git, current, base } = fixture;
    if (fixture.candidate === null) throw new Error("expected Candidate review");
    await writeFile(join(cwd, "source.ts"), "export const value = 3;\n");
    await git("commit", "-am", "plain successor after convergence");
    const checkpoint = createIntegrationCheckpointDependencies({ cwd, exec });
    const decision = await checkpoint.readCandidate("example", base);
    if (decision === null || !("state" in decision) || decision.state !== "decision-required") {
      throw new Error("expected Candidate applicability decision");
    }
    const selector = await checkpoint.composeCandidateApplicabilityResolutionSelector("example", decision);
    const selected = await runHandlerAt(cwd, () => handleCandidateApplicabilityResolve("example", "-", undefined, {
      readText: async () => JSON.stringify({ ...selector, selectedBy: "andrew", choice: "covered" }),
    }));
    expect(selected.exitCode, selected.stderr || selected.stdout).toBe(0);
    expect(JSON.parse(selected.stdout)).toMatchObject({ state: "resolved", nextAction: "commit-selection" });
    await git("commit", "-m", "record applicability selection");
    const candidate = (await readCandidateRecordVersioned(cwd, "example")).record;
    if (candidate === null) throw new Error("expected advanced Candidate");
    const { obligation, reasons, rubricVersion, rubricDigest, retrigger, count } = current.requirement;
    const reservation = createStandardReviewReservation({ candidateId: candidate.attestation.candidateId,
      sourceId: "codex-pr", sources: ["codex-pr", "delegated-agent"],
      target: { kind: "pinned-head", repository: "owner/repo", headSha: current.target.headSha },
      obligation: { obligation, reasons, rubricVersion, rubricDigest, retrigger, count } });
    const headSha = await git("rev-parse", "HEAD");
    const discharge = createHostedReservationDischargeReader({ cwd, exec, host: {
      readRequest: async (repository, binding) => ({ status: "observed", request: { binding, repository,
        headRepository: repository, headRef: "feat/example", headSha, baseRef: "main", state: "open", draft: false } }),
    } });
    const args = { reservation, baseRevision: base, approvedHead: headSha,
      changeRequest: { repository: "owner/repo", pullRequest: 42 }, candidate };
    await expect(discharge.confirmCurrentIncrementalApplicability(args, current)).resolves.toBe("range-proven");
    const required = await discharge(args);
    if (fullFinal) {
      expect(required).toMatchObject({ discharged: false, nextSource: null,
        applicability: { state: "decision-required" } });
      expect(required.correctionScope).toBeUndefined();
      return;
    }
    expect(required)
      .toMatchObject({ discharged: false, nextSource: "delegated-agent", requestCoverage: "incremental",
        correctionScope: { predecessorProducerId: current.producerId, predecessorHeadSha: current.target.headSha, headSha } });
    const output: string[] = []; const exits: number[] = [];
    await handleReviewLocalPrepare("-", { resolveRoot: () => cwd,
      readText: async () => JSON.stringify({ schemaVersion: 1, evaluatorIdentity: "independent-reviewer",
        routingFacts: { contentKind: "code-bearing", reviewRisk: "routine", changeDeterminacy: "ordinary",
          ownership: "self", surfaceAuthority: "ordinary" } }),
      prepare: input => prepareLocalReview(input, createLocalPrepareDependencies({ cwd, exec })),
      write: text => output.push(text), setExitCode: code => exits.push(code) });
    expect(exits, output.join("")).toEqual([]);
    const prepared = LocalPrepareCommandEnvelopeSchema.parse(JSON.parse(output.join("")));
    if (prepared.state !== "ready") throw new Error("expected singleton delta preparation");
    expect(prepared.payload.reviewerPayload.correctionScope?.predecessorProducerId).toBe(current.producerId);
    await inProcessReview.attest(cwd, localReviewResult(prepared.payload, "singleton-delta", []));
    await expect(discharge(args)).resolves.toMatchObject({ discharged: true, nextSource: null });
  }, timeLimit("derived98527ms"));

  it.each(["full", "focused"] as const)(
    "offers a Candidate's local fix check at the ceiling only for minor fixes approved at %s verification",
    async verification => {
      const fixture = await candidateFix(true, false, false, true, true, ["codex-pr", "delegated-agent"], 1,
        { verification });
      const routingFacts = { contentKind: "code-bearing", reviewRisk: "sensitive", changeDeterminacy: "ordinary",
        ownership: "self", surfaceAuthority: "ordinary" };
      const compose = async () => {
        const result = await composePrePublicationReviewRequest({ workUnit: "example", selfReview: "settled",
          changeSet: { changeSetState: "known", ...routingFacts }, lanes: {} },
        createPrePublicationCompositionDependencies(fixture));
        if (result.status !== "composed") throw new Error(JSON.stringify(result));
        return result.request;
      };
      if (verification === "focused") {
        expect(resolveReviewPolicy((await compose()).standard)).toMatchObject({ state: "approval-required",
          nextAction: "obtain-ceiling-override" });
        return;
      }
      expect(resolveReviewPolicy((await compose()).standard)).toMatchObject({ state: "ready", nextAction: "local-prepare",
        payload: { sourceId: "delegated-agent", ceilingOverrideApplied: false } });
      const request = { schemaVersion: 1, evaluatorIdentity: "independent-reviewer", routingFacts };
      const prepare = async (body: unknown) => {
        const output: string[] = []; const exits: number[] = [];
        await handleReviewLocalPrepare("-", { resolveRoot: () => fixture.cwd, readText: async () => JSON.stringify(body),
          prepare: input => prepareLocalReview(input, createLocalPrepareDependencies(fixture)),
          write: text => output.push(text), setExitCode: code => exits.push(code) });
        expect(exits, output.join("")).toEqual([]);
        return LocalPrepareCommandEnvelopeSchema.parse(JSON.parse(output.join("")));
      };
      const offered = await prepare(request);
      if (offered.state !== "coverage-required") throw new Error(JSON.stringify(offered));
      const { choices } = offered.payload.coverageSelectionAction;
      expect(choices).toEqual([{ requestedCoverage: "incremental", correctionScope: expect.objectContaining({
        predecessorProducerId: fixture.predecessor.producerId, headSha: await fixture.git("rev-parse", "HEAD") }) },
      { requestedCoverage: "complete" }]);
      const prepared = await prepare({ ...request, coverageAdmission: choices[0] });
      if (prepared.state !== "ready") throw new Error(JSON.stringify(prepared));
      expect(prepared.payload.reviewerPayload.correctionScope?.predecessorProducerId).toBe(fixture.predecessor.producerId);
      await inProcessReview.attest(fixture.cwd, localReviewResult(prepared.payload, "behavioral-fix-check", []));
      // The converged check leaves the lane at its ceiling decision: a complete pass by override, or the Owner's stop.
      expect(resolveReviewPolicy((await compose()).standard)).toMatchObject({ state: "approval-required",
        nextAction: "obtain-ceiling-override" });
    }, timeLimit("derived65685ms"));

  it("closes a private full-final Candidate only after its clean fix check and complete successor", async () => {
    const fixture = await candidateFix(true, false, false, false, true, ["delegated-agent"]);
    expect(fixture.current.admission.effectiveCoverage).toBe("incremental");
    const routingFacts = { contentKind: "code-bearing", reviewRisk: "sensitive", changeDeterminacy: "ordinary",
      ownership: "self", surfaceAuthority: "ordinary" };
    const compose = async () => {
      const result = await composePrePublicationReviewRequest({ workUnit: "example", selfReview: "settled",
        changeSet: { changeSetState: "known", ...routingFacts }, lanes: {} },
      createPrePublicationCompositionDependencies(fixture));
      if (result.status !== "composed") throw new Error(JSON.stringify(result));
      return result.request;
    };
    const before = await compose();
    expect(resolveReviewPolicy(before.standard)).toMatchObject({ state: "ready", nextAction: "local-prepare",
      payload: { pass: 3 } });
    const output: string[] = []; const exits: number[] = [];
    await handleReviewLocalPrepare("-", { resolveRoot: () => fixture.cwd,
      readText: async () => JSON.stringify({ schemaVersion: 1, evaluatorIdentity: "independent-reviewer", routingFacts }),
      prepare: input => prepareLocalReview(input, createLocalPrepareDependencies(fixture)),
      write: text => output.push(text), setExitCode: code => exits.push(code) });
    expect(exits, output.join("")).toEqual([]);
    const prepared = LocalPrepareCommandEnvelopeSchema.parse(JSON.parse(output.join("")));
    if (prepared.state !== "ready") throw new Error(JSON.stringify(prepared));
    expect(prepared.payload.request).toMatchObject({ logicalPass: 3 });
    expect(prepared.payload.reviewerPayload.reviewerInstructions).toContain("Previously reported and fixed");
    await inProcessReview.attest(fixture.cwd, localReviewResult(prepared.payload, "private-complete-successor", []));
    const terminal = await createRepositoryReviewResultReader(new RepositoryGitCommonStatePublisher(fixture.exec, fixture.cwd))
      .readResult(prepared.payload.operationId);
    expect(terminal.admission.effectiveCoverage).toBe("complete");
    const after = await compose();
    expect(resolveReviewPolicy(after.standard)).toMatchObject({ state: "pass-complete", nextAction: "none" });
    expect(projectPrePublicationReview(after, { reviewedHead: after.standard.target.headSha,
      nextAction: { kind: "continue-pre-publication-review", command: "arc review pre-publication example",
        interactionText: "Resume Candidate review." }, projectionDisposition: "keep-staged-until-publication" }))
      .toMatchObject({ locus: "candidate-convergence-verification-pending", policy: null, reservation: null });
  }, timeLimit("derived98527ms"));

  it("proves an open-PR Candidate fix leg without carrying the earlier review", async () => {
    const { dependencies, predecessor, current } = await candidateFix();
    const target = { repository: "owner/repo", pullRequest: 42, headSha: current.target.headSha };
    await expect(dependencies.confirmIncrementalApplicability("example", predecessor, current, target)).resolves.toBe("applicable");
    await expect(dependencies.confirmPriorProducerApplicability("example", predecessor, current.target,
      current.admission.lineage, target)).resolves.not.toBe("applicable");
  });
  it.each(["resolve", "respond"] as const)("re-binds a private Candidate's local fix at %s", async surface => {
    const fixture = await candidateFix(true);
    const { current, cwd, exec } = fixture;
    const request = { ...responsePolicyRequestFixture({ repository: `local/${current.repositoryId}`,
      pullRequest: null, headSha: current.target.headSha, sourceId: "delegated-agent",
      reviewOperationId: current.producerId, completedPasses: 2,
      standardReview: { obligation: current.requirement.obligation, reasons: current.requirement.reasons,
        rubricVersion: current.requirement.rubricVersion, rubricDigest: current.requirement.rubricDigest,
        retrigger: current.requirement.retrigger, count: current.requirement.count } }),
      attempts: [{ sourceId: "delegated-agent", outcome: "clean" as const, reviewOperationId: current.producerId }] };
    if (surface === "respond") {
      await expect(createRespondDependencies({ cwd, exec }).resolvePolicy(request, current.target))
        .resolves.toMatchObject({ state: "pass-complete", payload: { verifiedTerminalSignal: { coverageAdequate: true } } });
    } else {
      const output: string[] = []; const exitCodes: number[] = [];
      await handleReviewResolve("-", { resolveRoot: () => cwd, readText: async () => JSON.stringify(request),
        write: text => output.push(text), setExitCode: code => exitCodes.push(code) });
      expect({ exitCodes, result: JSON.parse(output.join("")) }).toMatchObject({ exitCodes: [],
        result: { state: "pass-complete", payload: { verifiedTerminalSignal: { coverageAdequate: true } } } });
    }
  });

  it.each([false, true])("breaks an unchecked fix's chain after a base merge, delivery=%s", async member => {
    const { cwd, exec, git, base, candidate, predecessor, current, dependencies } = await candidateFix(false, member);
    if (candidate === null) throw new Error("missing Candidate");
    await git("switch", "-c", "fixture-base", base);
    await writeFile(join(cwd, "base-change.ts"), "export const baseChange = true;\n");
    await git("add", "."); await git("commit", "-m", "advance base");
    const movedBase = await git("rev-parse", "HEAD");
    await git("branch", "-f", "main", movedBase);
    await git("switch", "feat/example"); await git("merge", "--no-edit", "fixture-base");
    const headSha = await git("rev-parse", "HEAD");
    const target = await deriveLocalReviewTargetFromCoordinates({ cwd, exec, repositoryId: current.repositoryId,
      coordinates: { kind: member ? "delivery-member" : "change-set", baseRef: "main", diffBaseSha: movedBase, headSha } });
    const lineage = current.admission.lineage;
    const args = { reservation: null, baseRevision: movedBase, approvedHead: headSha,
      changeRequest: { repository: "owner/repo", pullRequest: 42 }, candidate,
      ...(lineage.kind === "delivery-member" ? { vehicle: { ...lineage, head: headSha } } : {}) };
    await expect(createHostedReservationDischargeReader({ cwd, exec })
      .confirmCurrentIncrementalApplicability(args, predecessor)).resolves.not.toBe("applicable");
    await expect(dependencies.confirmIncrementalApplicability("example", predecessor, { ...current, target },
      { repository: "owner/repo", pullRequest: null, headSha })).resolves.not.toBe("applicable");
  });

  it.each([
    { sources: ["coderabbit-pr", "delegated-agent"], expectedRoute: { nextSource: "delegated-agent" } },
    { sources: ["coderabbit-pr"], expectedRoute: { nextSource: "coderabbit-pr",
      detail: "The unchecked material fix requires a complete review by hosted source `coderabbit-pr` at the current base." } },
  ])("requires complete coverage from $expectedRoute.nextSource after a base move following an unchecked material fix",
  async ({ sources, expectedRoute }) => {
    const { cwd, exec, git, base, candidate, predecessor } = await candidateFix(false, true, false, true);
    const lineage = predecessor.admission.lineage;
    if (lineage.kind !== "delivery-member" || candidate === null) throw new Error("expected delivery Candidate");
    const reservation = createStandardReviewReservation({ candidateId: candidate.attestation.candidateId,
      sourceId: "coderabbit-pr", sources,
      target: { kind: "delivery", repository: "owner/repo", planId: lineage.planId, workUnitId: lineage.workUnitId },
      obligation: { obligation: predecessor.requirement.obligation, reasons: predecessor.requirement.reasons,
        rubricVersion: predecessor.requirement.rubricVersion, rubricDigest: predecessor.requirement.rubricDigest,
        retrigger: predecessor.requirement.retrigger, count: 1 } });
    await git("switch", "-c", "fixture-base", base);
    await writeFile(join(cwd, "base-change.ts"), "export const baseChange = true;\n");
    await git("add", "."); await git("commit", "-m", "advance base");
    const movedBase = await git("rev-parse", "HEAD");
    await git("branch", "-f", "main", movedBase);
    await git("switch", "feat/example"); await git("merge", "--no-edit", "fixture-base");
    const headSha = await git("rev-parse", "HEAD");
    const result = await createHostedReservationDischargeReader({ cwd, exec })({ reservation,
      baseRevision: movedBase, approvedHead: headSha, changeRequest: { repository: "owner/repo", pullRequest: 42 },
      candidate, vehicle: { ...lineage, head: headSha } });
    expect(result).toMatchObject({ discharged: false, ...expectedRoute, requestCoverage: "complete",
      nextPassContext: { completePasses: 1, convergence: "unconverged", responseDue: false, incremental: null } });
    expect(result).not.toHaveProperty("coverageSelectionAction");
  });

  it("prepares a singleton local complete pass after a base move following an unchecked fix", async () => {
    const fixture = await publishedSingletonFix();
    const { git, cwd } = fixture;
    await git("switch", "-c", "fixture-base", fixture.base);
    await writeFile(join(cwd, "base-change.ts"), "export const baseChange = true;\n");
    await git("add", "."); await git("commit", "-m", "advance base");
    await git("branch", "-f", "main", await git("rev-parse", "HEAD"));
    await git("switch", "feat/example"); await git("merge", "--no-edit", "fixture-base");
    await git("push", "origin", "main", "feat/example");
    await fixture.withHost(async () => {
      const local = await fixture.status();
      expect(local, JSON.stringify(local)).toMatchObject({ nextAction: "review-singleton-local-prepare" });
      if (local.nextAction !== "review-singleton-local-prepare") throw new Error("expected ordinary local request");
      const request = { ...local.action.request, evaluatorIdentity: "independent-reviewer",
        routingFacts: { contentKind: "code-bearing", reviewRisk: "sensitive", changeDeterminacy: "ordinary",
          ownership: "self", surfaceAuthority: "ordinary" } };
      const offer = LocalPrepareCommandEnvelopeSchema.parse(await inProcessReview.prepare(cwd, request));
      expect(offer).toMatchObject({ state: "coverage-required", payload: {
        coverageSelectionAction: { choices: [{ requestedCoverage: "complete" }] } } });
      if (offer.state !== "coverage-required") throw new Error("expected current coverage choice");
      expect(offer.payload.coverageSelectionAction.choices).toEqual([{ requestedCoverage: "complete" }]);
      const prepared = LocalPrepareCommandEnvelopeSchema.parse(await inProcessReview.prepare(cwd,
        { ...request, coverageAdmission: offer.payload.coverageSelectionAction.choices[0] }));
      expect(prepared).toMatchObject({ state: "ready" });
      if (prepared.state !== "ready") throw new Error("expected complete local review");
      expect(prepared.payload.reviewerPayload.reviewerInstructions).toContain("Previously reported and fixed");
      expect(prepared.payload.reviewerPayload.reviewerInstructions).toContain("source.ts:1");
      expect(prepared.payload.reviewerPayload.reviewerInstructions).toContain("Search independently");
      const result = await inProcessReview.attest(cwd, localReviewResult(prepared.payload, "singleton-complete-after-base", []));
      expect(result).toMatchObject({ state: "attested-current" });
    });
  }, timeLimit("derived65685ms"));

  it("requires singleton approval for chosen complete coverage while offering the capped fix check", async () => {
    const fixture = await publishedSingletonFix(1);
    await fixture.withHost(async () => {
      await selectSingletonFreshReview(fixture);
      expect(await fixture.status({ coverage: "complete" })).toMatchObject({
        state: "approval-required", nextAction: "obtain-ceiling-override",
      });
      const local = await fixture.status();
      expect(local, JSON.stringify(local)).toMatchObject({ nextAction: "review-singleton-local-prepare" });
      if (local.nextAction !== "review-singleton-local-prepare") throw new Error("expected local singleton check");
      const request = { ...local.action.request, evaluatorIdentity: "independent-reviewer",
        routingFacts: { contentKind: "code-bearing", reviewRisk: "sensitive", changeDeterminacy: "ordinary",
          ownership: "self", surfaceAuthority: "ordinary" } };
      const offer = LocalPrepareCommandEnvelopeSchema.parse(await inProcessReview.prepare(fixture.cwd, request));
      if (offer.state !== "coverage-required") throw new Error("expected local coverage choice");
      const coverageAdmission = offer.payload.coverageSelectionAction.choices.find(choice => choice.requestedCoverage === "incremental");
      if (coverageAdmission === undefined) throw new Error("expected incremental choice");
      expect(await inProcessReview.prepare(fixture.cwd, { ...request, coverageAdmission }))
        .toMatchObject({ state: "ready", payload: { request: { logicalPass: 2 },
          reviewerPayload: { correctionScope: coverageAdmission.correctionScope } } });
    });
  }, timeLimit("derived98527ms"));

  it("closes a published singleton with a local fix check and ranked hosted complete review", async () => {
    const fixture = await publishedSingletonFix();
    await fixture.withHost(async () => {
      const local = await selectSingletonFreshReview(fixture);
      expect(local, JSON.stringify(local)).toMatchObject({ nextAction: "review-singleton-local-prepare" });
      if (local.nextAction !== "review-singleton-local-prepare") throw new Error("expected ordinary local request");
      const request = { ...local.action.request, evaluatorIdentity: "independent-reviewer",
        routingFacts: { contentKind: "code-bearing", reviewRisk: "sensitive", changeDeterminacy: "ordinary",
          ownership: "self", surfaceAuthority: "ordinary" } };
      const offer = LocalPrepareCommandEnvelopeSchema.parse(await inProcessReview.prepare(fixture.cwd, request));
      expect(offer).toMatchObject({ state: "coverage-required" });
      if (offer.state !== "coverage-required") throw new Error("expected local coverage choice");
      const coverageAdmission = offer.payload.coverageSelectionAction.choices.find(choice => choice.requestedCoverage === "incremental");
      if (coverageAdmission === undefined) throw new Error("expected local fix check");
      const prepared = LocalPrepareCommandEnvelopeSchema.parse(await inProcessReview.prepare(fixture.cwd, { ...request, coverageAdmission }));
      if (prepared.state !== "ready") throw new Error("expected prepared fix check");
      await inProcessReview.attest(fixture.cwd, localReviewResult(prepared.payload, "singleton-fix-check", []));
      const closing = await fixture.status();
      expect(closing).toMatchObject({ nextAction: "review-hosted-request", action: { provider: "codex-pr", coverage: "complete" } });
      if (closing.nextAction !== "review-hosted-request") throw new Error("expected ranked complete pass");
      const requested = await runHandlerAt(fixture.cwd, () => handleReviewHostedRequest("-", {
        readText: async () => JSON.stringify(closing.action) }));
      expect(requested.exitCode, requested.stdout + requested.stderr).toBe(0);
      const requestResult = HostedRequestCommandResultSchema.parse(JSON.parse(requested.stdout));
      expect(requestResult).toMatchObject({ state: "requested", handle: { provider: "codex-pr",
        requestedCoverage: "complete", admission: { logicalPass: 3 } } });
      if (requestResult.nextAction !== "await") throw new Error("expected hosted await action");
      await writeFile(join(fixture.bin, "result.json"), JSON.stringify([[{ node_id: "singleton-closing-clean",
        html_url: "https://example.test/closing-clean", user: { id: 199175422 }, performed_via_github_app: { id: 1144995 },
        body: `Codex Review: didn't find any major issues\nReviewed commit: ${closing.action.target.headSha}`,
        created_at: "2026-10-18T06:01:00Z", updated_at: "2026-10-18T06:01:00Z" }]]));
      const awaited = await runHandlerAt(fixture.cwd, () => handleReviewHostedAwait("-", {
        readText: async () => JSON.stringify(requestResult.action) }));
      expect(awaited.exitCode, awaited.stdout + awaited.stderr).toBe(0);
      expect(JSON.parse(awaited.stdout)).toMatchObject({ state: "clean", nextAction: "complete" });
      await expect(fixture.status()).resolves.toMatchObject({ routedObligation: { state: "settled" } });
    });
  }, timeLimit("derived147790ms"));

  it("reads a published singleton's ordinary local fix check as its latest terminal", async () => {
    const { cwd, exec, current, base, candidate } = await candidateFix(true, false, true, false, true);
    if (candidate === null || current.kind !== "attested-local") throw new Error("expected Candidate local result");
    const reservation = createStandardReviewReservation({ candidateId: candidate.attestation.candidateId,
      sourceId: "codex-pr", sources: ["codex-pr", "delegated-agent"],
      target: { kind: "pinned-head", repository: "owner/repo", headSha: current.target.headSha },
      obligation: { obligation: current.requirement.obligation, reasons: current.requirement.reasons,
        rubricVersion: current.requirement.rubricVersion, rubricDigest: current.requirement.rubricDigest,
        retrigger: current.requirement.retrigger, count: current.requirement.count } });
    const result = await createHostedReservationDischargeReader({ cwd, exec })({ reservation,
      baseRevision: base, approvedHead: current.target.headSha, changeRequest: { repository: "owner/repo", pullRequest: 42 },
      candidate });
    expect(result).toMatchObject({ discharged: false, terminalPolicyState: "coverage-required",
      completedPasses: 2, nextSource: "codex-pr", requestCoverage: "complete",
      nextPassContext: { convergence: "converged", responseDue: false } });
    const publisher = new RepositoryGitCommonStatePublisher(exec, cwd);
    const store = new LocalReviewOperationStateStore(publisher);
    const progress = await readLaneProgressOwner(store, { lane: "standard", repositoryId: current.repositoryId,
      lineage: current.admission.lineage, headSha: current.target.headSha });
    if (progress === null) throw new Error("expected Candidate lane progress");
    const args = { reservation, baseRevision: base, approvedHead: current.target.headSha,
      changeRequest: { repository: "owner/repo", pullRequest: 42 }, candidate };
    await expect(assertEvidenceBoundCandidateHostedReservationPolicyAdmission({ reservation, discharge: result,
      progress, target: { repository: "owner/repo", pullRequest: 42, headSha: current.target.headSha },
      provider: "codex-pr", coverage: "complete", maxPasses: 4, logicalPass: 3 }, {
      resultReader: createRepositoryReviewResultReader(publisher), dispositionStore: new LocalApprovedDispositionRecordStore(publisher),
      confirmTarget: async target => deriveLocalReviewTargetFromCoordinates({ cwd, exec, repositoryId: current.repositoryId,
        coordinates: { kind: target.kind, baseRef: target.baseRef, diffBaseSha: target.diffBaseSha, headSha: target.headSha } }),
      readResponsePerformance: predecessor => readLaneResponsePerformance(store, predecessor),
      confirmIncrementalApplicability: (predecessor, terminal) =>
        createHostedReservationDischargeReader({ cwd, exec }).confirmIncrementalApplicability(args, predecessor, terminal),
    })).resolves.toBeUndefined();
  }, timeLimit("derived65685ms"));

  it.each(["historical", "current"] as const)("proves the singleton's local fix leg in discharge's %s confirmation", async surface => {
    const fixture = await candidateFix(true, false, true);
    const { cwd, exec, predecessor, current, base, candidate } = fixture;
    if (candidate === null) throw new Error("missing Candidate");
    const discharge = createHostedReservationDischargeReader({ cwd, exec });
    const args = { reservation: null, baseRevision: base, approvedHead: current.target.headSha,
      changeRequest: { repository: "owner/repo", pullRequest: 42 }, candidate };
    await expect(surface === "historical"
      ? discharge.confirmIncrementalApplicability(args, predecessor, current)
      : discharge.confirmCurrentIncrementalApplicability(args, predecessor)).resolves.toBe("applicable");
  });

  it.each(["pre-publication", "respond"] as const)("re-binds a delivery member's fix check with findings at %s", async surface => {
    const { dependencies, predecessor, current, cwd, exec } = await candidateFix(false, true);
    const target = { repository: "owner/repo", pullRequest: 42, headSha: current.target.headSha };
    if (surface === "pre-publication") {
      await expect(dependencies.confirmIncrementalApplicability("example", predecessor, current, target)).resolves.toBe("applicable");
    } else {
      if (current.kind !== "hosted") throw new Error("expected hosted result");
      const request = { ...responsePolicyRequestFixture({ ...target, sourceId: current.sourceIdentity,
        reviewOperationId: current.producerId, completedPasses: 2,
        standardReview: { obligation: current.requirement.obligation, reasons: current.requirement.reasons,
          rubricVersion: current.requirement.rubricVersion, rubricDigest: current.requirement.rubricDigest,
          retrigger: current.requirement.retrigger, count: current.requirement.count } }),
        attempts: [{ sourceId: current.sourceIdentity, outcome: "findings" as const, reviewOperationId: current.producerId }] };
      await expect(createRespondDependencies({ cwd, exec }).resolvePolicy(request, current.target))
        .resolves.toMatchObject({ state: "pass-complete", payload: { verifiedTerminalSignal: { coverageAdequate: true } } });
    }
  });

});

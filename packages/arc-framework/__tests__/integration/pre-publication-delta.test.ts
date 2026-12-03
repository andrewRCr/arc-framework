/** Candidate delta reviews after an exact applicability selection advances the same root. */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { GitExec } from "../../src/lib/git/exec.js";
import { createRawGitExec } from "../../src/lib/io-context.js";
import type { CandidateManagedRecordV1 } from "../../src/lib/work-unit/candidate-attestation.js";
import { handleAttest } from "../../src/handlers/lifecycle-delivery-review.js";
import { handlePublish } from "../../src/handlers/lifecycle.js";
import { handleCandidateApplicabilityResolve } from "../../src/handlers/candidate.js";
import { handleReviewLocalPrepare, handleReviewPrePublication } from "../../src/handlers/review.js";
import { readCandidateRecordVersioned } from "../../src/lib/work-unit/candidate-record-store.js";
import { readSubmissionBoundaryVersioned, writeSubmissionBoundary } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { createRepositoryReviewResultReader } from "../../src/scripts/review-gate/hosts/local/review-result-reader-composition.js";
import { LocalApprovedDispositionRecordStore } from "../../src/scripts/review-gate/hosts/local/disposition-record-store.js";
import { createIntegrationCheckpointDependencies } from "../../src/scripts/integration/checkpoint-composition.js";
import { LocalPrepareEnvelopeSchema } from "../../src/scripts/review-gate/core/review-command-envelope.js";
import { createPrePublicationCompositionDependencies } from "../../src/scripts/review-gate/policy/pre-publication-composition.js";
import { composePrePublicationReviewRequest } from "../../src/scripts/review-gate/policy/pre-publication-request.js";
import { resolveReviewPolicy } from "../../src/scripts/review-gate/policy/review-policy-driver.js";
import { deriveReviewNextPassContext } from "../../src/scripts/review-gate/policy/review-next-pass.js";
import { projectPrePublicationReview } from "../../src/scripts/review-gate/policy/pre-publication-procedure.js";
import { prepareLocalReview } from "../../src/scripts/review-gate/runtime/local-prepare.js";
import { createLocalPrepareDependencies } from "../../src/scripts/review-gate/runtime/local-prepare-composition.js";
import { createRespondDependencies } from "../../src/scripts/review-gate/runtime/respond-composition.js";
import { readBasePosition, readRoutedObligation } from "../../src/scripts/review-gate/status-composition.js";
import { resolveReviewStatus } from "../../src/scripts/review-gate/status.js";
import { CandidateApplicabilityDecisionSelectionSchema } from "../../src/lib/work-unit/candidate-applicability-resolution.js";
import type { CandidateApplicabilityResolutionSelector } from "../../src/lib/work-unit/candidate-applicability-resolution.js";
import { createFixAuthorization } from "../../src/scripts/review-gate/core/fix-authorization.js";
import { projectPublicationBoundary } from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import type { ReviewResult } from "../../src/scripts/review-gate/core/review-result.js";
import { responsePolicyRequestFixture } from "../fixtures/review-response-policy.js";
import { approvedRecord } from "../fixtures/review-response-proof.js";
import { runHandlerAt } from "../helpers/handler.js";
import { inProcessReview, localReviewResult } from "../helpers/in-process-review.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { makeGitExec } from "../helpers/integration.js";
import { createTempRepoCore, removeGitBackedDir } from "../helpers/temp-repo.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";

const roots: string[] = [];
afterEach(async () => { await Promise.all(roots.splice(0).map(root => removeGitBackedDir(root))); });

async function seedPendingFix(
  cwd: string, publisher: RepositoryGitCommonStatePublisher, result: ReviewResult,
  candidate: CandidateManagedRecordV1, unreadable: boolean,
) {
  const { workUnit, candidateId } = candidate.attestation;
  const approval = approvedRecord(result, [{ sourceVerification: "verified", verifiedSeverity: "major", disposition: "fix" }]);
  const node = approval.approvedDispositionLineage[0];
  if (node === undefined || approval.source.kind !== "attested-local") throw new Error("expected a local approval");
  await new LocalApprovedDispositionRecordStore(publisher).appendDispositionRecord({
    ...approval, candidate: { workUnit, candidateId },
    source: unreadable ? { ...approval.source, localSourceRef: "test://missing" } : approval.source,
    approvedDispositionLineage: [{ ...node,
      fixAuthorization: createFixAuthorization({ dispositionState: node.approvedDisposition, oldTarget: result.target }),
    }],
  });
  const { version } = await readSubmissionBoundaryVersioned(cwd, workUnit);
  await writeSubmissionBoundary(cwd, projectPublicationBoundary({ workUnit, branch: "feat/example",
    candidateId, candidateSubjectDigest: candidate.subject.subjectDigest, changeRequest: null, reservation: null }, 1), version);
}

async function prepareMovedCandidate(fullFinal: boolean, publication: boolean | "approved" | "unreadable") {
  const cwd = await createTempRepoCore({ prefix: "arc-pre-publication-delta-", identity: "andrew" });
  roots.push(cwd);
  const realExec = makeGitExec(cwd);
  const exec: GitExec = (command, args, options) => command === "gh"
    ? args[0] === "pr" && args[1] === "list" ? Promise.resolve({ stdout: "[]", stderr: "" })
      : Promise.reject(new Error(`Unexpected host invocation: ${args.join(" ")}`))
    : realExec(command, args, options);
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"),
    "branch.base: main\nreview.standard_sources: [codex-pr, delegated-agent]\nreview.standard_max_passes: 4\n");
  await writeFile(join(cwd, "source.ts"), "export const value = 0;\n");
  await git("add", "."); await git("commit", "-m", "base");
  const base = await git("rev-parse", "HEAD");
  await git("switch", "-c", "feat/example");
  await mkdir(join(cwd, ".arc/active"), { recursive: true });
  await writeFile(join(cwd, ".arc/active/meta-example.md"), makeMetaFixture("example", {
    owner: "andrew", branch: "feat/example", workClass: "Light", taskList: "tasks-example.md",
    lastCompleted: "verification" }));
  await writeFile(join(cwd, ".arc/active/tasks-example.md"), "# Task List: Example\n\n- [x] Verification complete\n");
  await writeFile(join(cwd, "source.ts"), "export const value = 1;\n");
  await git("add", "."); await git("commit", "-m", "contribution");
  const attested = await runHandlerAt(cwd, () => handleAttest("example", { json: true }));
  expect(attested.exitCode, attested.stderr || attested.stdout).toBe(0);
  await git("add", "."); await git("commit", "-m", "record candidate");
  const candidate = (await readCandidateRecordVersioned(cwd, "example")).record;
  if (candidate === null) throw new Error("expected Candidate record");
  const routingFacts = { contentKind: "code-bearing", reviewRisk: fullFinal ? "sensitive" : "routine", changeDeterminacy: "ordinary",
    ownership: "self", surfaceAuthority: "ordinary" };
  const prepare = async () => {
    const output: string[] = []; const exits: number[] = [];
    await handleReviewLocalPrepare("-", { resolveRoot: () => cwd,
      readText: async () => JSON.stringify({ schemaVersion: 1, evaluatorIdentity: "independent-reviewer", routingFacts }),
      prepare: input => prepareLocalReview(input, createLocalPrepareDependencies({ cwd, exec })),
      write: text => output.push(text), setExitCode: code => exits.push(code) });
    expect(exits, output.join("")).toEqual([]);
    return LocalPrepareEnvelopeSchema.parse(JSON.parse(output.join("")));
  };
  const first = await prepare();
  if (first.state !== "ready") throw new Error("expected first complete review");
  const pending = typeof publication === "string";
  await inProcessReview.attest(cwd, localReviewResult(first.payload, "first-review", pending
    ? [{ findingId: "finding-1", severity: "major", locus: "source.ts:1", evidenceUrlOrId: "test://finding" }] : []));
  const publisher = new RepositoryGitCommonStatePublisher(exec, cwd);
  const reader = createRepositoryReviewResultReader(publisher);
  const remote = join(await git("rev-parse", "--git-common-dir"), "fixture-origin.git");
  await git("init", "--bare", remote);
  await git("remote", "add", "origin", "git@github.com:owner/repo.git");
  await git("config", `url.${remote}.insteadOf`, "git@github.com:owner/repo.git");
  const commit = async (message: string) => { await git("add", "."); await git("commit", "-m", message); };
  if (publication) {
    await git("push", "origin", "main");
  }
  if (pending) {
    await seedPendingFix(cwd, publisher, await reader.readResult(first.payload.operationId), candidate, publication === "unreadable");
    await commit("publish reviewed Candidate");
  } else if (publication) {
    const reviewed = await runHandlerAt(cwd, () => handleReviewPrePublication("example",
      { selfReview: "settled", changeSet: "-" },
      { readText: async () => JSON.stringify({ changeSetState: "known", ...routingFacts }) }));
    expect(reviewed.exitCode, reviewed.stderr || reviewed.stdout).toBe(0);
    const published = await runHandlerAt(cwd, () => handlePublish("example", {
      json: true, lastCompleted: "verification", action: "Open the pull request",
    }));
    expect(published.exitCode, published.stderr || published.stdout).toBe(0);
    await commit("publish Candidate");
  }
  await writeFile(join(cwd, "source.ts"), "export const value = 2;\n");
  await git("commit", "-am", "plain successor after convergence");
  const status = async (headSha?: string) => {
    const target = { repository: "owner/repo", headRef: "feat/example", headSha: headSha ?? await git("rev-parse", "HEAD") };
    const position = await readBasePosition({ cwd, exec, rawExec: createRawGitExec(cwd), ...target, changeRequest: 42,
      subject: { status: "resolved", workUnitId: "example", member: null } });
    return resolveReviewStatus({ target }, {
      observe: async () => ({ ...position, actualHeadSha: target.headSha, requiredChecks: "green",
        routedObligation: await readRoutedObligation(cwd, exec, target, 42, undefined, position.currentBaseOid ?? undefined) }),
    });
  };
  return { cwd, exec, git, base, prepare, routingFacts, candidate, first, reader, status, commit };
}

async function selectApplicability(cwd: string, selector: CandidateApplicabilityResolutionSelector,
  choice: "covered" | "targeted-check" | "changed") {
  const selected = await runHandlerAt(cwd, () => handleCandidateApplicabilityResolve("example", "-", undefined, {
    readText: async () => JSON.stringify({ ...selector, selectedBy: "andrew", choice,
      ...(choice === "targeted-check" ? { targetedEvidenceRef: "test://targeted-check" } : {}) }),
  }));
  expect(selected.exitCode, selected.stderr || selected.stdout).toBe(0);
  expect(JSON.parse(selected.stdout)).toMatchObject({ state: "resolved",
    nextAction: choice === "changed" ? "establish-new-root" : "commit-selection" });
}

async function candidateDelta(fullFinal = false, choice: "covered" | "targeted-check" | "changed" = "covered",
  carrySelector?: (status: Awaited<ReturnType<typeof resolveReviewStatus>>) => unknown) {
  const fixture = await prepareMovedCandidate(fullFinal, carrySelector !== undefined);
  const { cwd, exec, base, candidate, status, commit } = fixture;
  const checkpoint = createIntegrationCheckpointDependencies({ cwd, exec });
  const decision = await checkpoint.readCandidate("example", base);
  if (decision === null || !("state" in decision) || decision.state !== "decision-required") {
    throw new Error(`expected Candidate applicability decision: ${JSON.stringify(decision)}`);
  }
  const selector = carrySelector === undefined
    ? await checkpoint.composeCandidateApplicabilityResolutionSelector("example", decision)
    : CandidateApplicabilityDecisionSelectionSchema.parse(carrySelector(await status())).resolutionSelector;
  await selectApplicability(cwd, selector, choice);
  await commit("record applicability selection");
  if (choice === "changed") {
    const rerooted = await runHandlerAt(cwd, () => handleAttest("example", { json: true, newRoot: true,
      expectedCandidate: candidate.attestation.candidateId, expectedSubject: selector.currentTarget.subject.subjectDigest }));
    expect(rerooted.exitCode, rerooted.stderr || rerooted.stdout).toBe(0);
    expect(JSON.parse(rerooted.stdout)).toMatchObject({ status: "attested" });
    await commit("record new Candidate root");
  }
  const current = (await readCandidateRecordVersioned(cwd, "example")).record;
  if (choice === "changed") expect(current?.attestation.candidateId).not.toBe(candidate.attestation.candidateId);
  else expect(current?.attestation.candidateId).toBe(candidate.attestation.candidateId);
  return { ...fixture, current };
}

async function compose(fixture: Awaited<ReturnType<typeof candidateDelta>>, lanes?: unknown) {
  const composed = await composePrePublicationReviewRequest({ workUnit: "example",
    changeSet: { changeSetState: "known", ...fixture.routingFacts }, lanes }, createPrePublicationCompositionDependencies(fixture));
  if (composed.status !== "composed") throw new Error(composed.reason);
  return composed.request;
}

describe("pre-publication delta coverage", () => {
  // Each case's Candidate rests on a committed meta and task list, which only the in-repo implementation reads.
  useInRepoStoreForEach();

  it.each(["covered", "changed"] as const)("resolves status's %s applicability selection after an unrelated base advance", async choice => {
    const fixture = await prepareMovedCandidate(false, true);
    await fixture.git("switch", "main");
    await writeFile(join(fixture.cwd, "unrelated.txt"), "base advance\n");
    await fixture.commit("advance the base on an unrelated path");
    await fixture.git("push", "origin", "main");
    const baseTip = await fixture.git("rev-parse", "HEAD");
    await fixture.git("switch", "feat/example");
    expect(await fixture.git("merge-base", "HEAD", baseTip)).toBe(fixture.base);
    const status = await fixture.status();
    expect(status).toMatchObject({ state: "blocked", reason: "candidate-applicability-required", currentBaseOid: baseTip });
    if (status.state !== "blocked" || !("applicability" in status)) throw new Error("expected an applicability offer");
    const { resolutionSelector } = CandidateApplicabilityDecisionSelectionSchema.parse(status.applicability);
    expect(resolutionSelector.currentBase).toBe(baseTip);
    await selectApplicability(fixture.cwd, resolutionSelector, choice);
    if (choice === "changed") {
      const { candidateId } = fixture.candidate.attestation;
      const { subjectDigest } = resolutionSelector.currentTarget.subject;
      expect(await fixture.status()).toMatchObject({ state: "blocked", reason: "candidate-new-root-required", currentBaseOid: baseTip,
        remedy: { argv: ["arc", "attest", "example", "--new-root", "--expected-candidate", candidateId,
          "--expected-subject", subjectDigest, "--json"] } });
    }
  });

  it("withholds an applicability selection while the checkout is ahead of the reviewed head", async () => {
    const fixture = await prepareMovedCandidate(false, true);
    await fixture.git("push", "origin", "feat/example");
    const reviewedHead = await fixture.git("rev-parse", "origin/feat/example");
    await fixture.git("commit", "--allow-empty", "-m", "unpushed commit");
    const checkoutHead = await fixture.git("rev-parse", "HEAD");

    const blocked = await fixture.status(reviewedHead);
    expect(blocked).toMatchObject({ state: "blocked", nextAction: "stop", reason: "status-unavailable",
      detail: expect.stringMatching(/push.*re-run.*status.*new exact target.*work unit.s checkout.*reviewed head/iu) });
    if (blocked.state !== "blocked") throw new Error("expected blocked review status");
    expect(blocked.detail).toContain(checkoutHead);
    expect(blocked.detail).toContain(reviewedHead);
    expect(blocked).not.toHaveProperty("applicability");
    expect(blocked.routedObligation).not.toHaveProperty("applicability");

    await fixture.git("reset", "--keep", reviewedHead);
    const status = await fixture.status(reviewedHead);
    expect(status).toMatchObject({ state: "blocked", reason: "candidate-applicability-required" });
    if (status.state !== "blocked" || !("applicability" in status)) throw new Error("expected an applicability offer");
    const { resolutionSelector } = CandidateApplicabilityDecisionSelectionSchema.parse(status.applicability);
    expect(resolutionSelector.currentTarget.revision).toBe(reviewedHead);
    await selectApplicability(fixture.cwd, resolutionSelector, "covered");
  });

  it("resolves status's committed applicability selection with a staged revert", async () => {
    const fixture = await prepareMovedCandidate(false, true);
    const head = await fixture.git("rev-parse", "HEAD");
    const initial = await fixture.status();
    expect(initial).toMatchObject({ state: "blocked", reason: "candidate-applicability-required", currentBaseOid: fixture.base });
    await writeFile(join(fixture.cwd, "source.ts"), "export const value = 1;\n");
    await fixture.git("add", "source.ts");
    expect(await fixture.git("diff", "--cached", "--name-only")).toBe("source.ts");
    expect(await fixture.git("rev-parse", "HEAD", "origin/main")).toBe(`${head}\n${fixture.base}`);

    const status = await fixture.status();
    expect(status).toMatchObject({ state: "blocked", reason: "candidate-applicability-required", currentBaseOid: fixture.base });
    if (status.state !== "blocked" || !("applicability" in status)) throw new Error("expected an applicability offer");
    const { resolutionSelector } = CandidateApplicabilityDecisionSelectionSchema.parse(status.applicability);
    expect(resolutionSelector.currentTarget.revision).toBe(head);
    await selectApplicability(fixture.cwd, resolutionSelector, "covered");
  });

  it.each([
    ["approved", /pending approved.*respond-verified-fix/u],
    ["unreadable", /candidate-review-fix-response-invalid/u],
  ] as const)("keeps the moved Candidate blocked with an %s fix authority", async (authority, detail) => {
    const fixture = await prepareMovedCandidate(false, authority);
    const status = await fixture.status();
    expect(status).toMatchObject({ state: "blocked", nextAction: "stop", reason: "status-unavailable",
      detail: expect.stringMatching(detail), remedy: { argv: ["arc", "review", "status", "--target", expect.any(String)] } });
    expect(status).not.toHaveProperty("applicability");
    expect(status.routedObligation).not.toHaveProperty("remedy");
  });

  it("carries applicability and publication refresh steps before resuming review", async () => {
    const fixture = await candidateDelta(false, "covered", status => {
      expect(status).toMatchObject({ state: "blocked", nextAction: "stop", reason: "candidate-applicability-required",
        detail: expect.stringContaining("Select one explicit authority outcome"),
        applicability: { state: "decision-required", resolutionSelector: expect.any(Object) },
        remedy: { argv: ["arc", "candidate", "applicability", "resolve", "example", "-"],
          text: expect.stringMatching(/selectedBy.*choice.*targetedEvidenceRef.*resolutionSelector.*work unit's own checkout/u) } });
      expect(status).not.toHaveProperty("remedy.stdin");
      return status.state === "blocked" && "applicability" in status ? status.applicability : undefined;
    });
    const stale = await fixture.status();
    expect(stale).toMatchObject({
      state: "blocked", nextAction: "stop", reason: "candidate-publication-refresh-required",
      remedy: { argv: ["arc", "attest", "example", "--json"],
        text: expect.stringMatching(/commit.*re-run.*status/iu) },
    });
    if (stale.state !== "blocked" || !("remedy" in stale)) throw new Error("expected publication refresh");
    const attested = await runHandlerAt(fixture.cwd,
      () => handleAttest(stale.remedy.argv[2], { json: stale.remedy.argv.includes("--json") }));
    expect(attested.exitCode, attested.stderr || attested.stdout).toBe(0);
    expect(JSON.parse(attested.stdout)).toMatchObject({ locus: { locus: "publication-pending" } });
    await fixture.commit("refresh published Candidate");
    expect(await fixture.status()).toMatchObject({ state: "settled", nextAction: "continue-reconcile" });
  });

  it("prepares the same Candidate's full-final delta without a coverage choice", async () => {
    const fixture = await candidateDelta(true);
    const prepared = await fixture.prepare();
    expect(prepared).toMatchObject({ state: "ready", payload: { reviewerPayload: { correctionScope: {
      predecessorProducerId: fixture.first.payload.operationId,
      predecessorHeadSha: fixture.first.payload.target.headSha,
    } } } });
    if (prepared.state !== "ready") throw new Error("expected delta preparation");
    await inProcessReview.attest(fixture.cwd, localReviewResult(prepared.payload, "full-final-delta", []));
    expect(resolveReviewPolicy((await compose(fixture)).standard)).toMatchObject({
      state: "awaiting-change-request", payload: { waitingSources: ["codex-pr"] },
    });
  });

  it.each(["covered", "targeted-check"] as const)("selects a local delta after %s advances the same Candidate despite hosted rank", async choice => {
    const fixture = await candidateDelta(false, choice);
    const composed = await composePrePublicationReviewRequest({ workUnit: "example",
      changeSet: { changeSetState: "known", ...fixture.routingFacts } },
      createPrePublicationCompositionDependencies(fixture));
    expect(composed.status).toBe("composed");
    if (composed.status !== "composed") throw new Error(composed.reason);
    expect(composed.request.routingFacts.changeSetState).toBe("known");
    expect(resolveReviewPolicy(composed.request.standard)).toMatchObject({ state: "ready", nextAction: "local-prepare",
      payload: { sourceId: "delegated-agent" } });
    expect(projectPrePublicationReview(composed.request, { reviewedHead: composed.request.standard.target.headSha,
      nextAction: { kind: "continue-pre-publication-review", command: "arc review pre-publication example",
        interactionText: "Resume Candidate review." }, projectionDisposition: "keep-staged-until-publication" }).reservation)
      .toBeNull();
  });

  it("re-confirms a converged Candidate delta in pre-publication and respond", async () => {
    const fixture = await candidateDelta();
    const prepared = await fixture.prepare();
    if (prepared.state !== "ready") throw new Error("expected delta preparation");
    await inProcessReview.attest(fixture.cwd, localReviewResult(prepared.payload, "delta-review", []));
    const delta = await fixture.reader.readResult(prepared.payload.operationId);
    expect(delta.admission.effectiveCoverage).toBe("incremental");
    const request = await compose(fixture);
    expect(resolveReviewPolicy(request.standard)).toMatchObject({ state: "pass-complete", nextAction: "none" });
    const policyRequest = responsePolicyRequestFixture({ repository: `local/${delta.repositoryId}`,
      headSha: delta.target.headSha, sourceId: "delegated-agent", reviewOperationId: delta.producerId,
      completedPasses: 2, standardReview: request.standard.standardReview });
    await expect(createRespondDependencies(fixture).resolvePolicy({ ...policyRequest,
      attempts: [{ sourceId: "delegated-agent", outcome: "clean", reviewOperationId: delta.producerId }] }, delta.target))
      .resolves.toMatchObject({ state: "pass-complete", payload: { verifiedTerminalSignal: { coverageAdequate: true } } });
  });

  it("runs complete coverage after changed roots a new Candidate and rejects the old delta basis", async () => {
    const fixture = await candidateDelta(false, "changed");
    const request = await compose(fixture);
    expect(resolveReviewPolicy(request.standard)).toMatchObject({ state: "awaiting-change-request",
      payload: { waitingSources: ["codex-pr"] } });
    const prepared = await fixture.prepare();
    if (prepared.state !== "ready") throw new Error("expected complete preparation");
    expect(prepared.payload.reviewerPayload.correctionScope).toBeUndefined();
    await inProcessReview.attest(fixture.cwd, localReviewResult(prepared.payload, "new-root-review", []));
    expect((await fixture.reader.readResult(prepared.payload.operationId)).admission.effectiveCoverage).toBe("complete");
    const dependencies = createPrePublicationCompositionDependencies(fixture);
    if (fixture.current === null) throw new Error("expected new Candidate root");
    await expect(deriveReviewNextPassContext({ completePasses: 2, completedPasses: 2,
      predecessor: await fixture.reader.readResult(fixture.first.payload.operationId), currentTarget: request.target,
      currentLineage: { kind: "candidate", candidateId: fixture.current.attestation.candidateId },
      standardReview: request.standard.standardReview, resultReader: dependencies.resultReader,
      dispositionStore: dependencies.dispositionStore, readResponsePerformance: dependencies.readResponsePerformance,
      rangeProof: fixture, deltaAdmission: { sources: ["codex-pr", "delegated-agent"], surface: "pre-publication" },
    })).resolves.toMatchObject({ incremental: null });
  });

  it("carries authorization for an additional complete pass after the Candidate delta closes", async () => {
    const fixture = await candidateDelta();
    const prepared = await fixture.prepare();
    if (prepared.state !== "ready") throw new Error("expected delta preparation");
    await inProcessReview.attest(fixture.cwd, localReviewResult(prepared.payload, "delta-review", []));
    const delta = await fixture.reader.readResult(prepared.payload.operationId);
    const authorization = { headSha: delta.target.headSha, precedingProducerId: delta.producerId,
      completedPasses: 2, nextPass: 3 };
    const request = await compose(fixture, { standard: { additionalPassAuthorization: authorization } });
    expect(resolveReviewPolicy(request.standard)).toMatchObject({ state: "awaiting-change-request",
      payload: { waitingSources: ["codex-pr"] } });
    expect(request.standard.additionalPassAuthorization).toMatchObject({ precedingProducerId: delta.producerId,
      completedPasses: 2, nextPass: 3,
      target: { headSha: delta.target.headSha, pullRequest: null }, lane: "standard" });
  });
});

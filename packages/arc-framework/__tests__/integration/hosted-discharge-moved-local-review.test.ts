/** a hosted-first plan stays discharged by its latest local review when the head moves past the spec's review copy */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { storedLocalProducer } from "../fixtures/stored-local-producer.js";
import { bindNativeReviewPorts } from "../helpers/store/native-review-ports.js";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { createRawGitExec } from "../../src/lib/io-context.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { resolveWorkUnitSpecExportPath } from "../../src/lib/layout/index.js";
import { createCandidateAttestation, type CandidateManagedRecordV1 } from "../../src/lib/work-unit/candidate-attestation.js";
import { collectGitCandidateSubject } from "../../src/lib/work-unit/git-candidate-subject.js";
import { createReviewRequirement, createReviewTarget } from "../../src/scripts/review-gate/core/gate-contract-v2.js";
import type { LocalReviewCoverageAdmission } from "../../src/scripts/review-gate/core/local-review-coverage.js";
import { acknowledgeHostedRequest, recordHostedAwaitAttempt, recordHostedRequestAdmission }
  from "../../src/scripts/review-gate/lane-progress.js";
import { createHostedReservationDischargeReader } from "../../src/scripts/review-gate/policy/hosted-reservation-discharge.js";
import { createStandardReviewReservation } from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { timeLimit } from "../helpers/time-limit.js";

const name = "example";
const reviewCopy = resolveWorkUnitSpecExportPath(name);
const pull = { repository: "owner/repository", pullRequest: 42 };

// a published design unit under a saved plan that names a hosted source ahead of the local one
async function hostedFirstUnit(reviewRisk: "routine" | "sensitive") {
  const h = await createReviewRepositoryHarness();
  onTestFinished(h.cleanup);
  const { cwd, exec } = h.native, store = h.reference.store;
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  const commit = async (path: string, content: string) => {
    await mkdir(dirname(join(cwd, path)), { recursive: true });
    await writeFile(join(cwd, path), content);
    await git("add", path); await git("commit", "-m", `Write ${path}`);
    return git("rev-parse", "HEAD");
  };
  const projectId = "123e4567-e89b-42d3-a456-426614174099", branch = "feat/example";
  await h.reference.seedProject(projectId);
  await commit(".gitignore", ".arc/system/.internal/\n.arc/user/\n");
  await commit(".arc/system/arc-config.yml",
    "branch.base: main\nreview.standard_sources: [codex-pr, delegated-agent]\nreview.standard_max_passes: 2\n");
  const base = await commit("example.ts", "export const value = 0;\n");
  await git("update-ref", "refs/remotes/origin/main", base);
  await git("switch", "-c", branch);
  await commit("example.ts", "export const value = 1;\n");
  const headSha = await commit(reviewCopy, "# Spec: Example\n");
  const collected = await collectGitCandidateSubject({ cwd, name, baseBranch: "main", exec });
  if (collected.status !== "collected") throw new Error(collected.detail);
  const candidate: CandidateManagedRecordV1 = { schemaVersion: 1, semanticsVersion: "candidate-attestation/v1",
    subject: collected.target.subject, attestation: createCandidateAttestation({ workUnit: name,
      subject: collected.target.subject, baseRevision: collected.target.revision, attestedBy: "andrew",
      attestedAt: "2026-10-30T15:00:00Z", verificationEvidenceRef: "test://verified" }), transitions: [], lineageAttestations: [] };
  const primary = await h.reference.seedMeta(name, { owner: "andrew", branch: null }, { kind: "active" }, {
    branches: [{ repository: projectId, ref: branch, linkedAs: "adopted", excluded: [] }],
  });
  const owner = primary.reference.owner;
  await h.reference.seedCandidate(owner, candidate);
  const publisher = new RepositoryGitCommonStatePublisher(exec, cwd);
  const ports = bindNativeReviewPorts({ store, owner, publisher, projectId: h.reference.projectId });
  const lineage = { kind: "candidate" as const, candidateId: candidate.attestation.candidateId };
  const obligation = { obligation: "required" as const, rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version,
    rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest, count: 1 as const,
    ...(reviewRisk === "sensitive" ? { reasons: ["sensitive-change-set" as const], retrigger: "full-final" as const }
      : { reasons: ["routine-code" as const], retrigger: "incremental" as const }) };
  const targetAtHead = async () => {
    const head = await git("rev-parse", "HEAD");
    return createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "change-set",
      repositoryId: projectId, baseRef: "main", diffBaseSha: base, diffBaseTree: await git("rev-parse", `${base}^{tree}`),
      headSha: head, headTree: await git("rev-parse", `${head}^{tree}`) });
  };
  const cleanLocalPass = async (pass = 1,
    coverageAdmission: LocalReviewCoverageAdmission = { requestedCoverage: "complete" }) => {
    const local = storedLocalProducer({ repositoryId: projectId, vehicle: { kind: "work-unit", identity: name }, lineage,
      operations: ports.inFlight, publisher, reviewRisk });
    const target = await targetAtHead();
    local.deriveTarget.mockImplementation(async () => target);
    local.dependencies.readCurrentHeadSha = async () => target.headSha;
    local.validatePolicyAdmission.mockImplementation(async () => ({ state: "ready", pass, coverageAdmission }));
    await local.conclude(await local.prepare(), "clean");
  };
  const requestHostedPass = async () => {
    const reviewTarget = await targetAtHead(), target = { ...pull, headSha: reviewTarget.headSha };
    const requirement = createReviewRequirement({ target: reviewTarget, projection: obligation,
      acceptableSources: [{ sourceKind: "hosted", qualifier: "codex-pr" }], initialAdmission: "automatic" });
    if (requirement === null) throw new Error("Expected a review requirement");
    const admitted = await recordHostedRequestAdmission(ports.inFlight, { repositoryId: projectId, lineage,
      request: { schemaVersion: 1, target, provider: "codex-pr", coverage: "complete" }, reviewTarget, requirement,
      actorIdentity: "test-reviewer", authorizeCapacity: async () => undefined, now: "2026-10-30T15:01:00.000Z" });
    if (admitted.state !== "admitted") throw new Error(JSON.stringify(admitted));
    const handle = { schemaVersion: 1 as const, provider: "codex-pr" as const, requestedCoverage: "complete" as const,
      effectiveCoverage: "complete" as const, target, admission: admitted.admission,
      artifact: { kind: "issue-comment" as const, id: "request-1", url: "https://example.test/request-1",
        createdAt: "2026-10-30T15:01:00.000Z" } };
    await acknowledgeHostedRequest(ports.inFlight, { admission: admitted.admission, handle, now: handle.artifact.createdAt });
    return handle;
  };
  const cleanHostedPass = async () => {
    const handle = await requestHostedPass();
    await recordHostedAwaitAttempt(ports.inFlight, { repositoryId: projectId, now: "2026-10-30T15:02:00.000Z",
      result: { schemaVersion: 1, mode: "review-hosted-await", handle, state: "clean", nextAction: "complete",
        reviewUrl: "https://example.test/clean-1" } });
  };
  const reservation = createStandardReviewReservation({ candidateId: lineage.candidateId, sourceId: "codex-pr",
    sources: ["codex-pr", "delegated-agent"], repository: pull.repository, headSha, obligation });
  const unreadable = new Set<string>(), rawExec = createRawGitExec(cwd);
  const reader = createHostedReservationDischargeReader({ ...h.native, workItem: owner,
    rawExec: async (args, options) => {
      if (args.some((arg) => [...unreadable].some((revision) => arg.includes(revision)))) throw new Error("unreadable object");
      return rawExec(args, options);
    },
    host: { readRequest: async (repository, binding) => ({ status: "observed", request: { repository, binding,
      headRepository: repository, headRef: branch, headSha: await git("rev-parse", "HEAD"), baseRef: "main",
      state: "open", draft: false } }) } });
  const discharge = async (record = candidate, chosen?: "delegated-agent") => reader({ reservation,
    ...(chosen === undefined ? {} : { invocation: { mode: "force" as const, sourceId: chosen } }), approvedHead: await git("rev-parse", "HEAD"),
    baseRevision: await git("merge-base", "HEAD", "main"), changeRequest: pull, candidate: record });
  const removeReviewCopy = async () => { await git("rm", "-q", reviewCopy); await git("commit", "-m", "Remove the review copy"); };
  return { branch, candidate, cleanHostedPass, cleanLocalPass, commit, discharge, git, removeReviewCopy, requestHostedPass,
    unreadable };
}

it.each(["sensitive", "routine"] as const)(
  "keeps a %s change's plan discharged after the review copy is removed and base moves, until reviewed content changes",
  async reviewRisk => {
    const { branch, cleanLocalPass, commit, discharge, git, removeReviewCopy } = await hostedFirstUnit(reviewRisk);
    await cleanLocalPass();
    expect(await discharge()).toMatchObject({ discharged: true, nextSource: null });

    await removeReviewCopy();
    expect(await discharge()).toMatchObject({ discharged: true, nextSource: null,
      detail: "Standard source `delegated-agent` through contribution applicability." });

    await git("switch", "main");
    await git("update-ref", "refs/remotes/origin/main", await commit("base.ts", "export const base = 1;\n"));
    await git("switch", branch);
    await git("merge", "--no-ff", "--no-edit", "main");
    expect(await discharge()).toMatchObject({ discharged: true, nextSource: null });

    await commit("example.ts", "export const value = 2;\n");
    expect(await discharge()).toMatchObject({ discharged: false, nextSource: null,
      applicabilityAuthority: "decision-required",
      applicability: { state: "decision-required", paths: [reviewCopy, "example.ts"] } });
  }, timeLimit("derived43790ms"));

const accepting = (candidate: CandidateManagedRecordV1,
  applicability: Awaited<ReturnType<Awaited<ReturnType<typeof hostedFirstUnit>>["discharge"]>>["applicability"]): CandidateManagedRecordV1 => {
  if (applicability?.state !== "decision-required") throw new Error("Expected a change that needs a decision");
  return { ...candidate, transitions: [{
    transitionKind: "review-applicability-selection", schemaVersion: 1, semanticsVersion: "candidate-attestation/v1",
    candidateId: candidate.attestation.candidateId, selector: applicability.selector,
    projectionDigest: applicability.projectionDigest, residualDigest: applicability.residualDigest,
    selectedBy: "andrew", selectedAt: "2026-10-30T15:05:00Z", choice: "covered" }] };
};

it("keeps a change already accepted as covered accepted after the review copy is removed", async () => {
  const { candidate, cleanLocalPass, commit, discharge, removeReviewCopy } = await hostedFirstUnit("sensitive");
  await cleanLocalPass();
  await commit("example.ts", "export const value = 2;\n");
  const { applicability } = await discharge();
  expect(applicability).toMatchObject({ paths: ["example.ts"] });
  const accepted = accepting(candidate, applicability);
  expect(await discharge(accepted)).toMatchObject({ discharged: true, nextSource: null });

  await removeReviewCopy();
  expect(await discharge(accepted)).toMatchObject({ discharged: true, nextSource: null });
  await commit("other.ts", "export const other = 1;\n");
  expect(await discharge(accepted)).toMatchObject({ discharged: false, applicabilityAuthority: "decision-required" });
}, timeLimit("derived43790ms"));

it("asks again when base changes a review copy that still exists under an accepted conflict", async () => {
  const { branch, candidate, cleanLocalPass, commit, discharge, git, removeReviewCopy } = await hostedFirstUnit("sensitive");
  await cleanLocalPass();
  const commitOnBase = async (path: string, content: string) => {
    await git("switch", "main");
    await git("update-ref", "refs/remotes/origin/main", await commit(path, content));
    await git("switch", branch);
  };
  await commitOnBase(reviewCopy, "# Spec: Example\n");
  await commitOnBase("example.ts", "export const value = 5;\n");
  await git("merge", "--no-ff", "--no-edit", "-X", "ours", "main");
  const { applicability } = await discharge();
  expect(applicability).toMatchObject({ verdict: "interaction", paths: ["example.ts"] });
  const accepted = accepting(candidate, applicability);
  expect(await discharge(accepted)).toMatchObject({ discharged: true, nextSource: null });

  await commitOnBase(reviewCopy, "# Spec: Example\n\nChanged on base.\n");
  await git("merge", "--no-ff", "--no-edit", "main");
  expect(await discharge(accepted)).toMatchObject({ discharged: false, applicabilityAuthority: "decision-required",
    applicability: { paths: [reviewCopy, "example.ts"] } });

  await removeReviewCopy();
  expect(await discharge(accepted)).toMatchObject({ discharged: true, nextSource: null });
}, timeLimit("derived43790ms"));

it("keeps the plan discharged by a local review that followed a hosted one after the review copy is removed", async () => {
  const { cleanHostedPass, cleanLocalPass, commit, discharge, removeReviewCopy } = await hostedFirstUnit("sensitive");
  await cleanHostedPass();
  await cleanLocalPass(2);
  expect(await discharge()).toMatchObject({ discharged: true, nextSource: null });

  await removeReviewCopy();
  expect(await discharge()).toMatchObject({ discharged: true, nextSource: null });
  await commit("example.ts", "export const value = 2;\n");
  expect(await discharge()).toMatchObject({ discharged: false, applicabilityAuthority: "decision-required",
    applicability: { selector: { sourceId: "delegated-agent" } } });
}, timeLimit("derived43790ms"));

it("keeps the plan discharged by a checked follow-up commit after the review copy is removed", async () => {
  const { candidate, cleanLocalPass, commit, discharge, removeReviewCopy } = await hostedFirstUnit("routine");
  await cleanLocalPass();
  await commit("example.ts", "export const value = 2;\n");
  const { correctionScope, ...offered } = await discharge();
  expect(offered).toMatchObject({ discharged: false, nextSource: "delegated-agent", requestCoverage: "incremental" });
  if (correctionScope === undefined) throw new Error("Expected the follow-up commit's check to be scoped");
  await cleanLocalPass(2, { requestedCoverage: "incremental", correctionScope });
  expect(await discharge()).toMatchObject({ discharged: true, nextSource: null });

  await removeReviewCopy();
  expect(await discharge()).toMatchObject({ discharged: true, nextSource: null });
  expect(await discharge(candidate, "delegated-agent")).toMatchObject({ discharged: true, nextSource: null });
  await commit("example.ts", "export const value = 3;\n");
  expect(await discharge()).toMatchObject({ discharged: false, nextSource: "delegated-agent",
    requestCoverage: "incremental" });
}, timeLimit("derived43790ms"));

it("keeps following a hosted request in flight after the review copy is removed", async () => {
  const { candidate, cleanLocalPass, commit, discharge, removeReviewCopy, requestHostedPass } = await hostedFirstUnit("sensitive");
  await cleanLocalPass();
  await commit("example.ts", "export const value = 2;\n");
  await requestHostedPass();
  const pending = { discharged: false, nextSource: null, awaitAction: { operationRef: expect.any(String) } };
  expect(await discharge()).toMatchObject(pending);

  await removeReviewCopy();
  expect(await discharge()).toMatchObject(pending);
  expect(await discharge(candidate, "delegated-agent")).toMatchObject(pending);
}, timeLimit("derived43790ms"));

it("keeps the plan discharged past an earlier review whose commit can't be read, as at the local review's own head", async () => {
  const { cleanHostedPass, cleanLocalPass, commit, discharge, git, removeReviewCopy, unreadable }
    = await hostedFirstUnit("sensitive");
  await cleanHostedPass();
  const hostedHead = await git("rev-parse", "HEAD");
  await commit("example.ts", "export const value = 2;\n");
  await cleanLocalPass(2);
  unreadable.add(hostedHead);
  expect(await discharge()).toMatchObject({ discharged: true, nextSource: null });

  await removeReviewCopy();
  expect(await discharge()).toMatchObject({ discharged: true, nextSource: null });
}, timeLimit("derived43790ms"));

/** a hosted-first plan stays discharged by its settled local review when the head moves past the spec's review copy */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { storedLocalProducer } from "../fixtures/stored-local-producer.js";
import { bindNativeReviewPorts } from "../helpers/store/native-review-ports.js";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { resolveWorkUnitSpecExportPath } from "../../src/lib/layout/index.js";
import { createCandidateAttestation, type CandidateManagedRecordV1 } from "../../src/lib/work-unit/candidate-attestation.js";
import { collectGitCandidateSubject } from "../../src/lib/work-unit/git-candidate-subject.js";
import { createReviewTarget } from "../../src/scripts/review-gate/core/gate-contract-v2.js";
import { createHostedReservationDischargeReader } from "../../src/scripts/review-gate/policy/hosted-reservation-discharge.js";
import { createStandardReviewReservation } from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";

const name = "example";
const reviewCopy = resolveWorkUnitSpecExportPath(name);
const pull = { repository: "owner/repository", pullRequest: 42 };

// a published design unit whose clean review ran locally, under a saved plan that names a hosted source first
async function locallyReviewedUnit(reviewRisk: "routine" | "sensitive") {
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
  const local = storedLocalProducer({ repositoryId: projectId, vehicle: { kind: "work-unit", identity: name }, lineage,
    operations: ports.inFlight, publisher, reviewRisk });
  const target = createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "change-set",
    repositoryId: projectId, baseRef: "main", diffBaseSha: base, diffBaseTree: await git("rev-parse", `${base}^{tree}`),
    headSha, headTree: await git("rev-parse", `${headSha}^{tree}`) });
  local.deriveTarget.mockImplementation(async () => target);
  local.dependencies.readCurrentHeadSha = async () => headSha;
  const state = await local.prepare();
  await local.conclude(state, "clean");
  const { obligation, reasons, rubricVersion, rubricDigest, retrigger, count } = state.requirement;
  const reservation = createStandardReviewReservation({ candidateId: lineage.candidateId, sourceId: "codex-pr",
    sources: ["codex-pr", "delegated-agent"], repository: pull.repository, headSha,
    obligation: { obligation, reasons, rubricVersion, rubricDigest, retrigger, count } });
  const reader = createHostedReservationDischargeReader({ ...h.native, workItem: owner,
    host: { readRequest: async (repository, binding) => ({ status: "observed", request: { repository, binding,
      headRepository: repository, headRef: branch, headSha: await git("rev-parse", "HEAD"), baseRef: "main",
      state: "open", draft: false } }) } });
  const discharge = async (record = candidate) => reader({ reservation, approvedHead: await git("rev-parse", "HEAD"),
    baseRevision: await git("merge-base", "HEAD", "main"), changeRequest: pull, candidate: record });
  const removeReviewCopy = async () => { await git("rm", "-q", reviewCopy); await git("commit", "-m", "Remove the review copy"); };
  return { branch, candidate, commit, discharge, git, removeReviewCopy };
}

it.each(["sensitive", "routine"] as const)(
  "keeps a %s change's plan discharged after the review copy is removed and base moves, until reviewed content changes",
  async reviewRisk => {
    const { branch, commit, discharge, git, removeReviewCopy } = await locallyReviewedUnit(reviewRisk);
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
  }, 40_000);

it("keeps a change already accepted as covered accepted after the review copy is removed", async () => {
  const { candidate, commit, discharge, removeReviewCopy } = await locallyReviewedUnit("sensitive");
  await commit("example.ts", "export const value = 2;\n");
  const { applicability } = await discharge();
  if (applicability?.state !== "decision-required") throw new Error("Expected the changed file to need a decision");
  expect(applicability.paths).toEqual(["example.ts"]);
  const accepted: CandidateManagedRecordV1 = { ...candidate, transitions: [{
    transitionKind: "review-applicability-selection", schemaVersion: 1, semanticsVersion: "candidate-attestation/v1",
    candidateId: candidate.attestation.candidateId, selector: applicability.selector,
    projectionDigest: applicability.projectionDigest, residualDigest: applicability.residualDigest,
    selectedBy: "andrew", selectedAt: "2026-10-30T15:05:00Z", choice: "covered" }] };
  expect(await discharge(accepted)).toMatchObject({ discharged: true, nextSource: null });

  await removeReviewCopy();
  expect(await discharge(accepted)).toMatchObject({ discharged: true, nextSource: null });
  await commit("other.ts", "export const other = 1;\n");
  expect(await discharge(accepted)).toMatchObject({ discharged: false, applicabilityAuthority: "decision-required" });
}, 40_000);

/** Native checkpoint composition retains the publication boundary's format and decision references. */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import { createNativeDeliveryReviewRepository } from "../helpers/store/native-delivery-repository.js";
import { createIntegrationCheckpointDependencies } from "../../src/scripts/integration/checkpoint-composition.js";
import { createProjectIdentityReader } from "../../src/lib/store/project-identity.js";
import { createReviewDecisionPort } from "../../src/lib/store/kinds/review/decision/access.js";
import { reviewDecisionKey } from "../../src/lib/store/kinds/review/decision/key.js";
import { readSubmissionBoundaryVersioned, writeSubmissionBoundary } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { projectPublicationBoundary } from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { canonicalDigest } from "../../src/lib/kernel/index.js";
import { runIntegrationCheckpoint } from "../../src/scripts/integration/checkpoint-reconcile.js";
import { checkpointDependencies } from "../helpers/integration-checkpoint.js";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";

it.each([false, true])("only merges in the named unit's linked checkout (branch switches after planning: %s)", async switched => {
  const h = await createReviewRepositoryHarness();
  onTestFinished(h.cleanup);
  const { cwd, exec } = h.native;
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  const project = "123e4567-e89b-42d3-a456-426614174099";
  await h.reference.seedProject(project);
  await git("switch", "-c", "first-topic");
  await writeFile(join(cwd, "feature.ts"), "export const feature = true;\n");
  await git("add", "feature.ts");
  await git("commit", "-m", "Set the feature head");
  const head = await git("rev-parse", "HEAD");
  await git("branch", "second-topic");
  await git("switch", "main");
  await writeFile(join(cwd, "base.ts"), "export const base = true;\n");
  await git("add", "base.ts");
  await git("commit", "-m", "Advance the base");
  await git("push", "origin", "main");
  const base = await git("rev-parse", "HEAD");
  const subject = await h.reference.seedMeta("first", { branch: null }, { kind: "active" }, {
    branches: [{ repository: project, ref: "first-topic", linkedAs: "adopted", excluded: [] }],
  });
  await h.reference.seedMeta("second", { branch: null }, { kind: "active" }, {
    branches: [{ repository: project, ref: "second-topic", linkedAs: "adopted", excluded: [] }],
  });
  await git("switch", switched ? "first-topic" : "second-topic");
  const observedExec = vi.fn(exec);
  const deps = createIntegrationCheckpointDependencies({ cwd, exec: observedExec, store: h.reference.store,
    workItem: subject.reference.owner, projectId: h.reference.projectId });
  const planned = checkpointDependencies();
  const request = { schemaVersion: 1, workUnit: "first" } as const;
  const run = (switchBeforeMerge: boolean) => runIntegrationCheckpoint(request, { ...deps,
    readDrift: async workUnit => ({ ...await planned.readDrift(workUnit), baseOid: base, headOid: head }),
    readMovementObservation: async () => {
      if (switchBeforeMerge) await git("switch", "second-topic");
      return { feasibility: { state: "clean", base, head }, admission: { state: "mergeable",
        repository: "owner/repo", changeRequest: 42, baseRef: "main", base, head } };
    },
  });
  const result = await run(switched);
  expect(result).toMatchObject({ state: "blocked", reason: "composition-unavailable",
    remedy: { argv: ["arc", "integrate", "checkpoint", "first"], text: expect.stringContaining("checkout") } });
  expect(observedExec.mock.calls.some(([, args]) => args.includes("merge"))).toBe(false);
  expect(await git("rev-parse", "second-topic")).toBe(head);
  await git("switch", "first-topic");
  await expect(run(false)).resolves.toMatchObject({ state: "reconciled", payload: { expectedHead: head, expectedBase: base } });
  expect(await git("rev-parse", "HEAD")).not.toBe(head);
}, 30_000);

it("composes checkpoint readiness with a stored native terminus decision key", async () => {
  const h = await createNativeDeliveryReviewRepository();
  const decisions = createReviewDecisionPort(h.reference.store, h.primary.reference.owner);
  const decision = await decisions.create({ schemaVersion: 1, subject: { lineage: { kind: "candidate",
    candidateId: h.boundary.candidateId }, headSha: null, subjectDigest: h.boundary.candidateSubjectDigest },
    lane: "standard", choice: { kind: "terminus" }, decidedBy: "andrew", decidedAt: "2026-11-01T12:00:00Z",
    basis: { passCount: 1 } });
  const snapshot = await readSubmissionBoundaryVersioned(h.cwd, "example", h.access);
  await writeSubmissionBoundary(h.cwd, projectPublicationBoundary({ workUnit: "example", branch: "member-2",
    candidateId: h.boundary.candidateId, candidateSubjectDigest: h.boundary.candidateSubjectDigest,
    reservation: null, terminus: reviewDecisionKey(decision.value), readinessBinding: canonicalDigest({ ready: true }),
    changeRequest: { repository: "owner/repo", pullRequest: 42 } }, 2), snapshot.version, h.access);
  const dependencies = createIntegrationCheckpointDependencies({ cwd: h.cwd, exec: h.realExec,
    store: h.reference.store, workItem: h.primary.reference.owner, projectId: createProjectIdentityReader(h.reference.store) });
  const baseRevision = await h.git("rev-parse", "main");
  const candidate = await dependencies.readCandidate("example", baseRevision);
  if (candidate === null || !("status" in candidate) || candidate.status !== "current") throw new Error(JSON.stringify(candidate));
  const composed = await dependencies.composeReady({ workUnit: "example", baseRevision, candidate,
    lifecycle: await dependencies.readLifecycle("example"), delivery: { status: "not-applicable" } });
  expect(composed).toMatchObject({ approvedHead: h.heads[1], requirementSummary: { conclusion: "satisfied" },
    statusSummary: { changeRequest: { pullRequest: 42, headSha: h.heads[1] }, requiredChecks: "green",
      checkEvidence: [{ name: "CI", witness: { repository: "owner/repo", pullRequest: 42, headSha: h.heads[1], event: "pull_request" } }] } });
}, 60_000);

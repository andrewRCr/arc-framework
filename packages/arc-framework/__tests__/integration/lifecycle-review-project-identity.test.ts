/** Lifecycle review boundaries retain project repair guidance through real native re-entry. */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, expect, it, onTestFinished, vi } from "vitest";
import { seedPrivateDeliveryPlan } from "../helpers/store/private-delivery-plan.js";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { createUserIOContext } from "../../src/lib/io-context.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { readCandidateRecordVersioned } from "../../src/lib/store/kinds/review/candidate/access.js";
import { readStoredSubmissionBoundaryVersioned, writeSubmissionBoundary } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { AttestResultSchema } from "../../src/lib/work-unit/verbs/attest.js";
import { AttestCommandInputSchema, attestCandidateWithReviewBoundary, publishCandidateWithReviewBoundary } from "../../src/handlers/lifecycle-delivery-review.js";
import { PublishCommandInputSchema } from "../../src/handlers/lifecycle.js";
import { createSingletonStandardReviewReservation } from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { createHostedHandleFixture } from "../fixtures/hosted-review.js";
import { handleReviewLocalPrepare, handleReviewLocalAttest, handleReviewPrePublication } from "../../src/handlers/review.js";
import { inProcessReview, localReviewResult } from "../helpers/in-process-review.js";
import { ArchiveQuarterSchema } from "../../src/lib/kernel/index.js";
import type { Store } from "../../src/lib/store/index.js";
import { recordPut } from "../../src/lib/store/lifecycle-write.js";
import { singletonPendingBoundary } from "../fixtures/review-boundary.js";
import { SingletonPublicationBoundarySchema } from "../../src/lib/store/kinds/review/integration-boundary/singleton.js";
import { singletonReadinessFixture } from "../helpers/store/publication-fixture.js";
import { seedCriteriaWalkAt } from "../helpers/store/review-launch.js";
import { criteriaWalkLaunch } from "../helpers/review-protocol.js";
import { verificationTaskList } from "../fixtures/verification-task.js";
import { writeMetaState } from "../../src/lib/store/kinds/meta/writers.js";
import { testProvenance } from "../helpers/store/suite-tools.js";

import { inFlightFrontlineLane } from "../fixtures/stored-frontline/operations.js";
import { ReviewInFlightRecordSchema } from "../../src/scripts/review-gate/core/in-flight-state-schema.js";
import { laneProgressOperationId } from "../../src/scripts/review-gate/lane-progress.js";
import { nativeReviewInFlightRecordName } from "../../src/scripts/review-gate/hosts/local/in-flight-state-store.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { LocalPrepareCommandEnvelopeSchema } from "../../src/scripts/review-gate/core/review-local-continuations.js";
import { timeLimit } from "../helpers/time-limit.js";

const projectId = "123e4567-e89b-42d3-a456-426614174099";
afterEach(() => { vi.restoreAllMocks(); process.exitCode = 0; });
async function checkout(lifecycle: "Active" | "Integrating" = "Active") {
  const h = await createReviewRepositoryHarness();
  onTestFinished(h.cleanup);
  const { cwd, exec } = h.native;
  await mkdir(join(cwd, ".arc/system"), { recursive: true });
  await writeFile(join(cwd, ".arc/system/arc-config.yml"),
    "branch.base: main\narchive.cadence: manual\nreview.standard_sources: [delegated-agent]\n");
  await exec("git", ["config", "arc.identity", "test-user"], { cwd });
  await exec("git", ["add", "."], { cwd });
  await exec("git", ["commit", "-m", "Configure lifecycle fixture"], { cwd });
  await exec("git", ["update-ref", "refs/remotes/origin/main", "HEAD"], { cwd });
  const branch = "topic/opaque";
  await exec("git", ["switch", "-c", branch], { cwd });
  await writeFile(join(cwd, "example.ts"), "export const example = true;\n");
  await exec("git", ["add", "example.ts"], { cwd });
  await exec("git", ["commit", "-m", "Implement example"], { cwd });
  const primary = await h.reference.seedMeta("example", { branch: null, state: lifecycle,
    design: ["spec-example.md"], taskList: "tasks-example.md", currentWorkflow: lifecycle === "Active" ? "process-task-loop" : "integrate-work-unit" },
  { kind: "active" }, { branches: [{ repository: projectId, ref: branch, linkedAs: "adopted", excluded: [] }] });
  await h.reference.seed(recordReferences["work-item/spec"](primary.reference.owner), "# Example\n");
  await h.reference.seed(recordReferences["work-item/task-list"](primary.reference.owner),
    verificationTaskList("x") + "\n## Success Criteria\n\n- [x] The example is built.\n");
  const io = createUserIOContext(); io.exec = exec;
  const base = { cwd, identity: "test-user", io, store: h.reference.store };
  const output: string[] = [];
  vi.spyOn(process.stdout, "write").mockImplementation(chunk => { output.push(String(chunk)); return true; });
  const attest = async (newRoot = false, store: Store = h.reference.store, exact = false) => {
    output.length = 0;
    await attestCandidateWithReviewBoundary({ ...base, store, ...(exact ? { workItem: primary.reference.owner } : {}) }, AttestCommandInputSchema.parse({ name: "example", json: true, newRoot }));
    return JSON.parse(output.join("")) as unknown;
  };
  return { ...h, cwd, exec, primary, branch, attest, publish: async () => {
    output.length = 0;
    await publishCandidateWithReviewBoundary(base, "example", PublishCommandInputSchema.parse({ slug: "example", json: true }));
    return JSON.parse(output.join("")) as unknown;
  } };
}

async function fixture() {
  const h = await checkout();
  await seedPrivateDeliveryPlan(h.cwd, h.exec, "example");
  const result = await h.attest(false, h.reference.store, true);
  expect(result).toMatchObject({ status: "attested" });
  const initial = AttestResultSchema.parse(result);
  if (initial.status !== "attested") throw new Error("Expected initial attestation");
  return { ...h, initial };
}

it("refuses re-root with the project port's remedy and attests the corrected native invocation", async () => {
  const h = await fixture();
  await writeFile(join(h.cwd, "example.ts"), "export const example = false;\n");
  await h.exec("git", ["add", "example.ts"], { cwd: h.cwd });
  await h.exec("git", ["commit", "-m", "Correct example"], { cwd: h.cwd });
  const version = lifecycleSuccess(await h.reference.store.version());
  await expect(h.attest(true)).resolves.toMatchObject({ status: "rejected",
    remedy: { text: expect.stringContaining("Restore the project's unique, valid identity record") } });
  expect(lifecycleSuccess(await h.reference.store.version())).toBe(version);
  await h.reference.seedProject(projectId);
  expect(await h.attest(true)).toMatchObject({ status: "attested", operation: "re-root", locus: { schemaVersion: 2 } });
  const saved = await readCandidateRecordVersioned(h.cwd, "example", { store: h.reference.store, owner: h.primary.reference.owner });
  expect(saved.record?.attestation.supersedes).toBe(h.initial.locus.candidateId);
}, timeLimit("derived43790ms"));

async function seedHostedBoundary(h: Awaited<ReturnType<typeof checkout>>) {
  const { owner } = h.primary.reference, store = h.reference.store;
  const head = (await h.exec("git", ["rev-parse", "HEAD"], { cwd: h.cwd })).stdout.trim();
  const pending = singletonPendingBoundary(owner, head);
  const handle = createHostedHandleFixture({ repositoryId: projectId,
    target: { repository: "owner/repo", pullRequest: 42, headSha: head } });
  const { obligation, reasons, rubricVersion, rubricDigest, retrigger, count } = handle.admission.requirement;
  const reservation = createSingletonStandardReviewReservation({ ownerUid: pending.ownerUid, sourceId: "codex-pr", sources: ["codex-pr"],
    repository: "owner/repo", headSha: head, obligation: { obligation, reasons, rubricVersion, rubricDigest, retrigger, count } });
  await seedCriteriaWalkAt(store, owner, { repositoryId: projectId, headSha: head,
    skippedReads: [{ read: "criteria", reason: "no-reader" }, { read: "code", reason: "review-off" }] });
  const readinessBinding = await singletonReadinessFixture({ ...h.native, store, owner, repositoryId: projectId });
  const boundary = SingletonPublicationBoundarySchema.parse({ ...pending, locus: "publication-claimed", reservation,
    readinessBinding, nextAction: { kind: "continue-publication", command: "arc review pre-publication example",
      interactionText: "Check the reviews against the base again, then push the published head and open or resume its change request." } });
  await writeSubmissionBoundary(h.cwd, boundary, null, { store, owner });
  return boundary;
}

it("repairs publication identity and retains an unchanged native hosted boundary without projected files", async () => {
  const h = await checkout("Integrating"), boundary = await seedHostedBoundary(h);
  const before = await readStoredSubmissionBoundaryVersioned(h.cwd, "example", { store: h.reference.store, owner: h.primary.reference.owner });
  await expect(h.publish()).resolves.toMatchObject({ status: "rejected",
    remedy: { text: expect.stringContaining("Restore the project's unique, valid identity record") } });
  const readBoundary = () => readStoredSubmissionBoundaryVersioned(h.cwd, "example", { store: h.reference.store, owner: h.primary.reference.owner });
  expect(await readBoundary()).toEqual(before);
  await h.reference.seedProject(projectId);
  expect(await h.publish()).toMatchObject({ status: "unchanged", boundary });
  expect((await readBoundary()).boundary).toEqual(before.boundary);
  expect((await h.exec("git", ["status", "--porcelain"], { cwd: h.cwd })).stdout.trim()).toBe("");
}, timeLimit("derived43790ms"));

it("refuses publication through its typed boundary read refusal and publishes once repaired", async () => {
    const kind = "review/integration-boundary";
    const h = await checkout("Integrating"), boundary = await seedHostedBoundary(h);
    await h.reference.seedProject(projectId);
    // A ref read whose record objects are missing refuses in this shape, naming the record and no command.
    const refusal = { code: "state-unresolvable" as const, class: "recoverable" as const, historyRefs: [],
      condition: "The stored record's objects are missing.", remedy: { text: "Restore or fetch the missing record objects, then retry the read." } };
    const read = h.reference.store.read.bind(h.reference.store);
    let held = true;
    h.reference.store.read = async input => held && input.reference.kind === kind
      ? { status: "refused", refusal: { ...refusal, reference: input.reference } } : read(input);
    expect(await h.publish()).toMatchObject({ status: "rejected", reason: refusal.condition,
      remedy: { invariant: refusal.condition, text: expect.stringContaining(refusal.remedy.text) } });
    expect(process.exitCode).toBe(1);
    held = false;
    process.exitCode = 0;
    expect(await h.publish()).toMatchObject({ status: "unchanged", boundary });
  }, timeLimit("derived43790ms"));

// Prepare a local review of the attested head from inside the checkout, then commit a correction past it.
async function startLiveReview(h: Awaited<ReturnType<typeof fixture>>) {
  await h.reference.seedProject(projectId);
  const runReview = async (request: unknown, mode: "prepare" | "attest") => {
    let output = "";
    const boundary = { resolveRoot: () => h.cwd, readText: async () => JSON.stringify(request),
      write: (text: string) => { output += text; }, setExitCode: () => {} };
    const invocation = { store: h.reference.store };
    if (mode === "prepare") await handleReviewLocalPrepare("-", boundary, undefined, invocation);
    else await handleReviewLocalAttest("-", boundary, undefined, invocation);
    return JSON.parse(output) as unknown;
  };
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await runReview({ schemaVersion: 1,
    evaluatorIdentity: "independent-reviewer", routingFacts: { contentKind: "code-bearing", reviewRisk: "routine",
      changeDeterminacy: "ordinary", ownership: "self", surfaceAuthority: "ordinary" },
    policyJudgment: { scopeMode: "whole-target", invocation: { mode: "force", sourceId: "delegated-agent" } } }, "prepare"));
  if (prepared.state !== "ready") throw new Error(JSON.stringify(prepared));
  const before = await readCandidateRecordVersioned(h.cwd, "example", { store: h.reference.store, owner: h.primary.reference.owner });
  const reviewHead = (await h.exec("git", ["rev-parse", "HEAD"], { cwd: h.cwd })).stdout.trim();
  await writeFile(join(h.cwd, "example.ts"), "export const example = false;\n");
  await h.exec("git", ["commit", "-am", "Correct example"], { cwd: h.cwd });
  return { runReview, prepared, before, reviewHead };
}

it("re-roots beside a persisted live frontline attempt", async () => {
  const h = await fixture();
  await h.reference.seedProject(projectId);
  const { owner } = h.primary.reference;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected an exact work-item owner.");
  const headSha = (await h.exec("git", ["rev-parse", "HEAD"], { cwd: h.cwd })).stdout.trim();
  const lineage = { kind: "candidate" as const, candidateId: h.initial.locus.candidateId };
  const saved = inFlightFrontlineLane.expected;
  const attempt = saved.state.attempts[0];
  const operationId = laneProgressOperationId({ lane: "frontline", repositoryId: projectId, headSha, lineage });
  const record = ReviewInFlightRecordSchema.parse({ ...saved, operationId, state: {
    ...saved.state, operationId, lineage, workItem: owner, attempts: [{ ...attempt, headSha, frontline: {
      ...attempt.frontline, admission: { ...attempt.frontline.admission, lineage,
        target: { ...attempt.frontline.admission.target, headSha } },
    } }],
  } });
  const publisher = new RepositoryGitCommonStatePublisher(h.exec, h.cwd);
  await publisher.update({ root: "review-gate", namespace: "in-flight" }, nativeReviewInFlightRecordName(owner.uid, operationId),
    () => ({ kind: "write", content: JSON.stringify(record), result: undefined }));

  await writeFile(join(h.cwd, "example.ts"), "export const example = false;\n");
  await h.exec("git", ["commit", "-am", "Correct example"], { cwd: h.cwd });
  const result = await h.attest(true);
  expect(result, JSON.stringify(result)).toMatchObject({ status: "attested", operation: "re-root" });
}, timeLimit("derived43790ms"));

it("names the native Candidate version during live-review recovery and re-roots after that review ends", async () => {
  const h = await fixture(), originalCwd = process.cwd();
  try {
    process.chdir(h.cwd);
    const { runReview, prepared, before, reviewHead } = await startLiveReview(h);
    const refused = await h.attest(true);
    expect(refused, JSON.stringify(refused)).toMatchObject({ status: "refused", reason: "re-root-live-review",
      recordRevision: before.version, nextAction: { candidateRecordRevision: before.version },
      recommendedActionText: expect.stringContaining("Candidate record store version") });
    await h.exec("git", ["branch", "saved-correction"], { cwd: h.cwd });
    await h.exec("git", ["reset", "--hard", reviewHead], { cwd: h.cwd });
    const result = await runReview({ ...localReviewResult(prepared.payload, "completed-review", []),
      operationRef: prepared.payload.operationRef }, "attest");
    expect(result, JSON.stringify(result)).toMatchObject({ state: "attested-current" });
    await h.exec("git", ["merge", "saved-correction"], { cwd: h.cwd });
    expect(await h.attest(true)).toMatchObject({ status: "attested", operation: "re-root", locus: { schemaVersion: 2 } });
  } finally { process.chdir(originalCwd); }
}, timeLimit("derived43790ms"));

it("runs pre-publication and prepares a fresh review for a Shipped singleton", async () => {
  const h = await checkout(), originalCwd = process.cwd();
  await h.reference.seedProject(projectId);
  const live = lifecycleSuccess(await h.reference.store.read({ reference: h.primary.reference }));
  lifecycleSuccess(await h.reference.store.write({ ...recordPut(live, { content: writeMetaState(live.content, "Shipped"),
    placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") } }),
  provenance: { verb: "archive", lifecycleAction: "archive" } }));
  await writeFile(join(h.cwd, "example.ts"), "export const example = false;\n");
  await h.exec("git", ["commit", "-am", "Correct example"], { cwd: h.cwd });
  const host = "https://github.com/owner/repo.git";
  await h.exec("git", ["config", `url.${h.origin}.insteadOf`, host], { cwd: h.cwd });
  await h.exec("git", ["remote", "set-url", "origin", host], { cwd: h.cwd });
  const exec: typeof h.exec = (command, args, options) => command === "gh"
    ? Promise.resolve({ stdout: args[0] === "pr" ? "[]" : '{"nameWithOwner":"owner/repo"}', stderr: "" })
    : h.exec(command, args, options);
  const invocation = { ...h.native, exec, workItem: h.primary.reference.owner };
  let publication = "";
  await handleReviewPrePublication("example", {}, { resolveRoot: () => h.cwd, readText: async () => "{}",
    write: text => { publication += text; }, setExitCode: () => {} }, undefined,
  invocation);
  expect(JSON.parse(publication), publication).toMatchObject({ schemaVersion: 3, locus: "review-pending" });
  let output = "";
  const launch = criteriaWalkLaunch(await inProcessReview.size(h.cwd, { schemaVersion: 1, forLaunch: true }, h.native));
  const request = { schemaVersion: 1, launch, evaluatorIdentity: "independent-reviewer", routingFacts: { contentKind: "code-bearing",
    reviewRisk: "routine", changeDeterminacy: "ordinary", ownership: "self", surfaceAuthority: "ordinary" },
  policyJudgment: { scopeMode: "whole-target", invocation: { mode: "force", sourceId: "delegated-agent" } } };
  try {
    process.chdir(h.cwd);
    await handleReviewLocalPrepare("-", { resolveRoot: () => h.cwd, readText: async () => JSON.stringify(request),
      write: (text: string) => { output += text; }, setExitCode: () => {} }, undefined, invocation);
  } finally { process.chdir(originalCwd); }
  expect(LocalPrepareCommandEnvelopeSchema.parse(JSON.parse(output)), output).toHaveProperty("state", "ready");
}, timeLimit("derived43790ms"));

it("refuses live-review recovery through the store's refusal of the Candidate history, and names the version once it reads",
  async () => {
    const h = await fixture(), originalCwd = process.cwd();
    try {
      process.chdir(h.cwd);
      const { before } = await startLiveReview(h);
      const refusal = { code: "state-unresolvable" as const, class: "recoverable" as const, historyRefs: [],
        condition: "The Candidate record's history objects are missing.", remedy: { text: "Fetch the missing objects, then retry." } };
      const history = h.reference.store.history.bind(h.reference.store);
      const refusing = Object.create(h.reference.store) as Store;
      refusing.history = async input => input.reference.kind === "review/candidate"
        ? { status: "refused", refusal: { ...refusal, reference: input.reference } } : history(input);
      expect(await h.attest(true, refusing)).toMatchObject({ status: "rejected", reason: refusal.condition,
        remedy: { invariant: refusal.condition, text: expect.stringContaining(refusal.remedy.text) } });
      process.exitCode = 0;
      expect(await h.attest(true)).toMatchObject({ status: "refused", reason: "re-root-live-review", recordRevision: before.version });
    } finally { process.chdir(originalCwd); }
  }, timeLimit("derived43790ms"));

it("refuses attestation with the owner refusal when the stored boundary names another work unit, and attests once repaired",
  async () => {
    const h = await fixture();
    await h.reference.seedProject(projectId);
    const reference = recordReferences["review/integration-boundary"](h.primary.reference.owner);
    const stored = lifecycleSuccess(await h.reference.store.read({ reference }));
    const foreign = lifecycleSuccess(await h.reference.store.write({ action: "put", reference, expected: stored.version,
      content: JSON.stringify({ ...JSON.parse(stored.content) as object, workUnit: "other" }), provenance: testProvenance }));
    if (foreign.version === undefined) throw new Error("Expected the foreign boundary's version");
    expect(await h.attest()).toMatchObject({ status: "rejected",
      reason: "The bound work item's submission boundary belongs to design unit `other`, not `example`.",
      remedy: { text: expect.stringContaining("Name design unit `other`, or run the command from `example`'s checkout.") } });
    expect(process.exitCode).toBe(1);
    process.exitCode = 0;
    lifecycleSuccess(await h.reference.store.write({ action: "put", reference, expected: foreign.version, content: stored.content,
      provenance: testProvenance }));
    expect(await h.attest()).toMatchObject({ status: "unchanged" });
  }, timeLimit("derived43790ms"));

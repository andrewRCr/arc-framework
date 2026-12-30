/** answers written by the real launch and stop commands decide whether both readiness callers owe completion notes */
import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { criteriaFinding } from "../fixtures/review-report-input.js";
import { canonicalize } from "../../src/lib/kernel/index.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { recordPut } from "../../src/lib/store/lifecycle-write.js";
import type { ReviewLaunchMark } from "../../src/lib/store/kinds/review/launch/criteria.js";
import { SingletonPublicationBoundarySchema } from "../../src/lib/store/kinds/review/integration-boundary/singleton.js";
import { handleReviewChunkingResolve, handleReviewRespond } from "../../src/handlers/review.js";
import { handleReviewLaunch } from "../../src/handlers/review-launch.js";
import { handleReviewStop } from "../../src/handlers/review-stop.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { RecordedReviewLaunchEnvelopeSchema } from "../../src/scripts/review-gate/core/review-launch-command-schema.js";
import { ReviewRespondPrintedEnvelopeSchema } from "../../src/scripts/review-gate/review-respond-continuations.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { readSingletonPublicationReadiness } from "../../src/scripts/review-gate/runtime/readiness-binding.js";
import { evaluateReviewReadiness, ReviewReadinessRequestSchema } from "../../src/scripts/review-gate/readiness.js";
import { createIntegrationCheckpointDependencies } from "../../src/scripts/integration/checkpoint-composition.js";
import { createReviewRepositoryHarness } from "../helpers/store/review-differential.js";
import { lifecycleSuccess } from "../helpers/store/lifecycle-harness.js";
import { boundWorkUnitSubject } from "../helpers/store/bound-checkout.js";
import { launchSizing } from "../helpers/review-protocol.js";
import { adversarialPassFixture } from "../fixtures/review-adversarial-pass.js";
import { timeLimit } from "../helpers/time-limit.js";

const project = "123e4567-e89b-42d3-a456-426614174099";
const branch = "topic/linked";
const marks: ReviewLaunchMark[] = [{ locus: "Success Criteria > 1", state: "[x]", evidence: "test:planned-PASS", deviation: null }];
const alignment = "Run the alignment check, refresh the Release Notes Entry and the pull request's description, then compose the"
  + " Completion Notes.";

async function publishedSingleton() {
  const h = await createReviewRepositoryHarness();
  onTestFinished(h.cleanup);
  const { cwd, exec } = h.native;
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  const base = await git("rev-parse", "HEAD");
  await git("update-ref", "refs/remotes/origin/main", base);
  await git("switch", "-c", branch);
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n");
  await git("add", ".gitignore");
  await git("commit", "-m", "Implement example");
  const head = await git("rev-parse", "HEAD");
  await h.reference.seedProject(project);
  const meta = await h.reference.seedMeta("example", { state: "Integrating", currentWorkflow: "integrate-work-unit", branch: null,
    design: ["spec-example.md"], taskList: "tasks-example.md" }, { kind: "active" },
  { branches: [{ repository: project, ref: branch, linkedAs: "adopted", excluded: [] }] });
  const { owner } = meta.reference;
  if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a design-unit generation");
  await h.reference.seed(recordReferences["work-item/spec"](owner), "# Design\n");
  await h.reference.seed(recordReferences["work-item/task-list"](owner),
    "# Task List\n\n- **Design:** spec-example.md\n\n## Success Criteria\n\n- [x] The change has an exact reviewed head.\n");
  const invocation = { ...h.native, workItem: owner };
  const readiness = await readSingletonPublicationReadiness({ store: h.reference.store, workItem: owner, repositoryId: project,
    inFlight: createReviewCompositionContext(invocation).family.ports.inFlight });
  if (readiness.status !== "complete") throw new Error(readiness.condition);
  await h.reference.seed(recordReferences["review/integration-boundary"](owner), canonicalize(SingletonPublicationBoundarySchema.parse({
    schemaVersion: 3, mode: "integration-boundary", workUnit: "example", ownerUid: owner.uid, headSha: head,
    locus: "publication-claimed", readinessBinding: readiness.digest, reservation: null,
    nextAction: { kind: "continue-publication", command: `git push -u origin ${branch}`, interactionText: "Continue integration." } })));
  const run = async (handler: typeof handleReviewLaunch, input: unknown) => {
    const output: string[] = [];
    await handler("-", { resolveRoot: () => cwd, readText: async () => JSON.stringify(input),
      write: value => output.push(value), setExitCode: () => {} }, undefined, h.native);
    return JSON.parse(output.join("")) as unknown;
  };
  const size = async () => {
    const output: string[] = [];
    await handleReviewChunkingResolve("-", { resolveRoot: () => cwd, readText: async () => JSON.stringify({ schemaVersion: 1,
      forLaunch: true, target: { kind: "change-set", baseRef: "main", diffBaseSha: base, headSha: head } }),
    write: value => output.push(value), setExitCode: () => {} }, undefined, { store: h.reference.store });
    return JSON.parse(output.join("")) as unknown;
  };
  const launch = async (purpose: "criteria-walk" | "follow-up", postPublicationFixes?: unknown) =>
    RecordedReviewLaunchEnvelopeSchema.parse(await run(handleReviewLaunch, { schemaVersion: 1, ...launchSizing(await size()),
      purpose, marks, ...(postPublicationFixes === undefined ? {} : { postPublicationFixes }) })).payload.launch;
  const request = ReviewReadinessRequestSchema.parse({ schemaVersion: 1, treeRoot: cwd,
    target: { repository: "owner/repo", pullRequest: 42, headSha: head },
    pullRequest: { repository: "owner/repo", number: 42, state: "open", headBranch: branch, headSha: head },
    vehicle: { kind: "work-unit", slug: "example", archiveCadence: "with-integration" } });
  // each read composes the command's bindings afresh over the stored records, as a resumed session does
  const read = async () => {
    const review = await evaluateReviewReadiness(request, { store: h.reference.store, projectId: h.reference.projectId });
    const checkpoint = await createIntegrationCheckpointDependencies(invocation).readLifecycle("example");
    return { review: review.diagnostics, checkpoint: checkpoint.artifactFacts };
  };
  const compose = async () => {
    const current = lifecycleSuccess(await h.reference.store.read({ reference: meta.reference }));
    lifecycleSuccess(await h.reference.store.write({ ...recordPut(current, {
      content: `${current.content}\n## Completion Notes\n\nThe fix after publication defers the follow-up.\n` }),
    provenance: { verb: "save", lifecycleAction: "edit" } }));
  };
  return { h, owner, meta, run, launch, read, compose };
}

function owed(message: string) {
  const fact = expect.objectContaining({ code: "missing-completion-notes", message: expect.stringContaining(message) });
  return { review: [fact], checkpoint: [fact] };
}

it("owes completion notes for a launched fix after publication until they are composed", async () => {
  const f = await publishedSingleton();
  await f.launch("criteria-walk");
  expect(await f.read()).toEqual({ review: [], checkpoint: [] });
  await f.launch("follow-up", [{ fixId: "fix-one", shippedOutcomeChanged: true, addsDeferral: false }]);
  const expected = owed(`fix-one changes a shipped outcome. ${alignment}`);
  expect(await f.read()).toEqual(expected);
  expect(await f.read()).toEqual(expected);
  await f.compose();
  expect(await f.read()).toEqual({ review: [], checkpoint: [] });
}, timeLimit("derived65685ms"));

it("owes completion notes for a fix given with a stop until they are composed", async () => {
  const f = await publishedSingleton();
  const walk = await f.launch("criteria-walk");
  await writeWorktreeMarker(f.h.native.cwd, { spawnedByArc: false, spawningIdentity: "test-user",
    createdAt: "2026-12-16T18:00:00Z", createdFor: boundWorkUnitSubject(f.meta) });
  await f.h.native.exec("git", ["config", "arc.identity", "test-user"], { cwd: f.h.native.cwd });
  const { rubric, pass, stopReason, overCapApproval, report } = adversarialPassFixture("criteria");
  const findingId = "source-repair";
  const proposal = { schemaVersion: 1, source: { kind: "criteria", launchId: walk.id,
    record: { rubric, pass, stopReason, overCapApproval, report },
    findings: [criteriaFinding(findingId, "Correct the source.")] } };
  const question = ReviewRespondPrintedEnvelopeSchema.parse(await f.run(handleReviewRespond, proposal));
  if (question.state !== "awaiting-approval" || question.payload.ask === undefined) throw new Error("Expected the findings question");
  const { reference, revision } = question.payload.ask;
  const approval = ReviewRespondPrintedEnvelopeSchema.parse(await f.run(handleReviewRespond, { ...proposal, reply: {
    action: "approve", reference, revision, groupIds: ["criteria"],
    approval: { approvedBy: "test-user", approvedAt: "2026-12-16T18:00:00Z" },
    postPublicationFixAnswers: [{ read: "criteria", findingId, shippedOutcomeChanged: false, addsDeferral: true }],
  } }));
  if (approval.state !== "ready-to-fix" || approval.payload.criteriaRecord === undefined) throw new Error("Expected an approved repair");
  const offered = await f.run(handleReviewStop, { schemaVersion: 1, action: "offer", terms: {
    fixes: [{ kind: "criteria", pass: approval.payload.criteriaRecord.key.number, findingIds: [findingId] }], withdrawals: [] } }) as
    { state: string; payload: Record<string, unknown> };
  expect(offered).toMatchObject({ state: "offered" });
  expect(await f.run(handleReviewStop, { schemaVersion: 1, action: "accept", offerReference: offered.payload.offerReference,
    fixRound: approval.payload.fixRound, judgment: {
      mode: "owner-accepted", reason: "Accept the deferred follow-up.", covers: "The repair's read.",
    } })).toMatchObject({ state: "owner-accepted" });
  const expected = owed(`${findingId} adds a deferral. ${alignment}`);
  expect(await f.read()).toEqual(expected);
  expect(await f.read()).toEqual(expected);
  await f.compose();
  expect(await f.read()).toEqual({ review: [], checkpoint: [] });
}, timeLimit("derived65685ms"));

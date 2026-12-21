/** Local preparation and review-step continuation with an empty configured source list. */
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";
import { handleCandidateApplicabilityResolve } from "../../src/handlers/candidate.js";
import { handleAttest } from "../../src/handlers/lifecycle-delivery-review.js";
import { handleReviewLocalPrepare, handleReviewPrePublication, handleReviewResolve } from "../../src/handlers/review.js";
import { serializeTransientIdentityRecord, TransientIdentityRecordV3Schema } from "../../src/lib/errand/identity-record.js";
import type { GitExec } from "../../src/lib/git/exec.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { readSubmissionBoundaryVersioned, writeSubmissionBoundary } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { LocalPrepareEnvelopeSchema, ReduceEnvelopeSchema, RespondEnvelopeSchema } from "../../src/scripts/review-gate/core/review-command-envelope.js";
import { projectStandardReviewObligation } from "../../src/scripts/review-gate/policy/standard-review-projection.js";
import { resolveReviewRouting } from "../../src/scripts/review-gate/policy/routing.js";
import { createLocalPrepareDependencies } from "../../src/scripts/review-gate/runtime/local-prepare-composition.js";
import { prepareLocalReview, type LocalPrepareDependencies } from "../../src/scripts/review-gate/runtime/local-prepare.js";
import { responsePolicyRequest, reviewInFlight } from "../fixtures/review-response-policy.js";
import { runHandlerAt } from "../helpers/handler.js";
import { inProcessReview, localReviewResult } from "../helpers/in-process-review.js";
import { makeGitExec } from "../helpers/integration.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { createTempRepoCore, removeGitBackedDir } from "../helpers/temp-repo.js";

useInRepoStoreForEach();

const name = "example";
const repository = "owner/repository";
const config = ".arc/system/arc-config.yml";
const routingFacts = { contentKind: "code-bearing", reviewRisk: "sensitive", changeDeterminacy: "ordinary",
  ownership: "self", surfaceAuthority: "ordinary" } as const;
const request = { schemaVersion: 1, evaluatorIdentity: "independent-reviewer", routingFacts };

async function reviewRepo() {
  const primary = await createTempRepoCore({ prefix: "arc-prepare-empty-sources-", identity: "andrew" });
  onTestFinished(() => removeGitBackedDir(primary));
  const checkoutExec = makeGitExec(primary);
  const exec: GitExec = (command, args, options) => {
    if (command !== "gh") return checkoutExec(command, args, options);
    if (args[0] === "repo" && args[1] === "view") {
      return Promise.resolve({ stdout: JSON.stringify({ nameWithOwner: repository }), stderr: "" });
    }
    if (args[0] === "pr" && args[1] === "list") return Promise.resolve({ stdout: "[]", stderr: "" });
    return Promise.reject(new Error(`Unexpected host invocation: ${args.join(" ")}`));
  };
  const gitAt = (root: string) => async (...args: string[]) => (await exec("git", args, { cwd: root })).stdout.trim();
  const git = gitAt(primary);
  const origin = "https://github.com/owner/repository.git";
  const bare = join(primary, ".git/origin.git");
  await git("init", "--bare", bare);
  await git("config", `url.${bare}.insteadOf`, origin);
  await git("remote", "add", "origin", origin);
  return { primary, exec, git, gitAt };
}

async function writeSources(root: string, sources: readonly string[]) {
  await mkdir(join(root, ".arc/system"), { recursive: true });
  await writeFile(join(root, config),
    `branch.base: main\nbranch.protection: full\nreview.standard_sources: [${sources.join(", ")}]\n`);
}

function localCommands(root: string, exec: GitExec) {
  const prepare = async ({ configure, coverageAdmission }: {
    configure?: (dependencies: LocalPrepareDependencies) => void;
    coverageAdmission?: { requestedCoverage: "complete" };
  } = {}) => {
    const result = await runHandlerAt(root, () => handleReviewLocalPrepare("-", {
      readText: async () => JSON.stringify({ ...request, coverageAdmission }),
      ...(configure === undefined ? {} : { prepare: (input: unknown) => {
        const dependencies = createLocalPrepareDependencies({ cwd: root, exec });
        configure(dependencies);
        return prepareLocalReview(input, dependencies);
      } }),
    }, undefined, { exec }));
    return { exitCode: result.exitCode, envelope: JSON.parse(result.stdout) as unknown };
  };
  const snapshot = async () => {
    const operations = await reviewInFlight(root).readOperationSnapshot();
    if (operations.status !== "complete") throw new Error(`Operation snapshot unavailable: ${operations.reason}`);
    const publisher = new RepositoryGitCommonStatePublisher(exec, root);
    const sources = await publisher.snapshot({ root: "review-gate", namespace: "sources" });
    return { operations: operations.records, sources };
  };
  return { prepare, snapshot };
}

async function candidate(sources: readonly string[], trackConfig = true) {
  const { primary: root, exec, git } = await reviewRepo();
  // keep the head fixed in cases that only exercise live settings against recorded authority
  if (!trackConfig) await writeFile(join(root, ".git/info/exclude"), `${config}\n`, { flag: "a" });
  const setSources = (value: readonly string[]) => writeSources(root, value);
  await setSources(sources);
  await writeFile(join(root, "source.ts"), "export const value = 0;\n");
  await git("add", ".");
  await git("commit", "-m", "Set up project");
  const branch = "feat/example";
  await git("switch", "-c", branch);
  await mkdir(join(root, ".arc/active"), { recursive: true });
  await writeFile(join(root, ".arc/active/meta-example.md"), makeMetaFixture(name, {
    owner: "andrew", branch, workClass: "Light", taskList: "tasks-example.md", lastCompleted: "verification",
  }));
  await writeFile(join(root, ".arc/active/tasks-example.md"), "# Task List: Example\n\n### `[x]` **1.1 Verification**\n");
  await writeFile(join(root, "source.ts"), "export const value = 1;\n");
  await git("add", ".");
  await git("commit", "-m", "Make verified change");
  const attested = await runHandlerAt(root, () => handleAttest(name, { json: true }));
  expect(attested.exitCode, attested.stdout + attested.stderr).toBe(0);
  await git("commit", "-m", "Record Candidate");
  const prePublication = async () => {
    const result = await runHandlerAt(root, () => handleReviewPrePublication(name, { selfReview: "settled", changeSet: "-" },
      { readText: async () => JSON.stringify({ changeSetState: "known", ...routingFacts }) }, undefined, { exec }));
    return { exitCode: result.exitCode, envelope: JSON.parse(result.stdout) as unknown };
  };
  return { root, git, setSources, prePublication, ...localCommands(root, exec) };
}

async function errand(sources: readonly string[]) {
  const { primary, exec, git, gitAt } = await reviewRepo();
  await git("commit", "--allow-empty", "-m", "Set up project");
  const branch = "fix/example";
  const identity = TransientIdentityRecordV3Schema.parse({
    version: 3, kind: "errand", slug: name, branch, claimId: "0123456789abcdef0123456789abcdef",
    purpose: "errand", origin: "description", originEntry: null, intent: "Change a source file",
    state: "open", savedHead: null, changeRequest: null,
    createdAt: "2026-10-18T00:00:00Z", updatedAt: "2026-10-18T00:00:00Z",
  });
  await writeFile(join(primary, identity.slug), serializeTransientIdentityRecord(identity));
  await git("add", identity.slug);
  await git("commit", "-m", "Record Errand identity");
  await git("update-ref", "refs/arc/user/andrew/errands", "HEAD");
  const root = `${primary}-errand`;
  onTestFinished(() => removeGitBackedDir(root));
  await git("worktree", "add", "-b", branch, root, "main");
  await writeFile(join(primary, ".git/info/exclude"), ".arc/system/.internal/\n", { flag: "a" });
  await writeWorktreeMarker(root, { spawnedByArc: true,
    createdFor: { kind: "errand", slug: identity.slug, claimId: identity.claimId },
    spawningIdentity: "andrew", createdAt: identity.createdAt, provisioning: "ready" });
  await writeFile(join(root, "source.ts"), "export const value = 1;\n");
  await writeSources(root, sources);
  const gitInErrand = gitAt(root);
  await gitInErrand("add", config, "source.ts");
  await gitInErrand("commit", "-m", "Make Errand change");
  const resolve = async () => {
    const headSha = await gitInErrand("rev-parse", "HEAD");
    const standardReview = projectStandardReviewObligation(resolveReviewRouting({
      schemaVersion: 1, changeSetState: "known", ...routingFacts,
      assurance: { workContext: "errand", workClass: "none" },
    }).decision);
    const result = await runHandlerAt(root, () => handleReviewResolve("-", {
      readText: async () => JSON.stringify({ schemaVersion: 1, lane: "standard", frontlineActive: false,
        target: { repository, pullRequest: null, headSha }, standardReview, completedPasses: 0, attempts: [] }),
    }, undefined, { exec }));
    return { exitCode: result.exitCode, envelope: JSON.parse(result.stdout) as unknown };
  };
  return { root, git: gitInErrand, resolve, setSources: (value: readonly string[]) => writeSources(root, value),
    ...localCommands(root, exec) };
}

type LocalCommands = ReturnType<typeof localCommands>;

function expectReviewOff(result: Awaited<ReturnType<LocalCommands["prepare"]>>) {
  const { state, error } = result.envelope as { state?: string; error?: unknown };
  expect({ state, error }).toMatchObject({ error: { code: "invalid-input", message: expect.stringMatching(
    /Standard review is off\. Add delegated-agent to review\.standard_sources to turn local review on\. Run the review step again after making your choice\./u,
  ) } });
  expect(result.exitCode).toBe(1);
  expect(result.envelope).not.toHaveProperty("remedy");
}

function ready(result: Awaited<ReturnType<LocalCommands["prepare"]>>) {
  expect(result.envelope).toMatchObject({ state: "ready", nextAction: "launch-review" });
  expect(result.exitCode).toBe(0);
  const envelope = LocalPrepareEnvelopeSchema.parse(result.envelope);
  if (envelope.state !== "ready") throw new Error("Expected an admitted local operation");
  return envelope;
}

async function expectOnePass(fixture: LocalCommands, operationId: string) {
  const snapshot = await fixture.snapshot();
  expect(snapshot.operations.map(({ state }) => state.kind).sort()).toEqual(["lane-progress", "local-review"]);
  const lane = snapshot.operations.find(({ state }) => state.kind === "lane-progress")?.state;
  expect(lane).toMatchObject({ attempts: [{ attemptId: operationId, logicalPass: 1, outcome: "pending" }] });
  expect(snapshot.sources).toHaveLength(1);
}

it("refuses a fresh design unit without creating a lane, operation, or source", async () => {
  const fixture = await candidate([]);
  expectReviewOff(await fixture.prepare());
  expect(await fixture.snapshot()).toEqual({ operations: [], sources: [] });
});

it("refuses a fresh full-protection Errand without creating a lane, operation, or source", async () => {
  const fixture = await errand([]);
  expectReviewOff(await fixture.prepare());
  expect(await fixture.snapshot()).toEqual({ operations: [], sources: [] });
});

async function applyMaterialFix(fixture: Awaited<ReturnType<typeof candidate>>) {
  const { root, git } = fixture;
  const prepared = ready(await fixture.prepare());
  await inProcessReview.attest(root, localReviewResult(prepared.payload, "material-review",
    [{ findingId: "finding-1", severity: "major", locus: "source.ts:1", evidenceUrlOrId: "test://finding" }]));
  const reduced = ReduceEnvelopeSchema.parse(await inProcessReview.reduce(root,
    { schemaVersion: 1, operationId: prepared.payload.operationId }));
  if (reduced.state !== "findings") throw new Error("Expected findings to respond to");
  const source = reduced.payload.responseSource;
  const proposed = RespondEnvelopeSchema.parse(await inProcessReview.respond(root, { schemaVersion: 1, source, proposal: {
    proposedVerification: "focused", severityGatingPolicy: { minorGating: "record-only" },
    findings: [{ findingId: "finding-1", sourceVerification: "verified", verificationRefs: ["source:source.ts:1"],
      verifiedSeverity: "major", disposition: "fix", title: "Incorrect value", issue: "The exported value is incorrect.",
      rationale: "The source exports a value that does not match the verified example.", recommendation: "Correct the value.",
      openQuestions: [] }],
  } }));
  if (proposed.state !== "awaiting-approval") throw new Error("Expected a proposed fix to approve");
  const { proposal } = proposed.payload;
  const dispositions = { ...proposal, state: "approved", approval: {
    schemaVersion: 2, semanticsVersion: "review-gate/v2", targetId: proposal.dispositionSet.targetId,
    dispositionSetId: proposal.dispositionSet.dispositionSetId, approvedBy: "andrew", approvedAt: "2026-10-18T00:02:00Z",
  } };
  const response = { schemaVersion: 1, source, dispositions, policyRequest: await responsePolicyRequest(root, source, repository) };
  expect(await inProcessReview.respond(root, response)).toMatchObject({ state: "ready-to-fix" });
  await writeFile(join(root, "source.ts"), "export const value = 2;\n");
  await git("commit", "-am", "Apply approved fix");
  expect(await inProcessReview.respond(root, { ...response, verifiedFix: {
    applicability: "focused", verificationEvidenceRefs: ["test://fixed"],
  } })).toMatchObject({ state: "candidate-advanced" });
  await git("commit", "-m", "Record verified response");
}

it("refuses an unreserved design unit after material fixes without adding an attempt", async () => {
  const fixture = await candidate(["delegated-agent"], false);
  await applyMaterialFix(fixture);
  await fixture.setSources([]);
  const before = await fixture.snapshot();
  expect(before.operations).toContainEqual(expect.objectContaining({ state: expect.objectContaining({
    kind: "lane-progress", completedPasses: 1, attempts: [expect.objectContaining({ outcome: "settled-findings" })],
  }) }));
  expectReviewOff(await fixture.prepare({ coverageAdmission: { requestedCoverage: "complete" } }));
  expect(await fixture.snapshot()).toEqual(before);
});

it("admits one design-unit pass after enabling local review and rerunning pre-publication", async () => {
  const fixture = await candidate([]);
  expectReviewOff(await fixture.prepare());
  await fixture.setSources(["delegated-agent"]);
  await fixture.git("commit", "-am", "Enable local review");
  const refused = await fixture.prePublication();
  expect(refused).toMatchObject({ exitCode: 1, envelope: { error: { code: "candidate-unexplained-delta" },
    remedy: { argv: ["arc", "candidate", "applicability", "resolve", name, "-"] } } });
  const { applicability } = refused.envelope as { applicability: { resolutionSelector: Record<string, unknown> } };
  const resolved = await runHandlerAt(fixture.root, () => handleCandidateApplicabilityResolve(name, "-", undefined, {
    readText: async () => JSON.stringify({ ...applicability.resolutionSelector, selectedBy: "andrew",
      choice: "targeted-check", targetedEvidenceRef: "test://config-verified" }),
  }));
  expect(resolved.exitCode, resolved.stdout + resolved.stderr).toBe(0);
  await fixture.git("commit", "-m", "Record verification of changed configuration");
  expect(await fixture.prePublication()).toMatchObject({ exitCode: 0, envelope: {
    locus: "candidate-review-pending", policy: { state: "ready", nextAction: "local-prepare" },
  } });
  if (await fixture.git("diff", "--cached", "--name-only")) await fixture.git("commit", "-m", "Record review boundary");
  const prepared = ready(await fixture.prepare());
  await expectOnePass(fixture, prepared.payload.operationId);
});

it("admits one Errand pass after enabling local review and rerunning resolve", async () => {
  const fixture = await errand([]);
  expectReviewOff(await fixture.prepare());
  await fixture.setSources(["delegated-agent"]);
  await fixture.git("commit", "-am", "Enable local review");
  expect(await fixture.resolve()).toMatchObject({ exitCode: 0, envelope: { state: "ready", nextAction: "local-prepare" } });
  const prepared = ready(await fixture.prepare());
  await expectOnePass(fixture, prepared.payload.operationId);
});

it("reaches publish-ready on rerunning pre-publication with review still off", async () => {
  const fixture = await candidate([]);
  expectReviewOff(await fixture.prepare());
  expect(await fixture.prePublication()).toMatchObject({ exitCode: 0, envelope: {
    locus: "candidate-publish-ready", reservation: null,
  } });
  expect(await fixture.snapshot()).toEqual({ operations: [], sources: [] });
});

it("settles an Errand on rerunning resolve with review still off", async () => {
  const fixture = await errand([]);
  expectReviewOff(await fixture.prepare());
  expect(await fixture.resolve()).toMatchObject({ exitCode: 0, envelope: { state: "no-op" } });
  expect(await fixture.snapshot()).toEqual({ operations: [], sources: [] });
});

it("replays the admitted operation with its recorded lane attempt when review is off", async () => {
  const fixture = await candidate(["delegated-agent"], false);
  const first = ready(await fixture.prepare());
  await expectOnePass(fixture, first.payload.operationId);
  const before = await fixture.snapshot();
  await fixture.setSources([]);
  const replay = ready(await fixture.prepare());
  expect(replay.payload).toMatchObject({
    operationId: first.payload.operationId, persistedVersion: first.payload.persistedVersion, target: first.payload.target,
  });
  expect(await fixture.snapshot()).toEqual(before);
});

it("refuses an interrupted operation whose lane attempt was never recorded", async () => {
  const fixture = await candidate(["delegated-agent"], false);
  const interrupted = await fixture.prepare({ configure: dependencies => {
    const store = dependencies.operationStore;
    const publish = store.publishOperation.bind(store);
    store.publishOperation = (state, version) => state.kind === "lane-progress"
      ? Promise.reject(new Error("Interrupted before recording lane admission"))
      : publish(state, version);
  } });
  expect(interrupted).toMatchObject({ exitCode: 1, envelope: {
    error: { message: expect.stringContaining("Interrupted before recording lane admission") },
  } });
  const before = await fixture.snapshot();
  expect(before.operations.map(({ state }) => state.kind)).toEqual(["local-review"]);
  expect(before.sources).toHaveLength(1);
  await fixture.setSources([]);
  expectReviewOff(await fixture.prepare());
  expect(await fixture.snapshot()).toEqual(before);
});

async function reservedSingleton() {
  const sources = ["codex-pr", "delegated-agent"];
  const fixture = await candidate(sources, false);
  const pending = (await readSubmissionBoundaryVersioned(fixture.root, name)).boundary;
  if (pending === null || pending.reservation !== null) throw new Error("Expected a boundary with no reservation");
  expect(await fixture.prePublication()).toMatchObject({ exitCode: 0, envelope: {
    locus: "candidate-publish-ready", reservation: { sources, target: { kind: "pinned-head" } },
  } });
  await fixture.git("commit", "-m", "Record hosted reservation");
  const reserved = await readSubmissionBoundaryVersioned(fixture.root, name);
  if (reserved.boundary === null || reserved.boundary.reservation === null) {
    throw new Error("Expected a stored hosted reservation");
  }
  await fixture.setSources([]);
  return { ...fixture, pending, reserved: reserved.boundary };
}

it("prepares a singleton holding a hosted reservation when review is off", async () => {
  const fixture = await reservedSingleton();
  const prepared = ready(await fixture.prepare());
  await expectOnePass(fixture, prepared.payload.operationId);
});

it("prepares a singleton whose matching reservation appears between the unlocked and locked reads", async () => {
  const fixture = await reservedSingleton();
  const { version } = await readSubmissionBoundaryVersioned(fixture.root, name);
  await writeSubmissionBoundary(fixture.root, fixture.pending, version);
  await fixture.git("commit", "-am", "Restore unreserved review boundary");
  const observed: boolean[] = [];
  const prepared = ready(await fixture.prepare({ configure: dependencies => {
    const readReservation = dependencies.readReservedWorkUnitObligation;
    dependencies.readReservedWorkUnitObligation = async (...args) => {
      const projection = await readReservation(...args);
      observed.push(projection !== undefined);
      return projection;
    };
    const confirmTarget = dependencies.confirmTarget;
    dependencies.confirmTarget = async target => {
      const confirmation = await confirmTarget(target);
      const current = await readSubmissionBoundaryVersioned(fixture.root, name);
      await writeSubmissionBoundary(fixture.root, fixture.reserved, current.version);
      return confirmation;
    };
  } }));
  expect(observed).toEqual([false, true]);
  await expectOnePass(fixture, prepared.payload.operationId);
});

/** Native hosted defaults retain their selected owner through the produced await action. */
import { approveDispositionState } from "../../../src/scripts/review-gate/core/dispositions.js";
import { createReviewCompositionContext } from "../../../src/scripts/review-gate/runtime/composition-context.js";
import { createReviewEvidencePort } from "../../../src/lib/store/kinds/review/evidence/access.js";
import { scriptRawGitExec } from "../../helpers/git-exec-fake.js";
import { withReviewReport } from "../../fixtures/review-report-input.js";
import { HostedAwaitPrintedResultSchema, HostedRequestCommandResultSchema } from "../../../src/scripts/review-gate/hosted/hosted-continuations.js";
import { appendFile, unlink } from "node:fs/promises";
import { join } from "node:path";
import { beforeEach, expect, it, onTestFinished, vi } from "vitest";
import { handleReviewHostedRequest, handleReviewHostedAwait, handleReviewRespond, handleReviewHostedSettle, handleReviewResolve, handleReviewPrePublication } from "../../../src/handlers/review.js";
import { createCandidateAttestation, createCandidateSubjectSnapshot } from "../../../src/lib/work-unit/candidate-attestation.js";
import { IntegrationBoundaryLocusV2Schema } from "../../../src/scripts/review-gate/policy/integration-boundary-locus-v2.js";
import { createSingletonStandardReviewReservation, createStandardReviewReservation } from "../../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { recordReferences, type OwnerIdentity } from "../../../src/lib/store/identity.js";
import { deriveReviewReadinessBinding } from "../../../src/lib/store/kinds/review/integration-boundary/readiness.js";
import type { Store } from "../../../src/lib/store/contract.js";
import { createDefaultStorePorts } from "../../../src/lib/store/default-ports.js";
import { lifecycleSuccess } from "../../helpers/store/lifecycle-harness.js";
import { createProjectIdentityReader } from "../../../src/lib/store/project-identity.js";
import { TransientIdentityRecordSchema } from "../../../src/lib/errand/identity-record.js";
import { createReviewHarness } from "../../helpers/store/review-harness.js";
import { createReviewCheckout, reviewBaseTipScript } from "../../helpers/store/review-checkout.js";
import { seedHostedReviewLaunch } from "../../helpers/store/review-launch.js";
import { recordOlderHostedAdmission } from "../../helpers/store/hosted-admission.js";
import { deriveLocalReviewTarget } from "../../../src/scripts/review-gate/hosts/local/repository-target.js";
import { singletonPublicationLineage } from "../../../src/scripts/review-gate/runtime/singleton-publication.js";
import { createHostedHandleFixture } from "../../fixtures/hosted-review.js";
import { resolveReviewRouting } from "../../../src/scripts/review-gate/policy/routing.js";
import { projectStandardReviewObligation } from "../../../src/scripts/review-gate/policy/standard-review-projection.js";
import { resolveReviewPolicy, ReviewPolicyCommandRequestSchema, projectReviewPolicyAttempt } from "../../../src/scripts/review-gate/policy/review-policy-driver.js";
import { withReviewNextPassContext } from "../../fixtures/review-next-pass.js";
import { HostedRequestEnvelopeSchema, hostedLaneAttemptId } from "../../../src/scripts/review-gate/hosted/request.js";
import { createReviewDecisionPort } from "../../../src/lib/store/kinds/review/decision/access.js";
import { reviewDecisionKey } from "../../../src/lib/store/kinds/review/decision/key.js";
import { canonicalDigest } from "../../../src/lib/kernel/index.js";
import type { HostedProcessRunner } from "../../../src/scripts/review-gate/hosted/gh-process.js";
import { RepositoryGitCommonStatePublisher } from "../../../src/lib/git-common-state.js";
import { HostedRequestOwnerIndex } from "../../../src/scripts/review-gate/hosts/local/hosted-request-owner-index.js";
import { bindReviewSourceReference, parseReviewSourceReference } from "../../../src/scripts/review-gate/core/review-source-reference.js";
import { bindNativeReviewOperationReference, parseNativeReviewOperationReference } from "../../../src/scripts/review-gate/core/review-operation-reference.js";

import { ArchiveQuarterSchema, SlugSchema } from "../../../src/lib/kernel/index.js";
import { nativeListingRefusal } from "../../fixtures/native-refusal.js";
import { resolveWorktreeMarkerPath } from "../../../src/lib/git/worktree-marker.js";
import { inRepoStore } from "../../helpers/store/in-repo-ports.js";
import { printedRespond } from "../../helpers/printed-respond.js";

// The locus probe runs as itself unless a case makes one call meet a store refusal from another checkout's records.
const mocks = vi.hoisted(() => ({
  runDerivedLocusStateProbe: vi.fn<typeof import("../../../src/handlers/derived-locus-state-probe.js").runDerivedLocusStateProbe>(),
}));
vi.mock("../../../src/handlers/derived-locus-state-probe.js", async importOriginal => ({
  ...await importOriginal<typeof import("../../../src/handlers/derived-locus-state-probe.js")>(),
  runDerivedLocusStateProbe: mocks.runDerivedLocusStateProbe }));

/** Restore the shipped locus probe before each case. */
async function resetMockDefaults(): Promise<void> {
  const actual = await vi.importActual<typeof import("../../../src/handlers/derived-locus-state-probe.js")>(
    "../../../src/handlers/derived-locus-state-probe.js");
  mocks.runDerivedLocusStateProbe.mockImplementation(actual.runDerivedLocusStateProbe);
}

beforeEach(async () => {
  vi.resetAllMocks();
  await resetMockDefaults();
});

const projectId = "123e4567-e89b-42d3-a456-426614174099";
const head = "a".repeat(40), base = "b".repeat(40), branch = "chore/repair";

async function fixture(workUnit = false, findings = false, threaded = false, olderBoundary = false) {
  const h = createReviewHarness();
  const projectRecord = await h.seedProject(projectId);
  const record = TransientIdentityRecordSchema.parse({ version: 3, kind: "errand", purpose: "errand", slug: "repair",
    claimId: "1".repeat(32), intent: "Repair one issue", owner: "test-user", origin: "description", originEntry: null,
    branch, state: "open", savedHead: null, changeRequest: null,
    createdAt: "2026-10-19T12:00:00Z", updatedAt: "2026-10-19T12:00:00Z" });
  if (record.kind !== "errand") throw new Error("Expected ordinary Errand");
  const primary = workUnit ? await h.seedMeta("example", { branch: null, design: ["spec-example.md"], taskList: "tasks-example.md" }, { kind: "active" }, {
    branches: [{ repository: projectId, ref: branch, linkedAs: "adopted", excluded: [] }],
  }) : await h.seedErrand(record);
  const checkout = await createReviewCheckout(h, { script: [
    ...reviewBaseTipScript(base, [head]),
    { match: ["fetch", "--no-tags", "origin", "+refs/heads/main:refs/remotes/origin/main"], responses: [{ stdout: "" }] },
    { match: ["rev-parse", "HEAD"], responses: [{ stdout: head }] },
    { match: ["rev-parse", "--verify", "HEAD^{commit}"], responses: [{ stdout: head }] },
    { match: ["for-each-ref", "--format=%(objectname)", "refs/remotes/origin/main"], responses: [{ stdout: base }] },
    { match: ["merge-base", "--all", head, base], responses: [{ stdout: base }] },
    { match: ["merge-base", "--all", "refs/heads/main", head], responses: [{ stdout: base }] },
    { match: ["diff", "--cached", "--name-only", "--no-renames", "-z", base, "--"], responses: [{ stdout: "" }] },
    { match: ["diff", "--name-only", "--no-renames", "-z", base, head, "--"], responses: [{ stdout: "" }] },
    { match: ["rev-list", `${base}..${head}`], responses: [{ stdout: head }] },
    { match: ["status", "--porcelain=v2", "--untracked-files=normal"], responses: [{ stdout: "" }] },
    { match: ["check-ref-format", "refs/heads/main"], responses: [{ stdout: "" }] },
    { match: ["config", "--get", "remote.origin.url"], responses: [{ stdout: "https://github.com/owner/repository.git" }] },
    { match: ["check-ref-format", "--branch", branch], responses: [{ stdout: "" }] },
    { match: ["rev-parse", "--verify", `refs/heads/${branch}^{commit}`], responses: [{ stdout: head }] },
    { match: ["ls-remote", "--heads", "origin", `refs/heads/${branch}`], responses: [{ stdout: `${head}\trefs/heads/${branch}` }] },
    { command: "gh", match: { prefix: ["pr", "list", "--repo", "owner/repository", "--state", "all"] }, responses: [{
      stdout: JSON.stringify([{ number: 42, url: "https://example.test/pull/42", state: "OPEN", baseRefName: "main",
        headRefName: branch, headRefOid: head }]),
    }] },
    { match: ["rev-parse", "--show-object-format"], responses: [{ stdout: "sha1" }] },
    { match: ["rev-parse", "HEAD"], responses: [{ stdout: head }] },
    { match: ["rev-parse", "--verify", "HEAD"], responses: [{ stdout: head }] },
    { match: ["rev-parse", "--verify", "refs/heads/main"], responses: [{ stdout: base }] },
    ...[head, base].flatMap(revision => [
      { match: ["rev-parse", "--verify", revision], responses: [{ stdout: revision }] },
      { match: ["cat-file", "-t", revision], responses: [{ stdout: "commit" }] },
    ]),
    { match: ["merge-base", "--all", base, head], responses: [{ stdout: base }] },
    { match: ["rev-parse", `${base}^{tree}`], responses: [{ stdout: "c".repeat(40) }] },
    { match: ["rev-parse", `${head}^{tree}`], responses: [{ stdout: "d".repeat(40) }] },
  ] });
  onTestFinished(checkout.cleanup);
  await appendFile(join(checkout.cwd, ".arc", "system", "arc-config.yml"), "review.standard_sources: [codex-pr]\n");
  await checkout.occupy(branch, workUnit ? { kind: "work-unit", name: "example" }
    : { kind: "errand", slug: record.slug, claimId: record.claimId });
  const target = { repository: "owner/repository", pullRequest: 42, headSha: head };
  const routing = resolveReviewRouting({ schemaVersion: 1, changeSetState: "known", contentKind: "code-bearing",
    reviewRisk: "sensitive", changeDeterminacy: "ordinary", ownership: "self", surfaceAuthority: "ordinary",
    assurance: { workContext: "errand", workClass: "none" }, activity: { selfReview: true } });
  const policyRequest = withReviewNextPassContext({ schemaVersion: 1, target, lane: "standard",
    standardReview: projectStandardReviewObligation(routing.decision), sources: ["codex-pr"], completedPasses: 0,
    maxPasses: 2, attempts: [], errandVehicle: true, invocation: { mode: "force", sourceId: "codex-pr" } });
  const policy = resolveReviewPolicy(policyRequest);
  if (policy.state !== "ready" || policy.nextAction !== "hosted-request") throw new Error(JSON.stringify(policy));
  if (workUnit && !olderBoundary) {
    const owner = primary.reference.owner;
    if (owner.type !== "work-item" || owner.uid === undefined) throw new Error("Expected a design-unit generation");
    await h.seed(recordReferences["work-item/spec"](owner), "# Design\n");
    await h.seed(recordReferences["work-item/task-list"](owner), "# Task List\n\n## Success Criteria\n");
    const readiness = deriveReviewReadinessBinding({ singletonFacts: [], inFlight: [],
      subjectOwner: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: owner.uid } });
    if (readiness.status !== "complete") throw new Error(readiness.condition);
    const reservation = createSingletonStandardReviewReservation({ ownerUid: owner.uid, headSha: head,
      repository: target.repository, sourceId: "codex-pr", sources: ["codex-pr"], obligation: projectStandardReviewObligation(routing.decision) });
    await h.seed(recordReferences["review/integration-boundary"](owner), JSON.stringify({ schemaVersion: 3,
      mode: "integration-boundary", workUnit: owner.name, headSha: head, ownerUid: owner.uid,
      locus: "publication-claimed", readinessBinding: readiness.digest, reservation,
      nextAction: { kind: "continue-publication", command: `git push origin ${branch}`, interactionText: "Continue publication." } }));
  } else if (workUnit) {
    const subject = createCandidateSubjectSnapshot([]);
    const candidate = { schemaVersion: 1 as const, semanticsVersion: "candidate-attestation/v1" as const, subject,
      attestation: createCandidateAttestation({ workUnit: "example", subject, baseRevision: head, attestedBy: "test-user",
        attestedAt: "2026-10-19T12:00:00Z", verificationEvidenceRef: "verified" }), transitions: [], lineageAttestations: [] };
    await h.seedCandidate(primary.reference.owner, candidate);
    const reservation = createStandardReviewReservation({ candidateId: candidate.attestation.candidateId,
      sourceId: "codex-pr", sources: ["codex-pr"], repository: target.repository, headSha: head,
      obligation: projectStandardReviewObligation(routing.decision) });
    await h.seedBoundary(primary.reference.owner, IntegrationBoundaryLocusV2Schema.parse({ schemaVersion: 2,
      mode: "integration-boundary", workUnit: "example", candidateId: candidate.attestation.candidateId,
      candidateSubjectDigest: subject.subjectDigest, locus: "hosted-review-pending", reservation,
      nextAction: { kind: "continue-pre-publication-review", command: "arc review pre-publication example",
        interactionText: "Continue review." } }));
  }
  const request = HostedRequestEnvelopeSchema.parse(workUnit
    ? { schemaVersion: 1, target, provider: "codex-pr", coverage: "complete" } : policy.action);
  let complete = false, resolved = false, requestNumber = 0;
  let reply: string | null = null, checkReads = 0;
  const hostedRunner: HostedProcessRunner = { run: async args => {
    const endpoint = args[1];
    let value: unknown;
    // the required checks' first read names the repository, which this host does not serve
    if (args[0] === "repo") checkReads += 1;
    if (args[0] !== "api") throw new Error(`Unexpected hosted command: ${args.join(" ")}`);
    if (endpoint === "user") value = { id: 123 };
    else if (endpoint === "repos/owner/repository/pulls/42") value = { number: 42, state: "open", merged: false, draft: false,
      head: { ref: branch, sha: head, repo: { full_name: target.repository } },
      base: { ref: "main", sha: base, repo: { full_name: target.repository } } };
    else if (endpoint === "repos/owner/repository/issues/42/comments" && args.includes("POST")) value = {
      node_id: `request-comment-${++requestNumber}`, html_url: "https://example.test/request", user: { id: 123 }, body: "@codex review",
      created_at: "2026-10-19T12:00:00Z", updated_at: "2026-10-19T12:00:00Z" };
    else if (endpoint?.startsWith("repos/owner/repository/issues/42/comments?")) value = [complete ? [{
      node_id: "clean-comment", html_url: "https://example.test/clean", user: { id: 199175422 },
      performed_via_github_app: { id: 1144995 }, body: `Codex Review: didn't find any major issues\nReviewed commit: ${head}`,
      created_at: "2026-10-19T12:01:00Z", updated_at: "2026-10-19T12:01:00Z",
    }] : []];
    else if (endpoint?.startsWith("repos/owner/repository/pulls/42/reviews?")) value = [complete && findings ? [{
      node_id: "finding-review", html_url: "https://example.test/review", user: { id: 199175422 }, state: "COMMENTED",
      commit_id: head, submitted_at: "2026-10-19T12:01:00Z", body: threaded ? "" : `<!-- codex-code-review-finding:v1 -->
### 💡 Codex Review
https://github.com/owner/repository/blob/${head}/src/example.ts#L7
**<sub><sub>![P1 Badge](https://img.shields.io/badge/P1-yellow?style=flat)</sub></sub> Preserve target facts**
Reclassify the changed target before continuing.`,
    }] : []];
    else if (endpoint === "repos/owner/repository/pulls/42/comments/123/replies") {
      reply = args.find(arg => arg.startsWith("body="))?.slice(5) ?? null;
      value = { id: 456 };
    } else if (endpoint?.startsWith("repos/owner/repository/pulls/42/comments?")) value = [reply === null ? [] : [
      { id: 456, in_reply_to_id: 123, user: { id: 123 }, body: reply },
    ]];
    else if (endpoint === "graphql" && args.some(arg => arg.includes("resolveReviewThread"))) {
      resolved = true;
      value = { data: { resolveReviewThread: { thread: { id: "finding-thread", isResolved: true } } } };
    } else if (endpoint === "graphql") value = { data: { repository: { pullRequest: {
      reviewThreads: { nodes: complete && findings && threaded ? [{ id: "finding-thread", isResolved: resolved,
        comments: { nodes: [{ fullDatabaseId: 123, pullRequestReview: { id: "finding-review" }, replyTo: null,
          author: { databaseId: 199175422 }, body: "[P1] Preserve target facts", path: "src/example.ts", line: 7,
          url: "https://example.test/thread/123", commit: { oid: head } }],
        pageInfo: { hasNextPage: false, endCursor: null } } }] : [],
        pageInfo: { hasNextPage: false, endCursor: null } },
    } } } };
    else throw new Error(`Unexpected hosted command: ${args.join(" ")}`);
    return { stdout: JSON.stringify(value), stderr: "" };
  } };
  const invoke = async (handler: typeof handleReviewHostedRequest | typeof handleReviewHostedAwait | typeof handleReviewHostedSettle, input: unknown,
    bound: { workItem?: OwnerIdentity; store?: Store } = {}) => {
    let output = "";
    const invocation = { ...checkout, ...bound, cwd: checkout.cwd, hostedRunner,
      projectId: createProjectIdentityReader(checkout.store) };
    await handler("-", { readText: async () => JSON.stringify(input), write: text => { output += text; }, setExitCode: () => {} },
      undefined, invocation);
    return JSON.parse(output) as unknown;
  };
  const publisher = new RepositoryGitCommonStatePublisher(checkout.exec, checkout.cwd);
  const index = new HostedRequestOwnerIndex(publisher);
  return { ...checkout, primary, request, policyRequest, record, publisher, index, complete: () => { complete = true; },
    pending: async () => {
      let output = "";
      await handleReviewPrePublication("example", { selfReview: "settled" }, { resolveRoot: () => checkout.cwd,
        write: text => { output += text; }, setExitCode: () => {} }, undefined, checkout);
      return JSON.parse(output) as { error: { code: string; message: string } };
    },
    removeProject: async () => { lifecycleSuccess(await h.store.write({ action: "remove", reference: projectRecord.reference,
      expected: projectRecord.version, provenance: { verb: "remove", lifecycleAction: "remove" } })); },
    respond: async (input: unknown, bound: { workItem?: OwnerIdentity; store?: Store } = {}) => {
      let output = "";
      await handleReviewRespond("-", { resolveRoot: () => checkout.cwd, readText: async () => JSON.stringify(input),
        write: text => { output += text; }, setExitCode: () => {} }, undefined,
      { ...checkout, ...bound, rawGit: scriptRawGitExec([{ match: ["diff", "--numstat", "-z", "-M", "-C", "--find-copies-harder", `${base}..${head}`, "--"],
        responses: [{ stdout: Buffer.from("1\t0\tsrc/example.ts\0") }] }]).exec, projectId: createProjectIdentityReader(checkout.store) });
      return JSON.parse(output) as unknown;
    },
    run: (bound?: { workItem?: OwnerIdentity }) => invoke(handleReviewHostedRequest, request, bound),
    runRequest: (input: unknown, bound?: { workItem?: OwnerIdentity }) => invoke(handleReviewHostedRequest, input, bound),
    dispatchedRequests: () => requestNumber,
    checkReads: () => checkReads,
    settle: (input: unknown, bound?: { workItem?: OwnerIdentity; store?: Store }) => invoke(handleReviewHostedSettle, input, bound),
    awaitResult: (input: unknown, bound?: { workItem?: OwnerIdentity; store?: Store }) => invoke(handleReviewHostedAwait, input, bound) };
}


async function startOlderSingletonRequest(h: Awaited<ReturnType<typeof fixture>>) {
  const workItem = h.primary.reference.owner;
  if (workItem.type !== "work-item" || workItem.uid === undefined) throw new Error("Expected a design-unit generation");
  const reviewTarget = await deriveLocalReviewTarget({ ...h, baseRef: "main", observedBaseTipSha: base, repositoryId: projectId });
  const { admission: { requirement, lineage } } = createHostedHandleFixture({
    repositoryId: projectId, reviewTarget, target: h.request.target, provider: h.request.provider,
    lineage: singletonPublicationLineage(workItem.uid, head), standardReview: h.policyRequest.standardReview,
  });
  const { family } = createReviewCompositionContext({ ...h, workItem });
  await recordOlderHostedAdmission(family.ports.inFlight, h.index, workItem, {
    repositoryId: projectId, request: h.request, lineage, reviewTarget, requirement, actorIdentity: "123",
    now: "2026-10-19T12:00:00Z",
  });
  return h.run();
}

it("directs an older singleton hosted request to pre-publication before dispatch", async () => {
  const h = await fixture(true, false, false, true);
  const read = h.store.read.bind(h.store);
  h.store.read = input => {
    if (input.reference.kind === "review/candidate") throw new Error("Unexpected Candidate read");
    return read(input);
  };
  expect(await h.run()).toMatchObject({ error: { code: "invalid-input" },
    remedy: { argv: ["arc", "review", "pre-publication", "example"] } });
  expect(h.dispatchedRequests()).toBe(0);
});

it("continues a hosted request using the exact native await input emitted by pre-publication", async () => {
  const h = await fixture(true);
  const requested = HostedRequestCommandResultSchema.parse(await h.run());
  if (requested.state !== "requested") throw new Error(JSON.stringify(requested));
  const pending = await h.pending();
  expect(pending, JSON.stringify(pending)).toMatchObject({ error: { code: "review-in-progress" } });
  const emitted: unknown = JSON.parse(pending.error.message.split("Exact stdin request: ")[1]!.slice(0, -1));
  expect(emitted).toMatchObject({ schemaVersion: 1, handle: requested.handle, operationRef: requested.operationRef });
  h.complete();
  expect(await h.awaitResult(emitted)).toMatchObject({ state: "clean", nextAction: "complete", operationRef: requested.operationRef });
  expect(await h.pending()).not.toMatchObject({ error: { code: "review-in-progress" } });
});

it("waits up to the hosted limits for an over-limit await and names them outside the sealed result", async () => {
  const h = await fixture(true);
  const requested = HostedRequestCommandResultSchema.parse(await h.run());
  if (requested.state !== "requested") throw new Error(JSON.stringify(requested));
  h.complete();
  const limited = await h.awaitResult({ ...requested.action, timeoutSeconds: 2_700, initialPollIntervalSeconds: 90 });
  expect(limited, JSON.stringify(limited)).toMatchObject({ state: "clean", nextAction: "complete", diagnostics: [
    { code: "await-timing-limited", message: expect.stringContaining("timeoutSeconds is above the 30-minute limit") },
    { code: "await-timing-limited", message: expect.stringContaining("initialPollIntervalSeconds is above the 60-second limit") },
  ] });
  const replayed = await h.awaitResult(requested.action);
  expect(replayed).toMatchObject({ state: "clean", hostedResultId: (limited as { hostedResultId: string }).hostedResultId });
  expect(replayed).not.toHaveProperty("diagnostics");
});

it.each([false, true])("checks the fresh hosted owner before grants or dispatch (work unit: %s)", async workUnit => {
  const h = await fixture(workUnit), foreign = await h.seedMeta("elsewhere");
  const request = { ...h.request, ceilingOverride: { target: h.request.target, lane: "standard" as const,
    exhaustedPassCount: 0, nextPass: 1 } };
  const own = createReviewCompositionContext({ ...h, workItem: h.primary.reference.owner }).family.ports.inFlight;
  const other = createReviewCompositionContext({ ...h, workItem: foreign.reference.owner }).family.ports.inFlight;
  const before = [await own.readOperationSnapshot(), await other.readOperationSnapshot()];
  const version = lifecycleSuccess(await h.store.version());
  expect(await h.runRequest(request, { workItem: foreign.reference.owner })).toMatchObject({ error: { code: "invalid-input" } });
  expect(lifecycleSuccess(await h.store.version())).toBe(version);
  expect([await own.readOperationSnapshot(), await other.readOperationSnapshot()]).toEqual(before);
  expect(await h.index.read(projectId, request)).toBeNull();
  expect(h.dispatchedRequests()).toBe(0);
  const raw = await h.run({ workItem: h.primary.reference.owner });
  expect(raw, JSON.stringify(raw)).toMatchObject({ state: "requested" });
  expect(h.dispatchedRequests()).toBe(1);
  expect(await createReviewDecisionPort(h.store, foreign.reference.owner).list()).toMatchObject({ status: "complete", records: [] });
  expect(await createReviewDecisionPort(h.store, h.primary.reference.owner).list())
    .toMatchObject({ status: "complete", records: [] });
});

it.each([false, true])("normalizes a retained former name on fresh hosted admission (work unit: %s)", async workUnit => {
  const h = await fixture(workUnit), selected = h.primary.reference.owner;
  const raw = await h.run({ workItem: { ...selected, name: SlugSchema.parse("former-name") } });
  const requested = HostedRequestCommandResultSchema.parse(raw);
  if (requested.state !== "requested" || requested.operationRef === undefined) throw new Error(JSON.stringify(raw));
  expect(parseNativeReviewOperationReference(requested.operationRef).workItem).toEqual(selected);
});

async function completedHostedPass(workUnit = false, retainLaunch = false) {
  const h = await fixture(workUnit);
  const requested = HostedRequestCommandResultSchema.parse(workUnit ? await startOlderSingletonRequest(h) : await h.run());
  if (requested.state !== "requested") throw new Error(JSON.stringify(requested));
  h.complete();
  expect(await h.awaitResult(requested.action)).toMatchObject({ state: "clean" });
  if (retainLaunch) await seedHostedReviewLaunch(h.store, h.primary.reference.owner, requested.handle.admission, "2026-10-19T12:00:00Z");
  const additionalPassAuthorization = { target: h.request.target, lane: "standard" as const,
    precedingProducerId: hostedLaneAttemptId(requested.handle), completedPasses: 1, nextPass: 2 };
  return { ...h, additionalPassAuthorization };
}

it("refuses a completed indexed owner's fresh pass after slug reuse and admits it after selected-owner repair", async () => {
  const h = await completedHostedPass(true, true), store = h.store;
  lifecycleSuccess(await store.write({ action: "put", reference: h.primary.reference, expected: h.primary.version,
    content: h.primary.content, placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") },
    provenance: { verb: "archive", lifecycleAction: "archive" } }));
  const replacement = await h.seedMeta("example", { branch: null }, { kind: "active" }, {
    branches: [{ repository: projectId, ref: branch, linkedAs: "adopted", excluded: [] }],
  });
  const decisions = async (owner: OwnerIdentity) => {
    const result = await createReviewDecisionPort(store, owner).list();
    if (result.status !== "complete") throw new Error(result.reason);
    return result.records;
  };
  const request = { ...h.request, additionalPassAuthorization: h.additionalPassAuthorization };
  const snapshot = { version: lifecycleSuccess(await store.version()), index: await h.index.read(projectId, h.request),
    dispatches: h.dispatchedRequests() };
  expect(await h.runRequest(request)).toMatchObject({ error: { code: "invalid-input" } });
  expect(lifecycleSuccess(await store.version())).toBe(snapshot.version);
  expect(await decisions(h.primary.reference.owner)).toEqual([]);
  expect(await decisions(replacement.reference.owner)).toEqual([]);
  expect(await h.index.read(projectId, h.request)).toEqual(snapshot.index);
  expect(h.dispatchedRequests()).toBe(snapshot.dispatches);
  lifecycleSuccess(await store.write({ action: "put", reference: replacement.reference, expected: replacement.version,
    content: replacement.content, placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") },
    provenance: { verb: "archive", lifecycleAction: "archive" } }));
  const original = lifecycleSuccess(await store.read({ reference: h.primary.reference }));
  lifecycleSuccess(await store.write({ action: "put", reference: original.reference, expected: original.version,
    content: original.content, placement: { kind: "active" }, provenance: { verb: "restore", lifecycleAction: "edit" } }));
  expect(await h.runRequest(request)).toMatchObject({ state: "requested", handle: { admission: { logicalPass: 2 } } });
  expect(await decisions(h.primary.reference.owner)).toHaveLength(1);
  expect(await decisions(replacement.reference.owner)).toEqual([]);
});

it("normalizes a former-name locator before a completed index admits the same owner's next pass", async () => {
  const h = await completedHostedPass(true, true);
  const raw = HostedRequestCommandResultSchema.parse(await h.runRequest({ ...h.request,
    additionalPassAuthorization: h.additionalPassAuthorization },
  { workItem: { ...h.primary.reference.owner, name: SlugSchema.parse("former-example") } }));
  expect(raw.state).toBe("requested");
  if (raw.state !== "requested" || raw.operationRef === undefined) throw new Error(JSON.stringify(raw));
  expect(parseNativeReviewOperationReference(raw.operationRef).workItem).toEqual(h.primary.reference.owner);
});

it("records a hosted additional grant with the active identity and relays its reference for a partial Errand", async () => {
  const h = await completedHostedPass();
  const request = { ...h.request, additionalPassAuthorization: h.additionalPassAuthorization };
  const raw = await h.runRequest(request, { workItem: h.primary.reference.owner });
  expect(raw, JSON.stringify(raw)).toMatchObject({ state: "requested", handle: { admission: { logicalPass: 2, actorIdentity: "123" } } });
  const decisions = await createReviewDecisionPort(h.store, h.primary.reference.owner).list();
  if (decisions.status !== "complete") throw new Error(decisions.reason);
  expect(decisions.records).toHaveLength(1);
  const decision = decisions.records[0]!;
  expect(decision.value).toMatchObject({ decidedBy: "test-user", lane: "standard", subject: { headSha: head },
    choice: { kind: "extra-pass", passCount: 1, precondition: { kind: "additional",
      precedingProducerId: h.additionalPassAuthorization.precedingProducerId,
      targetBinding: { kind: "policy-target", repository: "owner/repository", pullRequest: 42 } } } });
  const version = lifecycleSuccess(await h.store.version());
  expect(await h.runRequest({ ...request, additionalPassAuthorization: { ...request.additionalPassAuthorization,
    decisionKey: reviewDecisionKey(decision.value) } })).toEqual(raw);
  expect(lifecycleSuccess(await h.store.version())).toBe(version);
});

it("refuses a singleton hosted request carrying an additional grant from an older producer", async () => {
  const h = await completedHostedPass(true);
  const version = lifecycleSuccess(await h.store.version());
  const raw = await h.runRequest({ ...h.request,
    additionalPassAuthorization: { ...h.additionalPassAuthorization, completedPasses: 0 } });
  expect(raw, JSON.stringify(raw)).toMatchObject({ error: { message: expect.stringContaining("older review") },
    remedy: { text: expect.stringContaining("fresh review") } });
  expect(lifecycleSuccess(await h.store.version())).toBe(version);
});

it("refuses a missing hosted grant reference before fresh capacity and accepts its repaired judgment", async () => {
  const h = await completedHostedPass();
  const request = { ...h.request, additionalPassAuthorization: { ...h.additionalPassAuthorization,
    decisionKey: canonicalDigest({ missing: true }) } };
  expect(await h.runRequest(request)).toMatchObject({ error: { code: "invalid-input" } });
  expect(await h.runRequest({ ...h.request, additionalPassAuthorization: h.additionalPassAuthorization }))
    .toMatchObject({ state: "requested", handle: { admission: { logicalPass: 2 } } });
});

it("retains the stored Errand owner from hosted request through its actual await action", async () => {
  const h = await fixture();
  const raw = await h.run();
  expect(raw, JSON.stringify(raw)).toMatchObject({ state: "requested", nextAction: "await" });
  const requested = HostedRequestCommandResultSchema.parse(raw);
  if (requested.state !== "requested" || requested.operationRef === undefined) throw new Error(JSON.stringify(requested));
  expect(requested.action.operationRef).toBe(requested.operationRef);
  expect(parseNativeReviewOperationReference(requested.operationRef)).toEqual({ repositoryId: projectId,
    operationId: requested.handle.admission.admissionId, workItem: h.primary.reference.owner });
  const index = new HostedRequestOwnerIndex(new RepositoryGitCommonStatePublisher(h.exec, h.cwd));
  expect(await index.read(projectId, h.request)).toMatchObject({ workItem: h.primary.reference.owner });
  h.complete();
  expect(await h.awaitResult(requested.action)).toMatchObject({ state: "clean", nextAction: "complete",
    operationRef: requested.operationRef });
});

it.each(["missing", "foreign-project", "bound-owner", "pending-owner", "malformed", "wrong-id"] as const)(
  "refuses a %s hosted await reference and succeeds after correction", async invalid => {
    const h = await fixture();
    const requested = HostedRequestCommandResultSchema.parse(await h.run());
    if (requested.state !== "requested" || requested.operationRef === undefined) throw new Error(JSON.stringify(requested));
    const reference = parseNativeReviewOperationReference(requested.operationRef);
    const other = await h.seedMeta("other");
    const operationRef = invalid === "missing" ? undefined : invalid === "malformed" ? "arc-review-operation:v1:broken"
      : bindNativeReviewOperationReference({ ...reference,
        repositoryId: invalid === "foreign-project" ? "another-project" : reference.repositoryId,
        operationId: invalid === "wrong-id" ? "another-operation" : reference.operationId,
        workItem: invalid === "pending-owner" ? other.reference.owner : reference.workItem });
    h.complete();
    const saved = await h.publisher.snapshot({ root: "review-gate", namespace: "in-flight" });
    if (invalid === "bound-owner") {
      for (const entry of saved) if (entry.kind === "file") await h.publisher.update(
        { root: "review-gate", namespace: "in-flight" }, entry.name, () => ({ kind: "delete", result: undefined }));
    }
    const before = await h.publisher.snapshot({ root: "review-gate", namespace: "in-flight" });
    expect(await h.awaitResult({ ...requested.action, operationRef },
      { workItem: invalid === "bound-owner" ? other.reference.owner : undefined })).toMatchObject({ error: invalid === "pending-owner"
        ? { message: "hosted acknowledged request is unavailable" }
        : { code: "invalid-input", message: expect.stringContaining(invalid === "malformed" || invalid === "wrong-id"
          ? "omit `operationRef`, or resubmit the one arc review hosted request emitted" : "matching reference") } });
    expect(await h.publisher.snapshot({ root: "review-gate", namespace: "in-flight" })).toEqual(before);
    if (invalid === "bound-owner") {
      for (const entry of saved) if (entry.kind === "file") await h.publisher.update(
        { root: "review-gate", namespace: "in-flight" }, entry.name,
        () => ({ kind: "write", content: entry.content, result: undefined }));
    }
    expect(await h.awaitResult(requested.action)).toMatchObject({ state: "clean", nextAction: "complete",
      operationRef: requested.operationRef });
  });

it("rejects native hosted locators at a repository root", async () => {
  const h = await fixture();
  const requested = HostedRequestCommandResultSchema.parse(await h.run());
  if (requested.state !== "requested") throw new Error(JSON.stringify(requested));
  const store = inRepoStore(createDefaultStorePorts({ checkoutRoot: h.cwd, exec: h.exec }));
  expect(await h.awaitResult(requested.action, { store })).toMatchObject({ error: {
    code: "invalid-input", message: expect.stringContaining("omit `operationRef`"),
  } });
});

it("retains a bound internal hosted owner without an input locator and publishes its locator", async () => {
  const h = await fixture();
  const requested = HostedRequestCommandResultSchema.parse(await h.run());
  if (requested.state !== "requested") throw new Error(JSON.stringify(requested));
  h.complete();
  expect(await h.awaitResult({ schemaVersion: 1, handle: requested.handle }, { workItem: h.primary.reference.owner }))
    .toMatchObject({ state: "clean", operationRef: requested.operationRef });
});

it("names the ways to give a hosted request a vehicle and requests once the checkout has one", async () => {
  const h = await fixture();
  await unlink(resolveWorktreeMarkerPath(h.cwd));
  expect(await h.run()).toMatchObject({ error: { code: "invalid-input", message: expect.stringContaining("delivery member") },
    remedy: { text: expect.stringContaining("arc errand open"), argv: ["arc", "review", "hosted", "request", "-"], stdin: h.request } });
  expect(h.dispatchedRequests()).toBe(0);
  await h.occupy(branch, { kind: "errand", slug: h.record.slug, claimId: h.record.claimId });
  expect(await h.run()).toMatchObject({ state: "requested" });
});

it("preserves hosted project-identity recovery before reference selection", async () => {
  const h = await fixture();
  const requested = HostedRequestCommandResultSchema.parse(await h.run());
  if (requested.state !== "requested") throw new Error(JSON.stringify(requested));
  await h.removeProject();
  const input = { schemaVersion: 1, handle: requested.handle };
  expect(await h.awaitResult(input)).toMatchObject({ error: { code: "project-identity-unavailable" },
    remedy: { argv: ["arc", "review", "hosted", "await", "-"], stdin: input } });
  await h.seedProject(projectId);
  h.complete();
  expect(await h.awaitResult(requested.action)).toMatchObject({ state: "clean", operationRef: requested.operationRef });
});

it("checks the indexed owner during request replay and retries with the matching owner", async () => {
  const h = await fixture();
  const requested = HostedRequestCommandResultSchema.parse(await h.run());
  if (requested.state !== "requested") throw new Error(JSON.stringify(requested));
  const other = await h.seedMeta("other");
  expect(await h.run({ workItem: other.reference.owner })).toMatchObject({ error: {
    code: "invalid-input", message: expect.stringContaining("matching reference"),
  } });
  expect(await h.run()).toEqual(requested);
});

it("refuses another indexed owner and replays after index repair", async () => {
  const h = await fixture();
  const requested = HostedRequestCommandResultSchema.parse(await h.run());
  if (requested.state !== "requested") throw new Error(JSON.stringify(requested));
  const saved = await h.index.read(projectId, h.request);
  if (saved === null) throw new Error("Expected produced owner index");
  const entries = await h.publisher.snapshot({ root: "review-gate", namespace: "identity" });
  const entry = entries.find(item => item.kind === "file" && item.content.includes(saved.fingerprint));
  if (entry?.kind !== "file") throw new Error("Expected produced owner-index bytes");
  const other = await h.seedMeta("other");
  await h.publisher.update({ root: "review-gate", namespace: "identity" }, entry.name,
    () => ({ kind: "write", content: JSON.stringify({ ...saved, workItem: other.reference.owner }), result: undefined }));
  expect(await h.run()).toMatchObject({ state: "ambiguous-delivery", nextAction: "stop" });
  await h.publisher.update({ root: "review-gate", namespace: "identity" }, entry.name,
    () => ({ kind: "write", content: entry.content, result: undefined }));
  expect(await h.run()).toEqual(requested);
});

it("passes over an owner-index entry written before the flip and indexes the request under its native owner", async () => {
  const earlier = await fixture();
  if (HostedRequestCommandResultSchema.parse(await earlier.run()).state !== "requested") throw new Error("Expected a request");
  const saved = await earlier.index.read(projectId, earlier.request);
  if (saved === null) throw new Error("Expected produced owner index");
  const h = await fixture();
  const leftover = { ...saved };
  delete leftover.workItem;
  await h.publisher.update({ root: "review-gate", namespace: "identity" },
    `hosted-request-owner-${saved.fingerprint.slice("sha256:".length)}.json`,
    () => ({ kind: "write", content: JSON.stringify(leftover), result: undefined }));
  expect(await h.index.read(projectId, h.request)).toEqual(leftover);
  const raw = await h.run();
  expect(raw, JSON.stringify(raw)).toMatchObject({ state: "requested" });
  const requested = HostedRequestCommandResultSchema.parse(raw);
  expect(await h.index.read(projectId, h.request)).toMatchObject({ workItem: h.primary.reference.owner });
  expect(await h.run()).toEqual(requested);
});

it("retains a branch-linked Work Unit UID through default hosted continuation after slug reuse", async () => {
  const h = await fixture(true);
  const raw = await startOlderSingletonRequest(h);
  expect(raw, JSON.stringify(raw)).toMatchObject({ state: "requested", nextAction: "await" });
  const requested = HostedRequestCommandResultSchema.parse(raw);
  if (requested.state !== "requested" || requested.operationRef === undefined) throw new Error(JSON.stringify(requested));
  expect(parseNativeReviewOperationReference(requested.operationRef).workItem).toEqual(h.primary.reference.owner);
  lifecycleSuccess(await h.store.write({ action: "put", reference: h.primary.reference, expected: h.primary.version,
    content: h.primary.content, placement: { kind: "completed", quarter: ArchiveQuarterSchema.parse("2026-q4") },
    provenance: { verb: "archive", lifecycleAction: "archive" } }));
  const replacement = await h.seedMeta("example", { branch: null });
  expect(replacement.reference.owner).not.toEqual(h.primary.reference.owner);
  expect(await h.run({ workItem: h.primary.reference.owner })).toEqual(requested);
  h.complete();
  expect(await h.awaitResult(requested.action)).toMatchObject({ state: "clean", operationRef: requested.operationRef });
});

it("publishes a native hosted source reference outside the sealed result identity", async () => {
  const h = await fixture();
  const requested = HostedRequestCommandResultSchema.parse(await h.run());
  if (requested.state !== "requested" || requested.operationRef === undefined) throw new Error(JSON.stringify(requested));
  h.complete();
  const result = HostedAwaitPrintedResultSchema.parse(await h.awaitResult(requested.action));
  if (result.state !== "clean" || result.responseSourceRef === undefined) throw new Error(JSON.stringify(result));
  const snapshot = await createReviewCompositionContext({ ...h, workItem: h.primary.reference.owner }).family.ports.inFlight.readOperationSnapshot();
  if (snapshot.status !== "complete") throw new Error(JSON.stringify(snapshot));
  const lane = snapshot.records.find(({ state }) => state.kind === "lane-progress");
  if (lane?.state.kind !== "lane-progress") throw new Error("Expected actual lane state");
  const attempt = lane.state.attempts.find(item => item.hosted?.admission.admissionId === requested.handle.admission.admissionId);
  if (attempt === undefined) throw new Error("Expected actual acknowledged attempt");
  expect(parseReviewSourceReference(result.responseSourceRef, "hosted", true)).toEqual({ repositoryId: projectId,
    workItem: h.primary.reference.owner, kind: "hosted", operationId: lane.state.operationId, durableRef: attempt.attemptId });
  const replay = await h.awaitResult(requested.action);
  expect(replay).toMatchObject({ responseSourceRef: result.responseSourceRef, hostedResultId: result.hostedResultId });
});

it("reads the waited head's checks again on a replayed sealed result and says they are unavailable", async () => {
  const h = await fixture();
  const requested = HostedRequestCommandResultSchema.parse(await h.run());
  if (requested.state !== "requested") throw new Error(JSON.stringify(requested));
  h.complete();
  const unavailable = { requiredChecks: "unavailable", requiredChecksDetail: expect.stringContaining("repo view"),
    hostReview: { state: "unavailable" } };
  expect(await h.awaitResult(requested.action)).toMatchObject({ state: "clean", ...unavailable });
  const reads = h.checkReads();
  expect(reads).toBeGreaterThan(0);
  const snapshot = await createReviewCompositionContext({ ...h, workItem: h.primary.reference.owner }).family.ports.inFlight
    .readOperationSnapshot();
  if (snapshot.status !== "complete") throw new Error(JSON.stringify(snapshot));
  expect(JSON.stringify(snapshot.records)).not.toContain("requiredChecks");
  expect(await h.awaitResult(requested.action)).toMatchObject({ state: "clean", ...unavailable });
  expect(h.checkReads()).toBeGreaterThan(reads);
});

it("returns a native pending wait's deadline and standing in the action its rerun takes", async () => {
  const h = await fixture();
  const requested = HostedRequestCommandResultSchema.parse(await h.run());
  if (requested.state !== "requested" || requested.operationRef === undefined) throw new Error(JSON.stringify(requested));
  const pending = await h.awaitResult({ ...requested.action, timeoutSeconds: 1, initialPollIntervalSeconds: 1 });
  expect(pending).toMatchObject({ state: "pending", operationRef: requested.operationRef,
    action: { operationRef: requested.operationRef, deadline: expect.any(String) },
    wait: { pullRequest: 42, headSha: requested.handle.target.headSha, rerun: expect.any(String) } });
  const { action, wait } = pending as { action: { deadline: string }; wait: { deadline: string } };
  expect(action.deadline).toBe(wait.deadline);
});

async function hostedProposalFixture(threaded = false) {
  const h = await fixture(false, true, threaded);
  const requested = HostedRequestCommandResultSchema.parse(await h.run());
  if (requested.state !== "requested") throw new Error(JSON.stringify(requested));
  h.complete();
  const raw = await h.awaitResult(requested.action);
  expect(raw, JSON.stringify(raw)).toMatchObject({ state: "findings" });
  const result = HostedAwaitPrintedResultSchema.parse(raw);
  if (result.state !== "findings" || result.responseSourceRef === undefined) throw new Error(JSON.stringify(result));
  const request = withReviewReport({ schemaVersion: 1,
    source: { kind: "hosted", attemptRef: result.responseSourceRef },
    proposal: { proposedVerification: "focused", severityGatingPolicy: { minorGating: "record-only" },
      findings: result.findings.map(finding => ({ findingId: finding.findingId, sourceVerification: "verified", verifiedSeverity: finding.severity,
        verificationRefs: ["source:src/example.ts:7"], disposition: "defer", title: "Preserve target facts",
        issue: "The target changes before continuation.", rationale: "The selected source supports the finding.",
        recommendation: "Retain the target facts.", openQuestions: [] })) } });
  return { ...h, result, sourceReference: result.responseSourceRef, request };
}

it("binds a hosted response proposal from the source emitted by default await", async () => {
  const h = await hostedProposalFixture();
  const response = await h.respond(h.request);
  expect(response, JSON.stringify(response)).toMatchObject({ state: "awaiting-approval", nextAction: "obtain-approval" });
});

it.each(["missing", "foreign-project", "bound-owner", "pending-owner", "malformed", "wrong-kind", "legacy"] as const)(
  "refuses a %s hosted response source and accepts its corrected producer reference", async invalid => {
    const h = await hostedProposalFixture();
    const reference = parseReviewSourceReference(h.sourceReference, "hosted", true);
    if (!("workItem" in reference)) throw new Error("Expected native source");
    const other = await h.seedMeta("other");
    const attemptRef = invalid === "missing" ? undefined : invalid === "malformed" ? "arc-review-source:v2:broken" : invalid === "legacy"
      ? bindReviewSourceReference({ kind: "hosted", operationId: reference.operationId, durableRef: reference.durableRef })
      : bindReviewSourceReference({ ...reference, kind: invalid === "wrong-kind" ? "attested-local" : "hosted",
        repositoryId: invalid === "foreign-project" ? "another-project" : reference.repositoryId,
        workItem: invalid === "pending-owner" ? other.reference.owner : reference.workItem });
    const input = { ...(h.request as object), source: { kind: "hosted", attemptRef } };
    const before = lifecycleSuccess(await h.store.version());
    expect(await h.respond(input, { workItem: invalid === "bound-owner" ? other.reference.owner : undefined }))
      .toMatchObject({ error: invalid === "pending-owner" ? { code: "corrupt-state", message: expect.stringContaining("No review producer matches") }
        : { code: "invalid-input", message: expect.stringContaining("matching reference") } });
    expect(lifecycleSuccess(await h.store.version())).toBe(before);
    expect(await h.respond(h.request)).toMatchObject({ state: "awaiting-approval", nextAction: "obtain-approval" });
  });

it("preserves response project recovery before selecting its source owner", async () => {
  const h = await hostedProposalFixture();
  await h.removeProject();
  expect(await h.respond(h.request)).toMatchObject({ error: { code: "project-identity-unavailable" },
    remedy: { argv: ["arc", "review", "respond", "-"], stdin: h.request } });
  await h.seedProject(projectId);
  expect(await h.respond(h.request)).toMatchObject({ state: "awaiting-approval" });
});

it("rejects a native response source at a repository root", async () => {
  const h = await hostedProposalFixture();
  const store = inRepoStore(createDefaultStorePorts({ checkoutRoot: h.cwd, exec: h.exec }));
  expect(await h.respond(h.request, { store })).toMatchObject({ error: {
    code: "invalid-input", message: expect.stringContaining("matching reference"),
  } });
});

it("keeps internal response calls that already hold the exact owner", async () => {
  const h = await hostedProposalFixture();
  const reference = parseReviewSourceReference(h.sourceReference, "hosted", true);
  const attemptRef = bindReviewSourceReference({ kind: "hosted", operationId: reference.operationId,
    durableRef: reference.durableRef });
  expect(await h.respond({ ...(h.request as object), source: { kind: "hosted", attemptRef } },
    { workItem: h.primary.reference.owner })).toMatchObject({ state: "awaiting-approval" });
});

it("reads an ended hosted source after its working state is pruned", async () => {
  const h = await hostedProposalFixture();
  const before = lifecycleSuccess(await h.store.version());
  const location = { root: "review-gate", namespace: "in-flight" } as const;
  const retained = await h.publisher.snapshot(location);
  for (const entry of retained) if (entry.kind === "file") {
    await h.publisher.update(location, entry.name, () => ({ kind: "delete", result: undefined }));
  }
  expect(await h.publisher.snapshot(location)).toEqual([]);
  expect(await h.respond(h.request)).toMatchObject({ state: "awaiting-approval" });
  expect(lifecycleSuccess(await h.store.version())).toBe(before);
});

async function approvedHostedResponseFixture(threaded: boolean) {
  const h = await hostedProposalFixture(threaded);
  const proposal = printedRespond(await h.respond(h.request));
  if (proposal.state !== "awaiting-approval") throw new Error(JSON.stringify(proposal));
  const approved = approveDispositionState({ proposed: proposal.payload.proposal, approvedBy: "test-user",
    approvedAt: new Date().toISOString() });
  const reference = parseReviewSourceReference(h.sourceReference, "hosted", true);
  const operations = createReviewCompositionContext({ ...h, workItem: h.primary.reference.owner }).family.ports.inFlight;
  const saved = await operations.readOperation(reference.operationId);
  if (saved.state?.kind !== "lane-progress") throw new Error("Expected composed native lane");
  const attempt = saved.state.attempts.find(item => item.attemptId === reference.durableRef);
  if (attempt?.hosted === undefined) throw new Error("Expected actual hosted attempt");
  const policyRequest = ReviewPolicyCommandRequestSchema.parse({ schemaVersion: 1, target: h.policyRequest.target,
    lane: h.policyRequest.lane, standardReview: h.policyRequest.standardReview, invocation: h.policyRequest.invocation,
    completedPasses: attempt.logicalPass, attempts: [projectReviewPolicyAttempt(attempt)] });
  const approvalResult = await h.respond({ schemaVersion: 1,
    source: { kind: "hosted", attemptRef: h.sourceReference }, dispositions: approved, policyRequest });
  expect(approvalResult, JSON.stringify(approvalResult)).toMatchObject({ state: threaded ? "ready-to-settle" : "settled" });
  const evidence = await createReviewEvidencePort(h.store, h.primary.reference.owner).read(approved.dispositionSet.dispositionSetId);
  expect(evidence?.value.dispositionSet).toEqual(approved.dispositionSet);
  return { ...h, approved, attempt };
}

async function hostedSettlementFixture() {
  const h = await approvedHostedResponseFixture(true);
  const { approved, attempt } = h;
  const hosted = attempt.hosted;
  const finding = hosted?.sealedResult?.findings[0];
  if (hosted === undefined || finding?.origin !== "review-thread") throw new Error("Expected actual thread finding");
  const request = { schemaVersion: 1, response: { attemptRef: h.sourceReference,
    dispositionSetId: approved.dispositionSet.dispositionSetId, findingId: finding.findingId },
    target: hosted.target, fixTarget: null, actorIdentity: hosted.actorIdentity,
    finding: { commentId: finding.commentId, threadId: finding.threadId }, disposition: "defer",
    reply: "The verified finding is deferred to a separate repair." };
  return { ...h, settlementRequest: request, approved };
}

it("refuses settlement from an older approval on a full Errand", async () => {
  const h = await hostedSettlementFixture();
  await appendFile(join(h.cwd, ".arc", "system", "arc-config.yml"), "branch.protection: full\n");
  const evidence = createReviewEvidencePort(h.store, h.primary.reference.owner);
  const before = await evidence.read(h.approved.dispositionSet.dispositionSetId);
  const result = await h.settle(h.settlementRequest);
  expect(result, JSON.stringify(result)).toMatchObject({ error: { message: expect.stringContaining("older review") },
    remedy: { text: expect.stringContaining("fresh review") } });
  expect(await evidence.read(h.approved.dispositionSet.dispositionSetId)).toEqual(before);
}, 30_000);

it("settles a produced native hosted source through the default handler and replays it", async () => {
  const h = await hostedSettlementFixture();
  const settled = await h.settle(h.settlementRequest);
  expect(settled, JSON.stringify(settled)).toMatchObject({ state: "settled", nextAction: "complete", replyId: "456" });
  const evidence = createReviewEvidencePort(h.store, h.primary.reference.owner);
  const first = await evidence.read(h.approved.dispositionSet.dispositionSetId);
  expect(first?.value.settlement?.evidence).toMatchObject([{ replyId: "456", channelAction: "reply-and-resolve" }]);
  expect(await h.settle(h.settlementRequest)).toMatchObject({ state: "already-settled", replyId: "456" });
  expect(await evidence.read(h.approved.dispositionSet.dispositionSetId)).toEqual(first);
});

it.each(["missing", "malformed", "wrong-kind", "foreign-project", "bound-owner", "pending-owner", "legacy"] as const)(
  "refuses a %s hosted settlement source and settles after correction", async invalid => {
    const h = await hostedSettlementFixture();
    const reference = parseReviewSourceReference(h.sourceReference, "hosted", true);
    if (!("workItem" in reference)) throw new Error("Expected native source");
    const other = await h.seedMeta("other");
    const attemptRef = invalid === "missing" ? undefined : invalid === "malformed" ? "arc-review-source:v2:broken"
      : invalid === "legacy" ? bindReviewSourceReference({ kind: "hosted", operationId: reference.operationId,
        durableRef: reference.durableRef }) : bindReviewSourceReference({ ...reference,
          kind: invalid === "wrong-kind" ? "attested-local" : "hosted",
          repositoryId: invalid === "foreign-project" ? "another-project" : reference.repositoryId,
          workItem: invalid === "pending-owner" ? other.reference.owner : reference.workItem });
    const request = { ...h.settlementRequest, response: { ...h.settlementRequest.response, attemptRef } };
    const before = await h.publisher.snapshot({ root: "review-gate", namespace: "in-flight" });
    expect(await h.settle(request, { workItem: invalid === "bound-owner" ? other.reference.owner : undefined }))
      .toMatchObject({ error: invalid === "pending-owner" ? { message: "Hosted settlement requires a persisted standard-lane operation." }
        : { code: "invalid-input", message: expect.stringContaining("matching reference") } });
    expect(await h.publisher.snapshot({ root: "review-gate", namespace: "in-flight" })).toEqual(before);
    expect(await h.settle(h.settlementRequest)).toMatchObject({ state: "settled", replyId: "456" });
  });

it("preserves hosted settlement project recovery and retries the submitted request", async () => {
  const h = await hostedSettlementFixture();
  await h.removeProject();
  expect(await h.settle(h.settlementRequest)).toMatchObject({ error: { code: "project-identity-unavailable" },
    remedy: { argv: ["arc", "review", "hosted", "settle", "-"], stdin: h.settlementRequest } });
  await h.seedProject(projectId);
  expect(await h.settle(h.settlementRequest)).toMatchObject({ state: "settled" });
});

it("rejects native settlement sources at a repository root", async () => {
  const h = await hostedSettlementFixture();
  const store = inRepoStore(createDefaultStorePorts({ checkoutRoot: h.cwd, exec: h.exec }));
  expect(await h.settle(h.settlementRequest, { store })).toMatchObject({ error: {
    code: "invalid-input", message: expect.stringContaining("matching reference"),
  } });
});

it("settles internal calls that already hold their exact owner", async () => {
  const h = await hostedSettlementFixture();
  const reference = parseReviewSourceReference(h.sourceReference, "hosted", true);
  const attemptRef = bindReviewSourceReference({ kind: "hosted", operationId: reference.operationId,
    durableRef: reference.durableRef });
  expect(await h.settle({ ...h.settlementRequest, response: { ...h.settlementRequest.response, attemptRef } },
    { workItem: h.primary.reference.owner })).toMatchObject({ state: "settled" });
});

it.each(["actor", "disposition"] as const)("retains the existing settlement %s check after native binding", async field => {
  const h = await hostedSettlementFixture();
  const request = { ...h.settlementRequest, actorIdentity: field === "actor" ? "another-actor" : h.settlementRequest.actorIdentity,
    disposition: field === "disposition" ? "reject" : h.settlementRequest.disposition };
  const before = await h.publisher.snapshot({ root: "review-gate", namespace: "in-flight" });
  expect(await h.settle(request)).toMatchObject({ error: {
    message: expect.stringContaining(field === "actor" ? "actorIdentity differs" : "approved disposition"),
  } });
  expect(await h.publisher.snapshot({ root: "review-gate", namespace: "in-flight" })).toEqual(before);
  expect(await h.settle(h.settlementRequest)).toMatchObject({ state: "settled" });
});

it("settles native hosted body findings from their approved record-only evidence", async () => {
  const h = await approvedHostedResponseFixture(false);
  const evidence = await createReviewEvidencePort(h.store, h.primary.reference.owner).read(h.approved.dispositionSet.dispositionSetId);
  expect(evidence?.value.settlement).toMatchObject({ evidence: [{ channelAction: "record-only", disposition: "defer" }] });
  const operations = createReviewCompositionContext({ ...h, workItem: h.primary.reference.owner }).family.ports.inFlight;
  const reference = parseReviewSourceReference(h.sourceReference, "hosted", true);
  expect((await operations.readOperation(reference.operationId)).state).toMatchObject({ attempts: [{ outcome: "settled-findings" }] });
});

it.each([false, true])("reports an unreadable native review listing whole for a hosted request and requests once readable "
  + "(work unit: %s)", async workUnit => {
  const h = await fixture(workUnit);
  const version = lifecycleSuccess(await h.store.version());
  h.store.state.unreadable.add("review");
  const refused = await h.run();
  expect(refused, JSON.stringify(refused)).toMatchObject({ error: { code: "store-refused" },
    refusal: { class: "recoverable", rule: "review.listing-unreadable" },
    remedy: { text: expect.stringContaining("Restore the family index from a saved state.") } });
  expect(lifecycleSuccess(await h.store.version())).toBe(version);
  h.store.state.unreadable.clear();
  expect(await h.run()).toMatchObject({ state: "requested" });
});

it("reports an unreadable native review listing whole when resolve reads a hosted result, and resolves once readable", async () => {
  const h = await approvedHostedResponseFixture(false);
  const request = ReviewPolicyCommandRequestSchema.parse({ schemaVersion: 1, target: h.policyRequest.target,
    lane: h.policyRequest.lane, standardReview: h.policyRequest.standardReview, invocation: h.policyRequest.invocation,
    completedPasses: h.attempt.logicalPass, attempts: [projectReviewPolicyAttempt(h.attempt)] });
  const resolve = async () => {
    let output = "";
    await handleReviewResolve("-", { resolveRoot: () => h.cwd, readText: async () => JSON.stringify(request),
      write: text => { output += text; }, setExitCode: () => {} }, undefined, { ...h, projectId: createProjectIdentityReader(h.store) });
    return JSON.parse(output) as unknown;
  };
  h.store.state.unreadable.add("review");
  const refused = await resolve();
  expect(refused, JSON.stringify(refused)).toMatchObject({ mode: "review-resolve", error: { code: "store-refused" },
    refusal: { class: "recoverable", rule: "review.listing-unreadable" },
    remedy: { text: expect.stringContaining("Restore the family index from a saved state."), argv: ["arc", "review", "resolve", "-"] } });
  h.store.state.unreadable.clear();
  const resolved = await resolve();
  expect(resolved, JSON.stringify(resolved)).toMatchObject({ mode: "review-resolve", state: expect.any(String) });
  expect(resolved).not.toHaveProperty("error");
});

it("raises a native refusal establishing an Errand's standard vehicle whole, and resolves its first hosted request once it reads",
  async () => {
    const h = await fixture();
    const request = ReviewPolicyCommandRequestSchema.parse({ schemaVersion: 1, target: h.policyRequest.target, lane: "standard",
      standardReview: h.policyRequest.standardReview, invocation: h.policyRequest.invocation, completedPasses: 0, attempts: [] });
    const resolve = async () => {
      let output = "";
      await handleReviewResolve("-", { resolveRoot: () => h.cwd, readText: async () => JSON.stringify(request),
        write: text => { output += text; }, setExitCode: () => {} }, undefined, { ...h, projectId: createProjectIdentityReader(h.store) });
      return JSON.parse(output) as unknown;
    };
    const refusal = nativeListingRefusal();
    mocks.runDerivedLocusStateProbe.mockRejectedValueOnce(refusal);
    const refused = await resolve();
    expect(refused, JSON.stringify(refused)).toMatchObject({ mode: "review-resolve", error: { code: "store-refused" },
      refusal: refusal.refusal, remedy: { text: expect.stringContaining(refusal.refusal.remedy.text) } });
    const resolved = await resolve();
    expect(resolved, JSON.stringify(resolved)).toMatchObject({ mode: "review-resolve", state: "ready", nextAction: "hosted-request",
      action: { target: h.policyRequest.target, provider: "codex-pr", vehicle: { kind: "errand" } } });
  });

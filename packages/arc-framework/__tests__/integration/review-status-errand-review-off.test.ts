import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterEach, describe, expect, it, onTestFinished, vi } from "vitest";

import { handleReviewRespond } from "../../src/handlers/review.js";
import { serializeTransientIdentityRecord, TransientIdentityRecordV3Schema } from "../../src/lib/errand/identity-record.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { type GitExec } from "../../src/lib/git/exec.js";
import { canonicalDigest, SlugSchema } from "../../src/lib/kernel/index.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { approveDispositionState } from "../../src/scripts/review-gate/core/dispositions.js";
import { createReviewRequirement, createReviewTarget } from "../../src/scripts/review-gate/core/gate-contract-v2.js";
import { RespondEnvelopeSchema } from "../../src/scripts/review-gate/core/review-command-envelope.js";
import { bindReviewSourceReference } from "../../src/scripts/review-gate/core/review-source-reference.js";
import { hostedGhRunner } from "../../src/scripts/review-gate/hosted/gh-process.js";
import type { HostedRequestHandle } from "../../src/scripts/review-gate/hosted/request.js";
import { resolveRepositoryIdentity } from "../../src/scripts/review-gate/hosts/local/git-common-state.js";
import {
  acknowledgeHostedRequest, hostedLaneAttemptId, recordHostedAwaitAttempt, recordHostedRequestAdmission,
  recordLaneAttempt, recordLaneResponsePerformance,
} from "../../src/scripts/review-gate/lane-progress.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { resolveReviewStatus, type ReviewStatusTargetInput } from "../../src/scripts/review-gate/status.js";
import { createReviewStatusPort } from "../../src/scripts/review-gate/status-composition.js";
import { responsePolicyRequest } from "../fixtures/review-response-policy.js";
import { withReviewReport } from "../fixtures/review-report-input.js";
import { makeGitExec } from "../helpers/integration.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";
import { setupWorktreeSiblings } from "../helpers/multi-clone.js";
import { seedProjectIdentity, seedStore } from "../helpers/store/seed-store.js";

const repository = "owner/repo";
const pullRequest = 42;
const identity = SlugSchema.parse("andrew");
const slug = "reviewed-errand";
const claimId = "0123456789abcdef0123456789abcdef";
const timestamp = "2026-10-19T13:00:00Z";
const url = `https://github.com/${repository}/pull/${pullRequest}`;
const file = "change.txt";
const provider = "codex-pr";
const standardReview = {
  obligation: "required", reasons: ["sensitive-change-set"],
  rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version,
  rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest,
  retrigger: "full-final", count: 1,
} as const;
const settledWithReviewOff = {
  state: "settled",
  detail: "Standard review is off because review.standard_sources is empty.",
};

afterEach(() => {
  vi.restoreAllMocks();
});

function fakeHost(input: { headRef: string; headSha: string; baseSha: string; open: boolean }) {
  const { headRef, headSha, baseSha, open } = input;
  const repo = { full_name: repository };
  const candidate = { number: pullRequest, url, state: "OPEN", baseRefName: "main",
    headRefName: headRef, headRefOid: headSha };
  const pull = { number: pullRequest, state: "open", merged: false, draft: false,
    head: { ref: headRef, sha: headSha, repo }, base: { ref: "main", sha: baseSha, repo } };
  const routes: Record<string, unknown> = {
    "pr:list": open ? [candidate] : [],
    "pr:checks": [],
    "api:user": { id: 1 },
    [`api:repos/${repository}/pulls/${pullRequest}`]: pull,
    [`api:repos/${repository}/branches/main`]: { protected: false },
    [`api:repos/${repository}/rules/branches/main?per_page=100`]: [[]],
    [`api:repos/${repository}/commits/${headSha}/check-runs?filter=all&per_page=100`]: [{ check_runs: [] }],
    [`api:repos/${repository}/commits/${headSha}/statuses?per_page=100`]: [[]],
    "api:graphql": { data: { repository: { pullRequest: { reviewDecision: null,
      latestOpinionatedReviews: { nodes: [] },
      reviewThreads: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
    } } } },
  };
  return async (args: readonly string[]) => {
    const route = args[1] === "--paginate" ? `api:${args[3]}` : args.slice(0, 2).join(":");
    if (!(route in routes)) throw new Error(`Unexpected host invocation: ${args.join(" ")}`);
    return { stdout: JSON.stringify(routes[route]), stderr: "" };
  };
}

async function errand(options: { native?: boolean; maxPasses?: number; sources?: readonly string[] } = {}) {
  const { native = false, maxPasses = 2, sources = [] } = options;
  const headRef = `chore/${slug}${native ? "-01234567" : ""}`;
  const { sibling: cwd, origin, cleanup } = await setupWorktreeSiblings({
    siblingBranch: headRef, primary: { config: { "arc.identity": identity } },
  });
  onTestFinished(cleanup);
  const gitExec = makeGitExec(cwd);
  const git = async (...args: string[]) => (await gitExec("git", args, { cwd })).stdout.trim();
  await git("config", `url.${origin}.insteadOf`, `https://github.com/${repository}.git`);
  await git("remote", "set-url", "origin", `https://github.com/${repository}.git`);
  const record = TransientIdentityRecordV3Schema.parse({
    version: 3, kind: "errand", slug, claimId, purpose: "errand", origin: "description", originEntry: null,
    intent: "Review an Errand change", branch: headRef, state: "open", savedHead: null, changeRequest: null,
    createdAt: timestamp, updatedAt: timestamp, ...(native ? { owner: identity } : {}),
  });
  let workItem;
  if (native) {
    const project = await seedProjectIdentity(cwd, identity);
    const [stored] = await seedStore(cwd, identity, [{
      reference: recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: slug })),
      content: serializeTransientIdentityRecord(record), placement: { kind: "active" },
      links: { branches: [{ repository: project, ref: headRef, linkedAs: "created", excluded: [] }] },
    }]);
    workItem = stored?.reference.owner;
    if (workItem === undefined) throw new Error("Expected a stored Errand owner.");
  } else {
    await writeFile(join(cwd, slug), serializeTransientIdentityRecord(record));
    await git("add", slug);
    await git("commit", "-m", "Record Errand identity");
    await git("update-ref", "refs/arc/user/andrew/errands", "HEAD");
    await git("rm", slug);
  }
  await writeWorktreeMarker(cwd, { spawnedByArc: true, spawningIdentity: identity, createdAt: timestamp,
    createdFor: { kind: "errand", slug, claimId }, provisioning: "ready" });
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n");
  const system = join(cwd, ".arc", "system");
  await mkdir(system, { recursive: true });
  const configure = (configured: readonly string[]) => writeFile(join(system, "arc-config.yml"),
    `branch.base: main\nbranch.protection: full\nreview.standard_sources: [${configured.join(", ")}]\nreview.standard_max_passes: ${maxPasses}\n`);
  await configure(sources);
  const advance = async (content: string) => {
    await writeFile(join(cwd, file), content);
    await git("add", ".");
    await git("commit", "-m", "Change Errand content");
    await git("push", "origin", headRef);
    return git("rev-parse", "HEAD");
  };
  const baseSha = await git("rev-parse", "main");
  const headSha = await advance("initial change\n");
  const context = createReviewCompositionContext({ cwd, exec: gitExec, ...(workItem === undefined ? {} : { workItem }) });
  const repositoryId = await resolveRepositoryIdentity(context.publisher, undefined, context);
  const hostAt = (head: string, open = true) => fakeHost({ headRef, headSha: head, baseSha, open });
  const status = async (options: { head?: string; open?: boolean;
    override?: ReviewStatusTargetInput["ceilingOverride"] } = {}) => {
    const { head = headSha, open = true, override } = options;
    const host = hostAt(head, open);
    const spy = vi.spyOn(hostedGhRunner, "run").mockImplementation(host);
    const exec: GitExec = (command, args, invocation) => command === "gh" ? host(args) : gitExec(command, args, invocation);
    try {
      return await resolveReviewStatus({ target: { repository, headRef, headSha: head },
        ...(override === undefined ? {} : { ceilingOverride: override }) }, createReviewStatusPort({ cwd, exec }));
    } finally {
      spy.mockRestore();
    }
  };
  return { cwd, git, gitExec, advance, configure, headRef, baseSha, headSha, repositoryId,
    operations: context.family.ports.inFlight, status };
}

type Errand = Awaited<ReturnType<typeof errand>>;

const finding = {
  findingId: "finding-1", origin: "review-thread", commentId: "123", threadId: "thread-1",
  settlement: "reply-and-resolve", severity: "minor", locus: "change.txt:1", url: `${url}#discussion_r123`,
  sourceOrdinal: 1,
} as const;

function lineage(headSha: string) {
  return { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: claimId, headSha } as const;
}

async function recordHostedPass(fixture: Errand, outcome: "pending" | "clean" | "findings") {
  const { headSha, operations, repositoryId } = fixture;
  const target = { repository, pullRequest, headSha };
  const vehicle = { kind: "errand" as const, key: slug, claimId, branch: fixture.headRef,
    sources: [provider], standardReview };
  const reviewTarget = await targetFor(fixture);
  const requirement = createReviewRequirement({
    target: reviewTarget, projection: standardReview,
    acceptableSources: [{ sourceKind: "hosted", qualifier: provider }], initialAdmission: "automatic",
  });
  if (requirement === null) throw new Error("Expected a hosted review requirement.");
  const admitted = await recordHostedRequestAdmission(operations, {
    repositoryId, lineage: lineage(headSha),
    request: { schemaVersion: 1, target, provider, coverage: "complete", vehicle: { kind: "errand", standardReview } },
    progressVehicle: vehicle, reviewTarget, requirement, actorIdentity: "1",
    authorizeCapacity: async () => undefined, now: timestamp,
  });
  if (admitted.state !== "admitted") throw new Error("Expected a hosted admission.");
  const handle: HostedRequestHandle = {
    schemaVersion: 1, provider, requestedCoverage: "complete", effectiveCoverage: "complete",
    target, vehicle, admission: admitted.admission,
    artifact: { kind: "issue-comment", id: "review-request", url: `${url}#issuecomment-1`, createdAt: timestamp },
  };
  await acknowledgeHostedRequest(operations, { admission: admitted.admission, handle, now: timestamp });
  if (outcome === "pending") return null;
  const common = { schemaVersion: 1, mode: "review-hosted-await", handle, reviewUrl: `${url}#pullrequestreview-1` } as const;
  const progress = await recordHostedAwaitAttempt(operations, { repositoryId, now: timestamp, result: outcome === "clean"
    ? { ...common, state: "clean", nextAction: "complete" }
    : { ...common, state: "findings", nextAction: "triage", findings: [finding] } });
  if (progress === null) throw new Error("Expected a recorded hosted pass.");
  const attemptId = hostedLaneAttemptId(handle);
  const attemptRef = bindReviewSourceReference({ kind: "hosted", operationId: progress.operationId, durableRef: attemptId });
  return { attemptId, source: { kind: "hosted" as const, attemptRef } };
}

async function targetFor({ baseSha, headSha, git, repositoryId }: Errand) {
  return createReviewTarget({
    schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "change-set", repositoryId,
    baseRef: "main", diffBaseSha: baseSha, diffBaseTree: await git("rev-parse", `${baseSha}^{tree}`),
    headSha, headTree: await git("rev-parse", `${headSha}^{tree}`),
  });
}

async function recordPassWithoutResult(fixture: Errand) {
  const operationId = "local/missing-result";
  await recordLaneAttempt(fixture.operations, {
    lane: "standard", repositoryId: fixture.repositoryId, changeRequestId: `pull/${pullRequest}`,
    headSha: fixture.headSha, lineage: lineage(fixture.headSha),
    attemptId: operationId, sourceId: "delegated-agent",
    outcome: "clean", consumedPass: true, logicalPass: 1, now: timestamp,
    local: { operationId, requestId: canonicalDigest({ localOperationId: operationId }),
      vehicle: { kind: "errand", identity: slug, claimId }, target: await targetFor(fixture),
      requestedCoverage: "complete", effectiveCoverage: "complete", scopeMode: "whole-target",
      rubricIdentity: STANDARD_REVIEW_RUBRIC_IDENTITY },
  });
}

function overrideFor(headSha: string) {
  return { target: { repository, pullRequest, headSha }, lane: "standard" as const, exhaustedPassCount: 1, nextPass: 2 };
}

async function approveFinding(fixture: Errand, disposition: "defer" | "fix") {
  const recorded = await recordHostedPass(fixture, "findings");
  if (recorded === null) throw new Error("Expected a hosted response source.");
  const { source } = recorded;
  const respond = async (request: unknown) => {
    const output: string[] = [];
    const exits: number[] = [];
    await handleReviewRespond("-", { resolveRoot: () => fixture.cwd,
      readText: async () => JSON.stringify(withReviewReport(request)),
      write: text => output.push(text), setExitCode: code => exits.push(code) }, undefined,
    { exec: fixture.gitExec });
    expect(exits, output.join("")).toEqual([]);
    return RespondEnvelopeSchema.parse(JSON.parse(output.join("")));
  };
  const proposed = await respond({
    schemaVersion: 1, source, proposal: {
      proposedVerification: "full", severityGatingPolicy: { minorGating: "record-only" },
      findings: [{ findingId: finding.findingId, sourceVerification: "verified", verifiedSeverity: "minor",
        disposition, verificationRefs: [finding.url], title: "Add an example",
        issue: "The change has no usage example.", rationale: "Existing behavior is covered.",
        recommendation: "Add an example in a follow-up.", openQuestions: [] }],
    },
  });
  if (proposed.state !== "awaiting-approval") throw new Error(JSON.stringify(proposed));
  const dispositions = approveDispositionState({ proposed: proposed.payload.proposal, approvedBy: identity, approvedAt: timestamp });
  const response = await respond({ schemaVersion: 1, source, dispositions,
    policyRequest: await responsePolicyRequest(fixture.cwd, source, repository) });
  return { ...recorded, response, dispositionSetId: dispositions.dispositionSet.dispositionSetId };
}

describe("Errand review status with an empty source list", () => {
  useInRepoStoreForEach();

  it("settles a claim without recorded progress", async () => {
    const fixture = await errand();
    expect((await fixture.status()).routedObligation).toEqual(settledWithReviewOff);
  });

  it("settles a moved head with no completed pass at that head", async () => {
    const fixture = await errand();
    await recordHostedPass(fixture, "clean");
    const head = await fixture.advance("different contribution\n");
    expect((await fixture.status({ head })).routedObligation).toEqual(settledWithReviewOff);
  });

  it("settles a claim at the complete pass ceiling without an override", async () => {
    const fixture = await errand({ maxPasses: 1 });
    await recordPassWithoutResult(fixture);
    const head = await fixture.advance("different contribution\n");
    expect((await fixture.status({ head })).routedObligation).toEqual(settledWithReviewOff);
  });

  it("keeps the verified convergence detail for a terminal clean result at the current head", async () => {
    const fixture = await errand();
    await recordHostedPass(fixture, "clean");
    expect((await fixture.status()).routedObligation).toEqual({
      state: "settled", detail: "The exact Errand standard-review lane is settled by verified convergence.",
    });
  });

  it.each([
    ["a pending hosted pass", "pending"],
    ["unanswered hosted findings", "findings"],
  ] as const)("settles the exact head with %s", async (_case, outcome) => {
    const fixture = await errand();
    await recordHostedPass(fixture, outcome);
    expect((await fixture.status()).routedObligation).toEqual(settledWithReviewOff);
  });

  it("settles the current head with an approved deferral while respond offers host settlement", async () => {
    const fixture = await errand();
    const { response } = await approveFinding(fixture, "defer");
    expect(response).toMatchObject({ state: "ready-to-settle", nextAction: "settle-hosted" });
    expect((await fixture.status()).routedObligation).toEqual(settledWithReviewOff);
  });

  it("keeps the refusal for an earlier head that still owes a host reply", async () => {
    const fixture = await errand({ sources: ["codex-pr", "delegated-agent"] });
    const { response, attemptId, dispositionSetId } = await approveFinding(fixture, "fix");
    expect(response).toMatchObject({ state: "ready-to-fix" });
    const head = await fixture.advance("corrected contribution\n");
    await recordLaneResponsePerformance(fixture.operations, {
      lane: "standard", repositoryId: fixture.repositoryId, headSha: fixture.headSha,
      lineage: lineage(fixture.headSha), attemptId, dispositionSetId, producedHeadSha: head, now: timestamp,
    });
    await fixture.configure([]);
    expect(await fixture.status({ head })).toMatchObject({
      state: "blocked", reason: "hosted-settlement-required", detail: expect.stringContaining(finding.findingId),
      remedy: { argv: ["arc", "review", "hosted", "settle", "-"] },
    });
  });

  it("keeps the mismatched ceiling override refusal when the earlier result is unavailable", async () => {
    const fixture = await errand({ maxPasses: 1 });
    await recordPassWithoutResult(fixture);
    const head = await fixture.advance("different contribution\n");
    expect((await fixture.status({ head, override: overrideFor(fixture.headSha) })).routedObligation).toEqual({
      state: "blocked", detail: "The Errand's standard-review ceiling override does not match this claim and head.",
    });
  });

  it("settles despite a mismatched ceiling override when the earlier result is readable and cannot carry", async () => {
    const fixture = await errand({ maxPasses: 1 });
    await recordHostedPass(fixture, "clean");
    const head = await fixture.advance("different contribution\n");
    expect((await fixture.status({ head, override: overrideFor(fixture.headSha) })).routedObligation)
      .toEqual(settledWithReviewOff);
  });

  it("blocks before reading an obligation when the exact pull request is absent", async () => {
    const fixture = await errand();
    expect(await fixture.status({ open: false })).toMatchObject({
      state: "blocked", routedObligation: {
        state: "blocked", detail: expect.stringContaining("The exact target has no reusable open change request"),
      },
    });
  });
});

it("keeps the native ceiling override refusal for a moved head", async () => {
  const fixture = await errand({ native: true, maxPasses: 1 });
  await recordHostedPass(fixture, "clean");
  const head = await fixture.advance("different contribution\n");
  expect((await fixture.status({ head, override: overrideFor(fixture.headSha) })).routedObligation).toEqual({
    state: "blocked",
    detail: expect.stringContaining("The full extra-pass target or lane does not match the current policy target."),
  });
});

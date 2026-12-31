import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";

import {
  handleReviewHostedAwait, handleReviewHostedRequest, handleReviewHostedSettle,
  handleReviewLocalAttest, handleReviewLocalCancel, handleReviewLocalPrepare, handleReviewLocalResume, handleReviewReduce, handleReviewRespond,
} from "../../src/handlers/review.js";
import { serializeTransientIdentityRecord, TransientIdentityRecordV3Schema } from "../../src/lib/errand/identity-record.js";
import { writeWorktreeMarker } from "../../src/lib/git/worktree-marker.js";
import { createRawGitExec } from "../../src/lib/io-context.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { createRefStore } from "../../src/lib/store/create.js";
import { createDefaultRefStorePorts } from "../../src/lib/store/default-ports.js";
import { OwnerIdentitySchema, recordReferences } from "../../src/lib/store/identity.js";
import { reviewDecisionKey } from "../../src/lib/store/kinds/review/decision/key.js";
import { createReviewEvidencePort } from "../../src/lib/store/kinds/review/evidence/access.js";
import { reviewOutcomeKey } from "../../src/lib/store/kinds/review/outcome/key.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { projectIdentityRecord } from "../../src/lib/store/project-identity.js";
import { approveDispositionState } from "../../src/scripts/review-gate/core/dispositions.js";
import { createReviewTarget } from "../../src/scripts/review-gate/core/gate-contract-v2.js";
import type { HostedProcessRunner } from "../../src/scripts/review-gate/hosted/gh-process.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import type { StandardReviewObligationProjection } from "../../src/scripts/review-gate/policy/standard-review-projection-schema.js";
import { readErrandRoutedObligation } from "../../src/scripts/review-gate/status-errand.js";
import { FrontlineReviewWorkError } from "../../src/lib/store/kinds/review/stored-frontline.js";
import { createReviewOutcomePort } from "../../src/lib/store/kinds/review/outcome/access.js";
import { hostedLaneAttemptId } from "../../src/scripts/review-gate/hosted/request.js";
import { withReviewReport } from "../fixtures/review-report-input.js";
import { reviewEvidenceFixture } from "../fixtures/review-evidence.js";
import { frontlineOutcome, hostedOutcome, localOutcome } from "../fixtures/review-outcome.js";
import { responsePolicyRequest, type ResponsePolicySource } from "../fixtures/review-response-policy.js";
import { frontlineCleanOutcome, frontlineSkipDecision } from "../fixtures/stored-frontline/outcomes-and-decisions.js";
import { localReviewResult } from "../helpers/in-process-review.js";
import { makeGitExec } from "../helpers/integration.js";
import { setupWorktreeSiblings } from "../helpers/multi-clone.js";
import { beginReviewRecordCapture } from "../helpers/review-record-capture.js";
import { seedStore } from "../helpers/store/seed-store.js";
import { seedHostedReviewLaunch, seedLocalReviewLaunch } from "../helpers/store/review-launch.js";
import { success } from "../helpers/store/suite-tools.js";
import { LocalAttestCommandEnvelopeSchema, LocalPrepareCommandEnvelopeSchema, ReduceCommandEnvelopeSchema } from "../../src/scripts/review-gate/core/review-local-continuations.js";
import { HostedAwaitPrintedResultSchema, HostedRequestCommandResultSchema, HostedSettleCommandResultSchema } from "../../src/scripts/review-gate/hosted/hosted-continuations.js";
import { printedRespond } from "../helpers/printed-respond.js";
import { timeLimit } from "../helpers/time-limit.js";

const slug = SlugSchema.parse("reviewed-errand");
const identity = SlugSchema.parse("andrew");
const branch = `chore/${slug}`;
const claimId = "0123456789abcdef0123456789abcdef";
const repositoryId = frontlineCleanOutcome.expected.target.repositoryId;
const repository = "owner/repo";
const pullRequest = 42;
const approvedAt = "2026-10-19T13:01:00Z";
const routingFacts = {
  contentKind: "code-bearing", reviewRisk: "sensitive", changeDeterminacy: "ordinary",
  ownership: "self", surfaceAuthority: "ordinary",
} as const;
const standardReview = {
  obligation: "required", reasons: ["sensitive-change-set"],
  rubricVersion: STANDARD_REVIEW_RUBRIC_IDENTITY.version, rubricDigest: STANDARD_REVIEW_RUBRIC_IDENTITY.digest,
  retrigger: "full-final", count: 1,
} satisfies StandardReviewObligationProjection;

type ReviewSource = "delegated-agent" | "coderabbit-pr";

async function errandCheckout(source: ReviewSource, captureKey = `errand-${source}`) {
  const { sibling: cwd, origin, cleanup } = await setupWorktreeSiblings({ siblingBranch: branch });
  onTestFinished(cleanup);
  const nativeExec = makeGitExec(cwd);
  const git = async (...args: string[]) => (await nativeExec("git", args, { cwd })).stdout.trim();
  await git("config", "arc.identity", identity);
  const hostUrl = `https://github.com/${repository}.git`;
  await git("config", `url.${origin}.insteadOf`, hostUrl);
  await git("remote", "set-url", "origin", hostUrl);
  const system = join(cwd, ".arc", "system");
  await mkdir(system, { recursive: true });
  await writeFile(join(system, "arc-config.yml"), `branch.base: main\nreview.standard_sources: [${source}]\n`);
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/\n");
  await writeFile(join(cwd, "reviewed.txt"), "previously reviewed change\n");
  await git("add", ".");
  await git("commit", "-m", "Prepare the Errand change");
  const priorHead = await git("rev-parse", "HEAD");
  const baseSha = await git("rev-parse", "main");
  const priorTarget = createReviewTarget({
    schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "change-set", repositoryId, baseRef: "main",
    diffBaseSha: baseSha, diffBaseTree: await git("rev-parse", "main^{tree}"),
    headSha: priorHead, headTree: await git("rev-parse", "HEAD^{tree}"),
  });
  await writeFile(join(cwd, "reviewed.txt"), "reviewed change\n");
  await git("commit", "-am", "Update the Errand change for review");
  await git("push", "origin", branch);
  const headSha = await git("rev-parse", "HEAD");
  const record = TransientIdentityRecordV3Schema.parse({
    version: 3, kind: "errand", purpose: "errand", state: "open", slug, branch, claimId, owner: identity,
    origin: "description", originEntry: null, intent: "Update the reviewed change",
    savedHead: null, changeRequest: null, createdAt: "2026-10-19T12:00:00Z", updatedAt: "2026-10-19T12:00:00Z",
  });
  await writeWorktreeMarker(cwd, { spawnedByArc: true, createdFor: { kind: "errand", slug, claimId },
    spawningIdentity: identity, createdAt: record.createdAt, provisioning: "ready" });
  const [, primary] = await seedStore(cwd, identity, [
    projectIdentityRecord(repositoryId),
    { reference: recordReferences["work-item/record"](OwnerIdentitySchema.parse({ type: "work-item", name: slug })),
      content: serializeTransientIdentityRecord(record), placement: { kind: "active" },
      links: { branches: [{ repository: repositoryId, ref: branch, linkedAs: "created", excluded: [] }] } },
  ]);
  const owner = primary?.reference.owner;
  if (owner?.type !== "work-item" || owner.uid === undefined) throw new Error("The stored Errand has no work-item UID.");
  const capture = await beginReviewRecordCapture(cwd, captureKey, `refs/arc/work/${owner.uid}`);
  await seedReviewHistory(cwd, owner, priorTarget, source);
  const store = createRefStore(createDefaultRefStorePorts({ checkoutRoot: cwd, backingRepository: async () => null }));
  const hostedRunner = errandHost(headSha, baseSha, source === "coderabbit-pr");
  const exec: typeof nativeExec = (command, args, options) => command === "gh"
    ? hostedRunner.run(args) : nativeExec(command, args, options);
  const invocation = { cwd, exec, store, workItem: owner };
  const target = { repository, headRef: branch, headSha };
  const status = () => readErrandRoutedObligation({
    ...invocation, rawExec: createRawGitExec(cwd), target, pullRequest, currentBaseOid: baseSha,
    changeRequestCandidate: { baseRefName: "main", url: `https://github.com/${repository}/pull/${pullRequest}` },
  });
  return { cwd, origin, git, capture, invocation, status, headSha, hostedRunner };
}

/** Seed the older approval on the Errand's previous revision, beside advisory history on a different subject. */
async function seedReviewHistory(cwd: string, owner: ReturnType<typeof OwnerIdentitySchema.parse>,
  target: ReturnType<typeof createReviewTarget>, source: ReviewSource) {
  const lineage = { kind: "head-bound", vehicleKind: "errand", vehicleIdentity: claimId, headSha: target.headSha } as const;
  const finding = { findingId: "previous-finding", severity: "minor", locus: "reviewed.txt:1", sourceOrdinal: 1 } as const;
  const outcome = ReviewOutcomeSchema.parse(source === "delegated-agent"
    ? localOutcome({ target, lineage, authority: { authorIdentity: identity },
      vehicle: { kind: "errand", identity: slug, claimId }, outcome: "findings",
      findings: [{ ...finding, evidenceUrlOrId: "review:previous-finding" }] })
    : hostedOutcome({ repositoryId, provider: source, reviewTarget: target, lineage,
      target: { repository, pullRequest, headSha: target.headSha }, standardReview,
      vehicle: { kind: "errand", key: slug, branch, claimId, sources: [source], standardReview },
      outcome: "findings", findings: [{ ...finding, origin: "review-body", reviewId: "previous-review",
        fingerprint: "previous-finding", settlement: "not-applicable", url: "https://example.test/previous-finding",
        body: "Record this observation for follow-up." }] }));
  const approval = reviewEvidenceFixture(outcome);
  expect(approval.responsePolicyRequest).toMatchObject({
    lane: "standard", frontlineActive: false, target: { headSha: target.headSha },
    attempts: [{ sourceId: source, reviewOperationId: outcome.attemptId }],
  });
  expect(approval.responsePolicyRequest?.standardReview.reasons).not.toContain("frontline-inactive");
  await seedStore(cwd, identity, [
    { reference: recordReferences["review/outcome"](owner, frontlineCleanOutcome.expected.attemptId),
      content: frontlineCleanOutcome.bytes },
    { reference: recordReferences["review/decision"](owner, reviewDecisionKey(frontlineSkipDecision.expected)),
      content: frontlineSkipDecision.bytes },
    { reference: recordReferences["review/outcome"](owner, reviewOutcomeKey(outcome)), content: JSON.stringify(outcome) },
    { reference: recordReferences["review/evidence"](owner, approval.dispositionSet.dispositionSetId),
      content: JSON.stringify(approval) },
  ]);
}

type ErrandCheckout = Awaited<ReturnType<typeof errandCheckout>>;
type ReviewHandler = typeof handleReviewLocalPrepare | typeof handleReviewLocalAttest | typeof handleReviewReduce
  | typeof handleReviewRespond | typeof handleReviewHostedRequest | typeof handleReviewHostedAwait | typeof handleReviewHostedSettle;

async function invokeReview(errand: ErrandCheckout, handler: ReviewHandler, request: unknown) {
  const output: string[] = [];
  const exits: number[] = [];
  await handler("-", { resolveRoot: () => errand.cwd, readText: async () => JSON.stringify(request),
    write: line => output.push(line), setExitCode: code => exits.push(code) }, undefined,
  { ...errand.invocation, hostedRunner: errand.hostedRunner });
  expect(exits, output.join("")).toEqual([]);
  return JSON.parse(output.join("")) as unknown;
}

async function proposeDeferral(errand: ErrandCheckout, source: ResponsePolicySource,
  finding: { findingId: string; evidence: string }) {
  const proposed = printedRespond(await invokeReview(errand, handleReviewRespond, withReviewReport({
    schemaVersion: 1, source, proposal: {
      proposedVerification: "full", severityGatingPolicy: { minorGating: "record-only" },
      findings: [{
        findingId: finding.findingId, sourceVerification: "verified", verifiedSeverity: "minor",
        disposition: "defer", verificationRefs: [finding.evidence],
        title: "Add an example", issue: "The change has no usage example.",
        rationale: "The behavior is covered.", recommendation: "Add an example in a follow-up.", openQuestions: [],
      }],
    },
  })));
  if (proposed.state !== "awaiting-approval") throw new Error(JSON.stringify(proposed));
  const dispositions = approveDispositionState({ proposed: proposed.payload.proposal, approvedBy: identity, approvedAt });
  const policyRequest = { ...await responsePolicyRequest(errand.cwd, source, repository),
    completedPasses: proposed.payload.approvalPolicyBinding.completedPasses };
  expect(policyRequest).toMatchObject({ frontlineActive: false, target: { headSha: errand.headSha } });
  expect(policyRequest.standardReview.reasons).not.toContain("frontline-inactive");
  return { dispositions, policyRequest };
}

async function deferFinding(errand: ErrandCheckout, source: ResponsePolicySource, finding: { findingId: string; evidence: string }) {
  const { dispositions, policyRequest } = await proposeDeferral(errand, source, finding);
  const response = printedRespond(await invokeReview(errand, handleReviewRespond,
    withReviewReport({ schemaVersion: 1, source, dispositions, policyRequest })));
  const evidence = createReviewEvidencePort(errand.invocation.store, errand.invocation.workItem);
  const dispositionSetId = dispositions.dispositionSet.dispositionSetId;
  expect((await evidence.read(dispositionSetId))?.value).toMatchObject({
    approval: dispositions.approval, responsePolicyRequest: { frontlineActive: false, target: policyRequest.target },
  });
  return { response, evidence, dispositionSetId };
}

it("settles an Errand's local review by deferring a finding without changing the reviewed head", async () => {
  const errand = await errandCheckout("delegated-agent");
  await errand.capture.markSeeded();
  try {
    const { headSha } = errand;
    const prepared = LocalPrepareCommandEnvelopeSchema.parse(await invokeReview(errand, handleReviewLocalPrepare,
      { schemaVersion: 1, evaluatorIdentity: "evaluator-1", routingFacts }));
    if (prepared.state !== "ready") throw new Error(JSON.stringify(prepared));
    expect(prepared.payload).toMatchObject({
      target: { headSha }, request: { logicalPass: 2, carrier: { kind: "local-change-set", errandClaimId: claimId } },
    });
    const attested = LocalAttestCommandEnvelopeSchema.parse(await invokeReview(errand, handleReviewLocalAttest, {
      ...localReviewResult(prepared.payload, "errand-local-review", [{
        findingId: "finding-1", severity: "minor", locus: "reviewed.txt:1", evidenceUrlOrId: "review:finding-1",
      }]), operationRef: prepared.payload.operationRef,
    }));
    expect(attested).toMatchObject({ state: "attested-current", nextAction: "reduce" });
    const { store, workItem } = errand.invocation;
    const ended = await createReviewOutcomePort(store, workItem).read(prepared.payload.operationId);
    if (ended === null) throw new Error("Expected the launched local result");
    await seedLocalReviewLaunch(store, workItem, ended.value);
    const reduced = ReduceCommandEnvelopeSchema.parse(await invokeReview(errand, handleReviewReduce,
      { schemaVersion: 1, operationId: prepared.payload.operationId, operationRef: prepared.payload.operationRef }));
    if (reduced.state !== "findings" || reduced.payload.responseSource.kind !== "attested-local") {
      throw new Error(JSON.stringify(reduced));
    }
    await expect(errand.status()).resolves.toMatchObject({ state: "review-required" });
    const { response } = await deferFinding(errand, reduced.payload.responseSource,
      { findingId: "finding-1", evidence: "review:finding-1" });
    expect(response.state).toBe("settled");
    await expect(errand.status()).resolves.toMatchObject({ state: "settled" });
    await expect(errand.git("rev-parse", "HEAD")).resolves.toBe(headSha);
    await expect(errand.git("status", "--porcelain")).resolves.toBe("");
  } finally {
    await errand.capture.finish();
  }
}, timeLimit("derived98527ms"));

function errandHost(headSha: string, baseSha: string, open: boolean) {
  const api = `repos/${repository}`;
  const pull = `${api}/pulls/${pullRequest}`;
  const issue = `${api}/issues/${pullRequest}/comments`;
  const url = `https://github.com/${repository}/pull/${pullRequest}`;
  const request = { node_id: "request-1", html_url: `${url}#issuecomment-1`, user: { id: 1 },
    body: "@coderabbitai full review", created_at: "2026-10-19T12:58:00Z", updated_at: "2026-10-19T12:58:00Z" };
  const review = { node_id: "review-1", user: { id: 136622811 }, state: "APPROVED", commit_id: headSha,
    body: "**Actionable comments posted: 1**", submitted_at: "2026-10-19T12:59:00Z", html_url: `${url}#pullrequestreview-1` };
  const pageInfo = { hasNextPage: false, endCursor: null };
  const thread = { id: "thread-1", isResolved: false, comments: { pageInfo, nodes: [{
    fullDatabaseId: 123, body: "_🟡 Minor_\n\nAdd an example.", path: "reviewed.txt", line: 1,
    url: `${url}#discussion_r123`, commit: { oid: headSha }, pullRequestReview: { id: review.node_id },
    replyTo: null, author: { databaseId: 136622811 },
  }] } };
  const candidate = { number: pullRequest, url, state: "OPEN", baseRefName: "main", headRefName: branch, headRefOid: headSha };
  const responses: Record<string, unknown> = {
    "repo:view": { nameWithOwner: repository }, "pr:list": open ? [candidate] : [], "pr:checks": [], "api:user": { id: 1 },
    [`api:${pull}`]: { number: pullRequest, state: "open", merged: false, draft: false,
      head: { ref: branch, sha: headSha, repo: { full_name: repository } },
      base: { ref: "main", sha: baseSha, repo: { full_name: repository } } },
    [`api:${api}/branches/main`]: { protected: false },
    [`api:${api}/rules/branches/main?per_page=100`]: [[]],
    [`api:${api}/commits/${headSha}/check-runs?filter=all&per_page=100`]: [{ check_runs: [] }],
    [`api:${api}/commits/${headSha}/statuses?per_page=100`]: [[]],
  };
  let requested = false;
  let reply: string | undefined;
  const hostedRunner: HostedProcessRunner = { run: async args => {
    const route = args[1] === "--paginate" ? `api:${args[3]}` : args.slice(0, 2).join(":");
    let result = responses[route];
    if (route === `api:${issue}` && args.includes(`body=${request.body}`)) {
      requested = true;
      result = request;
    } else if (route === `api:${issue}?per_page=100`) result = [requested ? [request] : []];
    else if (route === `api:${pull}/reviews?per_page=100`) result = [requested ? [review] : []];
    else if (route === `api:${pull}/comments/123/replies`) {
      reply = args.find(arg => arg.startsWith("body="))?.slice(5);
      result = { id: 456 };
    } else if (route === `api:${pull}/comments?per_page=100`) {
      result = [reply === undefined ? [] : [{ id: 456, in_reply_to_id: 123, user: { id: 1 }, body: reply }]];
    } else if (route === "api:graphql" && args.some(arg => arg.includes("resolveReviewThread"))) {
      thread.isResolved = true;
      result = { data: { resolveReviewThread: { thread: { id: thread.id, isResolved: true } } } };
    } else if (route === "api:graphql") {
      result = { data: { repository: { pullRequest: { reviewDecision: null, latestOpinionatedReviews: { nodes: [] },
        reviewThreads: { nodes: requested ? [thread] : [], pageInfo } } } } };
    }
    if (result === undefined) throw new Error(`Unexpected host invocation: ${args.join(" ")}`);
    return { stdout: JSON.stringify(result), stderr: "" };
  } };
  return hostedRunner;
}

it("settles an Errand's hosted review after replying to its deferred finding on the same head", async () => {
  const errand = await errandCheckout("coderabbit-pr");
  const { headSha } = errand;
  await errand.capture.markSeeded();
  try {
    const target = { repository, pullRequest, headSha };
    const requested = HostedRequestCommandResultSchema.parse(await invokeReview(errand, handleReviewHostedRequest, {
      schemaVersion: 1, provider: "coderabbit-pr", target, coverage: "complete", vehicle: { kind: "errand", standardReview },
    }));
    if (requested.nextAction !== "await") throw new Error(JSON.stringify(requested));
    await seedHostedReviewLaunch(errand.invocation.store, errand.invocation.workItem, requested.handle.admission, approvedAt);
    expect(requested.handle.admission).toMatchObject({ logicalPass: 2, lineage: { vehicleKind: "errand", vehicleIdentity: claimId, headSha },
      requirement: { reasons: standardReview.reasons } });
    const awaited = HostedAwaitPrintedResultSchema.parse(await invokeReview(errand, handleReviewHostedAwait, requested.action));
    if (awaited.state !== "findings" || awaited.responseSourceRef === undefined) throw new Error(JSON.stringify(awaited));
    const [finding] = awaited.findings;
    if (finding?.origin !== "review-thread") throw new Error("Expected the review thread.");
    const attemptRef = awaited.responseSourceRef;
    const { response, evidence, dispositionSetId } = await deferFinding(errand, { kind: "hosted", attemptRef },
      { findingId: finding.findingId, evidence: finding.url });
    if (response.state !== "ready-to-settle") throw new Error(JSON.stringify(response));
    await expect(errand.status()).resolves.toMatchObject({ state: "review-required" });
    const settled = HostedSettleCommandResultSchema.parse(await invokeReview(errand, handleReviewHostedSettle, {
      schemaVersion: 1, response: { attemptRef, dispositionSetId, findingId: finding.findingId }, target, fixTarget: null,
      actorIdentity: response.payload.hostedSettlementPlan.actorIdentity, disposition: "defer", reply: "Tracked for follow-up.",
      finding: { commentId: finding.commentId, threadId: finding.threadId },
    }));
    expect(settled).toMatchObject({ state: "settled", replyId: "456", threadId: finding.threadId });
    expect((await evidence.read(dispositionSetId))?.value).toMatchObject({
      settlement: { evidence: [{ findingId: finding.findingId, dispositionSetId, target, replyId: "456" }] },
    });
    await expect(errand.status()).resolves.toMatchObject({ state: "settled" });
    await expect(errand.git("rev-parse", "HEAD")).resolves.toBe(headSha);
    await expect(errand.git("status", "--porcelain")).resolves.toBe("");
  } finally {
    await errand.capture.finish();
  }
}, timeLimit("derived98527ms"));

/** Store a deferring approval of the current head as an older build wrote it, with the flag `true`. */
async function storeOlderApproval(errand: ErrandCheckout, source: ResponsePolicySource,
  finding: { findingId: string; evidence: string; channelAction?: "reply-and-resolve" }, outcomeKey: string) {
  const { dispositions, policyRequest } = await proposeDeferral(errand, source, finding);
  const { dispositionSet, approval } = dispositions;
  const evidence = createReviewEvidencePort(errand.invocation.store, errand.invocation.workItem);
  const seeded = await evidence.create({
    schemaVersion: 1, dispositionSet, approval, predecessorDispositionSetId: null, successorDispositionSetId: null,
    result: { outcomeKey, resultDigest: dispositionSet.resultDigest },
    binding: { kind: "errand", errand: { key: slug, claimId, branch } },
    ...(finding.channelAction === undefined ? {} : { settlement: {
      findingActions: [{ findingId: finding.findingId, disposition: "defer", channelAction: finding.channelAction }],
      evidence: [],
    } }),
    responsePolicyRequest: { ...policyRequest, frontlineActive: true },
  });
  expect(seeded.value.responsePolicyRequest).toMatchObject({ lane: "standard", frontlineActive: true });
  return { dispositions, policyRequest, evidence, dispositionSetId: dispositionSet.dispositionSetId };
}

it("replays an older local response while requiring a launched Errand review", async () => {
  const errand = await errandCheckout("delegated-agent", "errand-older-local");
  const { headSha } = errand;
  const prepared = LocalPrepareCommandEnvelopeSchema.parse(await invokeReview(errand, handleReviewLocalPrepare,
    { schemaVersion: 1, evaluatorIdentity: "evaluator-1", routingFacts }));
  if (prepared.state !== "ready") throw new Error(JSON.stringify(prepared));
  const attested = LocalAttestCommandEnvelopeSchema.parse(await invokeReview(errand, handleReviewLocalAttest, {
    ...localReviewResult(prepared.payload, "errand-local-review", [{
      findingId: "finding-1", severity: "minor", locus: "reviewed.txt:1", evidenceUrlOrId: "review:finding-1",
    }]), operationRef: prepared.payload.operationRef,
  }));
  if (attested.state !== "attested-current") throw new Error(JSON.stringify(attested));
  const source = { kind: "attested-local", receiptRef: attested.payload.receiptRef } as const;
  const older = await storeOlderApproval(errand, source, { findingId: "finding-1", evidence: "review:finding-1" },
    prepared.payload.operationId);
  await errand.capture.markSeeded();
  try {
    const response = printedRespond(await invokeReview(errand, handleReviewRespond,
      withReviewReport({ schemaVersion: 1, source, dispositions: older.dispositions, policyRequest: older.policyRequest })));
    expect(response).toMatchObject({ state: "already-settled", payload: { operationId: prepared.payload.operationId } });
    expect((await older.evidence.read(older.dispositionSetId))?.value.responsePolicyRequest)
      .toMatchObject({ frontlineActive: true, target: older.policyRequest.target });
    await expect(errand.status()).resolves.toMatchObject({ state: "review-required" });
    await expect(errand.git("rev-parse", "HEAD")).resolves.toBe(headSha);
    await expect(errand.git("status", "--porcelain")).resolves.toBe("");
  } finally {
    await errand.capture.finish();
  }
}, timeLimit("derived65685ms"));

it("settles an older hosted thread while requiring a launched Errand review", async () => {
  const errand = await errandCheckout("coderabbit-pr", "errand-older-hosted");
  const { headSha } = errand;
  const target = { repository, pullRequest, headSha };
  const requested = HostedRequestCommandResultSchema.parse(await invokeReview(errand, handleReviewHostedRequest, {
    schemaVersion: 1, provider: "coderabbit-pr", target, coverage: "complete", vehicle: { kind: "errand", standardReview },
  }));
  if (requested.nextAction !== "await") throw new Error(JSON.stringify(requested));
  const awaited = HostedAwaitPrintedResultSchema.parse(await invokeReview(errand, handleReviewHostedAwait, requested.action));
  if (awaited.state !== "findings" || awaited.responseSourceRef === undefined) throw new Error(JSON.stringify(awaited));
  const [finding] = awaited.findings;
  if (finding?.origin !== "review-thread") throw new Error("Expected the review thread.");
  const outcomes = await createReviewOutcomePort(errand.invocation.store, errand.invocation.workItem).list();
  if (outcomes.status !== "complete") throw new Error(outcomes.reason);
  const stored = outcomes.records.find(record => record.value.attemptId === hostedLaneAttemptId(requested.handle));
  if (stored === undefined) throw new Error("Expected the requested pass's stored outcome.");
  const attemptRef = awaited.responseSourceRef;
  const older = await storeOlderApproval(errand, { kind: "hosted", attemptRef },
    { findingId: finding.findingId, evidence: finding.url, channelAction: "reply-and-resolve" }, reviewOutcomeKey(stored.value));
  await errand.capture.markSeeded();
  try {
    const response = printedRespond(await invokeReview(errand, handleReviewRespond, withReviewReport({
      schemaVersion: 1, source: { kind: "hosted", attemptRef }, dispositions: older.dispositions, policyRequest: older.policyRequest,
    })));
    if (response.state !== "ready-to-settle") throw new Error(JSON.stringify(response));
    await expect(errand.status()).resolves.toMatchObject({ state: "review-required" });
    const settled = HostedSettleCommandResultSchema.parse(await invokeReview(errand, handleReviewHostedSettle, {
      schemaVersion: 1, response: { attemptRef, dispositionSetId: older.dispositionSetId, findingId: finding.findingId },
      target, fixTarget: null, actorIdentity: response.payload.hostedSettlementPlan.actorIdentity, disposition: "defer",
      reply: "Tracked for follow-up.", finding: { commentId: finding.commentId, threadId: finding.threadId },
    }));
    expect(settled).toMatchObject({ state: "settled", replyId: "456", threadId: finding.threadId });
    expect((await older.evidence.read(older.dispositionSetId))?.value).toMatchObject({
      responsePolicyRequest: { frontlineActive: true, target: older.policyRequest.target },
      settlement: { evidence: [{ findingId: finding.findingId, dispositionSetId: older.dispositionSetId, target, replyId: "456" }] },
    });
    await expect(errand.status()).resolves.toMatchObject({ state: "review-required" });
    await expect(errand.git("rev-parse", "HEAD")).resolves.toBe(headSha);
    await expect(errand.git("status", "--porcelain")).resolves.toBe("");
  } finally {
    await errand.capture.finish();
  }
}, timeLimit("derived65685ms"));

it("refuses an Errand's local preparation with its remedy beside competing frontline approvals", async () => {
  const errand = await errandCheckout("delegated-agent", "errand-frontline-roots");
  const historical = ReviewOutcomeSchema.parse(JSON.parse(frontlineCleanOutcome.bytes));
  await seedCompetingFrontlineApprovals(errand, ReviewOutcomeSchema.parse(frontlineOutcome({ target: historical.target,
    logicalPass: 2, maxPasses: 3, findings: [{
      findingId: "finding-1", severity: "major", locus: "reviewed.txt:1", evidenceUrlOrId: "finding-1", sourceOrdinal: 1,
    }] })));
  const output: string[] = [];
  const exits: number[] = [];
  await handleReviewLocalPrepare("-", { resolveRoot: () => errand.cwd,
    readText: async () => JSON.stringify({ schemaVersion: 1, evaluatorIdentity: "evaluator-1", routingFacts }),
    write: line => output.push(line), setExitCode: code => exits.push(code) }, undefined, errand.invocation);
  expect(exits, output.join("")).toEqual([1]);
  expect(JSON.parse(output.join(""))).toMatchObject({
    error: { code: "invalid-input", message: new FrontlineReviewWorkError().message },
    remedy: { text: new FrontlineReviewWorkError("Errand").remedy.text },
  });
}, timeLimit("derived65685ms"));

it.each([
  ["resume", handleReviewLocalResume],
  ["cancel", handleReviewLocalCancel],
] as const)("refuses an Errand's prepared local review's %s with its remedy beside competing frontline approvals",
  async (_command, handler) => {
    const errand = await errandCheckout("delegated-agent", `errand-frontline-roots-${_command}`);
    const prepared = LocalPrepareCommandEnvelopeSchema.parse(await invokeReview(errand, handleReviewLocalPrepare,
      { schemaVersion: 1, evaluatorIdentity: "evaluator-1", routingFacts }));
    if (prepared.state !== "ready") throw new Error(JSON.stringify(prepared));
    const historical = ReviewOutcomeSchema.parse(JSON.parse(frontlineCleanOutcome.bytes));
    await seedCompetingFrontlineApprovals(errand, ReviewOutcomeSchema.parse(frontlineOutcome({ target: historical.target,
      logicalPass: 2, maxPasses: 3, findings: [{
        findingId: "finding-1", severity: "major", locus: "reviewed.txt:1", evidenceUrlOrId: "finding-1", sourceOrdinal: 1,
      }] })));
    const output: string[] = [];
    const exits: number[] = [];
    await handler("-", { resolveRoot: () => errand.cwd, readText: async () => JSON.stringify({ schemaVersion: 1,
      operationId: prepared.payload.operationId, operationRef: prepared.payload.operationRef }),
    write: line => output.push(line), setExitCode: code => exits.push(code) }, undefined, errand.invocation);
    expect(exits, output.join("")).toEqual([1]);
    expect(JSON.parse(output.join(""))).toMatchObject({
      error: { code: "invalid-input", message: new FrontlineReviewWorkError().message },
      remedy: { text: new FrontlineReviewWorkError("Errand").remedy.text },
    });
  }, timeLimit("derived65685ms"));

/** Two clones each approve one frontline pass without seeing the other; the merge leaves two roots and no selector. */
async function seedCompetingFrontlineApprovals(errand: ErrandCheckout, outcome: ReturnType<typeof ReviewOutcomeSchema.parse>) {
  const owner = errand.invocation.workItem;
  const approval = (disposition: "fix" | "defer") => {
    const value = reviewEvidenceFixture(outcome, disposition);
    return { reference: recordReferences["review/evidence"](owner, value.dispositionSet.dispositionSetId),
      content: JSON.stringify(value) };
  };
  const syncingStore = (checkoutRoot: string) => createRefStore({
    ...createDefaultRefStorePorts({ checkoutRoot, backingRepository: async () => null }), identity: async () => identity });
  // Each checkout's separate store directory syncs its state through the shared bare repository.
  const syncThroughOrigin = async (storeDir: string) => {
    await errand.git(`--git-dir=${storeDir}`, "remote", "add", "backing", errand.origin);
    await errand.git(`--git-dir=${storeDir}`, "config", "remote.backing.arc-state", "push");
  };
  await syncThroughOrigin(join(await errand.git("rev-parse", "--path-format=absolute", "--git-common-dir"), "arc", "store"));
  const local = syncingStore(errand.cwd);
  await seedStore(errand.cwd, identity, [{ reference: recordReferences["review/outcome"](owner, reviewOutcomeKey(outcome)),
    content: JSON.stringify(outcome) }]);
  success(await local.push());
  const other = await mkdtemp(join(tmpdir(), "arc-errand-other-"));
  onTestFinished(() => rm(other, { recursive: true, force: true }));
  await errand.git("clone", "--quiet", "--config", `arc.identity=${identity}`, "--config", "user.name=Test User",
    "--config", "user.email=test@example.com", errand.origin, other);
  const otherStoreDir = join(other, ".git", "arc", "store");
  await errand.git("init", "--quiet", "--bare", "--ref-format=reftable", "--object-format=sha1", otherStoreDir);
  await syncThroughOrigin(otherStoreDir);
  const remote = syncingStore(other);
  success(await remote.pull());
  await seedStore(other, identity, [approval("defer")]);
  success(await remote.push());
  await seedStore(errand.cwd, identity, [approval("fix")]);
  success(await local.pull());
}

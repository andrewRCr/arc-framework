import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { expect, it, onTestFinished } from "vitest";

import {
  handleReviewHostedAwait, handleReviewHostedRequest, handleReviewHostedSettle,
  handleReviewLocalAttest, handleReviewLocalPrepare, handleReviewReduce, handleReviewRespond,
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
import {
  LocalAttestEnvelopeSchema, LocalPrepareEnvelopeSchema, ReduceEnvelopeSchema, RespondEnvelopeSchema,
} from "../../src/scripts/review-gate/core/review-command-envelope.js";
import { HostedAwaitCommandResultSchema } from "../../src/scripts/review-gate/hosted/await.js";
import type { HostedProcessRunner } from "../../src/scripts/review-gate/hosted/gh-process.js";
import { HostedRequestResultSchema } from "../../src/scripts/review-gate/hosted/request.js";
import { HostedSettleResultSchema } from "../../src/scripts/review-gate/hosted/settle.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import type { StandardReviewObligationProjection } from "../../src/scripts/review-gate/policy/standard-review-projection-schema.js";
import { readErrandRoutedObligation } from "../../src/scripts/review-gate/status-errand.js";
import { withReviewReport } from "../fixtures/review-report-input.js";
import { reviewEvidenceFixture } from "../fixtures/review-evidence.js";
import { hostedOutcome, localOutcome } from "../fixtures/review-outcome.js";
import { responsePolicyRequest, type ResponsePolicySource } from "../fixtures/review-response-policy.js";
import { frontlineCleanOutcome, frontlineSkipDecision } from "../fixtures/stored-frontline/outcomes-and-decisions.js";
import { localReviewResult } from "../helpers/in-process-review.js";
import { makeGitExec } from "../helpers/integration.js";
import { setupWorktreeSiblings } from "../helpers/multi-clone.js";
import { beginReviewRecordCapture } from "../helpers/review-record-capture.js";
import { seedStore } from "../helpers/store/seed-store.js";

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

async function errandCheckout(source: ReviewSource) {
  const { sibling: cwd, origin, cleanup } = await setupWorktreeSiblings({ siblingBranch: branch });
  onTestFinished(cleanup);
  const nativeExec = makeGitExec(cwd);
  const git = async (...args: string[]) => (await nativeExec("git", args, { cwd })).stdout.trim();
  await git("config", "arc.identity", identity);
  const hostUrl = `https://github.com/${repository}.git`;
  await git("config", `url.${origin}.insteadOf`, hostUrl);
  await git("remote", "set-url", "origin", hostUrl);
  const system = join(cwd, ".arc", "system");
  const methods = join(system, "methods");
  await mkdir(methods, { recursive: true });
  await writeFile(join(system, "arc-config.yml"), `branch.base: main\nreview.standard_sources: [${source}]\n`);
  const method = "code-review-frontline";
  await writeFile(join(methods, `${method}.md`),
    `---\nname: ${method}\ndescription: Advisory review\nactive: true\noverride-active: false\n---\n`);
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
  const capture = await beginReviewRecordCapture(cwd, `errand-${source}`, `refs/arc/work/${owner.uid}`);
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
  return { cwd, git, capture, invocation, status, headSha, hostedRunner };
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

async function deferFinding(errand: ErrandCheckout, source: ResponsePolicySource, finding: { findingId: string; evidence: string }) {
  const proposed = RespondEnvelopeSchema.parse(await invokeReview(errand, handleReviewRespond, withReviewReport({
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
  const policyRequest = await responsePolicyRequest(errand.cwd, source, repository);
  expect(policyRequest).toMatchObject({ frontlineActive: false, target: { headSha: errand.headSha } });
  expect(policyRequest.standardReview.reasons).not.toContain("frontline-inactive");
  const response = RespondEnvelopeSchema.parse(await invokeReview(errand, handleReviewRespond,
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
    const prepared = LocalPrepareEnvelopeSchema.parse(await invokeReview(errand, handleReviewLocalPrepare,
      { schemaVersion: 1, evaluatorIdentity: "evaluator-1", routingFacts }));
    if (prepared.state !== "ready") throw new Error(JSON.stringify(prepared));
    expect(prepared.payload).toMatchObject({
      target: { headSha }, request: { logicalPass: 2, carrier: { kind: "local-change-set", errandClaimId: claimId } },
    });
    const attested = LocalAttestEnvelopeSchema.parse(await invokeReview(errand, handleReviewLocalAttest, {
      ...localReviewResult(prepared.payload, "errand-local-review", [{
        findingId: "finding-1", severity: "minor", locus: "reviewed.txt:1", evidenceUrlOrId: "review:finding-1",
      }]), operationRef: prepared.payload.operationRef,
    }));
    expect(attested).toMatchObject({ state: "attested-current", nextAction: "reduce" });
    const reduced = ReduceEnvelopeSchema.parse(await invokeReview(errand, handleReviewReduce,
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
}, 60_000);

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
    const requested = HostedRequestResultSchema.parse(await invokeReview(errand, handleReviewHostedRequest, {
      schemaVersion: 1, provider: "coderabbit-pr", target, coverage: "complete", vehicle: { kind: "errand", standardReview },
    }));
    if (requested.nextAction !== "await") throw new Error(JSON.stringify(requested));
    expect(requested.handle.admission).toMatchObject({ logicalPass: 2, lineage: { vehicleKind: "errand", vehicleIdentity: claimId, headSha },
      requirement: { reasons: standardReview.reasons } });
    const awaited = HostedAwaitCommandResultSchema.parse(await invokeReview(errand, handleReviewHostedAwait, requested.action));
    if (awaited.state !== "findings" || awaited.responseSourceRef === undefined) throw new Error(JSON.stringify(awaited));
    const [finding] = awaited.findings;
    if (finding?.origin !== "review-thread") throw new Error("Expected the review thread.");
    const attemptRef = awaited.responseSourceRef;
    const { response, evidence, dispositionSetId } = await deferFinding(errand, { kind: "hosted", attemptRef },
      { findingId: finding.findingId, evidence: finding.url });
    if (response.state !== "ready-to-settle") throw new Error(JSON.stringify(response));
    await expect(errand.status()).resolves.toMatchObject({ state: "review-required" });
    const settled = HostedSettleResultSchema.parse(await invokeReview(errand, handleReviewHostedSettle, {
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
}, 60_000);

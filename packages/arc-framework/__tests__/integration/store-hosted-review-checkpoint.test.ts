import { verificationTaskList } from "../fixtures/verification-task.js";
import { githubBranchWithoutClassicRules } from "../helpers/github-branch-rules.js";
import { chmod, mkdir, writeFile } from "node:fs/promises";
import { delimiter, join } from "node:path";
import { expect, it, onTestFinished, vi } from "vitest";
import { z } from "zod";
import { handleIntegrationCheckpoint } from "../../src/handlers/integration.js";
import { handleReviewHostedAwait, handleReviewHostedRequest, handleReviewHostedSettle, handleReviewRespond } from "../../src/handlers/review.js";
import { SlugSchema } from "../../src/lib/kernel/index.js";
import { createRefStore } from "../../src/lib/store/create.js";
import { createDefaultRefStorePorts } from "../../src/lib/store/default-ports.js";
import { recordReferences } from "../../src/lib/store/identity.js";
import { reviewDecisionKey } from "../../src/lib/store/kinds/review/decision/key.js";
import { createReviewDecisionPort } from "../../src/lib/store/kinds/review/decision/access.js";
import { createReviewEvidencePort } from "../../src/lib/store/kinds/review/evidence/access.js";
import { writeSubmissionBoundary } from "../../src/lib/store/kinds/review/integration-boundary/access.js";
import { createReviewOutcomePort } from "../../src/lib/store/kinds/review/outcome/access.js";
import { reviewOutcomeKey } from "../../src/lib/store/kinds/review/outcome/key.js";
import { projectIdentityRecord } from "../../src/lib/store/project-identity.js";
import { checkpointIntegration } from "../../src/scripts/integration/checkpoint.js";
import { createIntegrationCheckpointDependencies } from "../../src/scripts/integration/checkpoint-composition.js";
import { approveDispositionState } from "../../src/scripts/review-gate/core/dispositions.js";
import { hostedLaneAttemptId } from "../../src/scripts/review-gate/hosted/request.js";
import { createSingletonStandardReviewReservation } from "../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { projectReviewPolicyCommandRequest } from "../../src/scripts/review-gate/policy/review-policy-command-projection.js";
import { ReviewPolicyBoundRequestSchema } from "../../src/scripts/review-gate/policy/review-policy-driver.js";
import { STANDARD_REVIEW_RUBRIC_IDENTITY } from "../../src/scripts/review-gate/policy/standard-review.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { readSingletonPublicationReadiness } from "../../src/scripts/review-gate/runtime/readiness-binding.js";
import { SingletonPublicationBoundarySchema } from "../../src/lib/store/kinds/review/integration-boundary/singleton.js";
import { resolveReviewStatus } from "../../src/scripts/review-gate/status.js";
import { createReviewStatusPort } from "../../src/scripts/review-gate/status-composition.js";
import { withReviewReport } from "../fixtures/review-report-input.js";
import { frontlineActiveStandardEvidence } from "../fixtures/stored-frontline/evidence.js";
import { frontlineCleanOutcome, frontlineSkipDecision } from "../fixtures/stored-frontline/outcomes-and-decisions.js";
import { makeGitExec } from "../helpers/integration.js";
import { makeMetaFixture } from "../helpers/meta-fixture.js";
import { setupMultiClone } from "../helpers/multi-clone.js";
import { beginReviewRecordCapture } from "../helpers/review-record-capture.js";
import { seedStore } from "../helpers/store/seed-store.js";
import { seedWorkUnit, seededWorkUnitSubject } from "../helpers/store/seed-work-unit.js";
import { HostedAwaitPrintedResultSchema, HostedRequestCommandResultSchema, HostedSettleCommandResultSchema } from "../../src/scripts/review-gate/hosted/hosted-continuations.js";
import { IntegrationCheckpointPrintedResultSchema } from "../../src/scripts/integration/checkpoint-continuation.js";
import { printedRespond } from "../helpers/printed-respond.js";

const workUnit = SlugSchema.parse("example");
const olderApproval = frontlineActiveStandardEvidence.expected;
const identity = SlugSchema.parse(olderApproval.approval.approvedBy);
const repository = "owner/repository";
const branch = "feat/example";
const pullRequest = 41;
const provider = "coderabbit-pr";
async function hostedReviewCheckout() {
  const { cloneB: cwd, origin, cleanup } = await setupMultiClone();
  onTestFinished(cleanup);
  const exec = makeGitExec(cwd);
  const git = async (...args: string[]) => (await exec("git", args, { cwd })).stdout.trim();
  await git("config", "arc.identity", identity);
  const hostUrl = `https://github.com/${repository}.git`;
  await git("config", `url.${origin}.insteadOf`, hostUrl);
  await git("remote", "set-url", "origin", hostUrl);
  const system = join(cwd, ".arc", "system");
  await mkdir(system, { recursive: true });
  await writeFile(join(system, "arc-config.yml"), `branch.base: main\narchive.cadence: manual\nreview.standard_sources: [${provider}]\n`);
  await writeFile(join(cwd, ".gitignore"), ".arc/system/.internal/\n.arc/user/\n");
  await git("add", ".");
  await git("commit", "-m", "Configure review");
  await git("push", "origin", "main");
  await git("switch", "-c", branch);
  await writeFile(join(cwd, "implementation.ts"), "export const value = true;\n");
  await git("add", "implementation.ts");
  await git("commit", "-m", "Implement example");
  await git("push", "origin", branch);

  await seedStore(cwd, identity, [projectIdentityRecord(frontlineCleanOutcome.expected.target.repositoryId)]);
  const { meta } = await seedWorkUnit(cwd, workUnit, {
    identity, branch, bind: cwd, taskList: `${verificationTaskList("x")}\n## Success Criteria\n`,
    records: [{ kind: "work-item/spec", content: "# Design\n" }],
    content: `${makeMetaFixture(workUnit, {
      state: "Integrating", owner: identity, branch, workClass: "Light", taskList: "tasks-example.md", design: ["spec-example.md"],
    })}\n`
      + "## Completion Notes\n\nDelivered the implementation and completed verification.\n",
  });
  const owner = meta.reference.owner;
  const capture = await beginReviewRecordCapture(cwd, "hosted-review-checkpoint", `refs/arc/work/${seededWorkUnitSubject(meta).uid}`);
  await seedStore(cwd, identity, [
    { reference: recordReferences["review/outcome"](owner, frontlineCleanOutcome.expected.attemptId),
      content: frontlineCleanOutcome.bytes },
    { reference: recordReferences["review/decision"](owner, reviewDecisionKey(frontlineSkipDecision.expected)),
      content: frontlineSkipDecision.bytes },
  ]);
  const store = createRefStore(createDefaultRefStorePorts({ checkoutRoot: cwd, backingRepository: async () => null }));
  return { cwd, git, capture, ownerUid: seededWorkUnitSubject(meta).uid, access: { store, owner }, invocation: { cwd, exec, store, workItem: owner } };
}

/** Exercise the real GitHub and provider adapters against one fixed PR and a request-bound review. */
async function installHostedReview(cwd: string, headSha: string, baseSha: string) {
  const bin = join(cwd, ".git", "review-host");
  const script = join(bin, "gh");
  const api = `repos/${repository}`;
  const pull = `${api}/pulls/${pullRequest}`;
  const issue = `${api}/issues/${pullRequest}/comments`;
  const url = `https://github.com/${repository}/pull/${pullRequest}`;
  const merge = "a".repeat(40);
  const request = {
    node_id: "IC_request", html_url: `${url}#issuecomment-1`, user: { id: 1 }, body: "@coderabbitai full review",
    created_at: "2026-10-19T12:58:00Z", updated_at: "2026-10-19T12:58:00Z",
  };
  const review = {
    node_id: "PRR_review", html_url: `${url}#pullrequestreview-2`, user: { id: 136622811 },
    state: "APPROVED", commit_id: headSha, body: "**Actionable comments posted: 1**", submitted_at: "2026-10-19T12:59:00Z",
  };
  const pageInfo = { hasNextPage: false, endCursor: null };
  const thread = { id: "PRRT_finding", isResolved: false, comments: { pageInfo, nodes: [{
    fullDatabaseId: 123, body: "_🟡 Minor_\n\nAdd a usage example.", url: `${url}#discussion_r123`,
    path: "implementation.ts", line: 1, commit: { oid: headSha }, pullRequestReview: { id: review.node_id },
    replyTo: null, author: { databaseId: 136622811 },
  }] } };
  const responses = {
    "repo:view": { nameWithOwner: repository },
    "pr:list": [{ number: pullRequest, url, state: "OPEN", baseRefName: "main", headRefName: branch, headRefOid: headSha }],
    "pr:checks": [{ name: "merge-ok", state: "SUCCESS", bucket: "pass" }],
    [`api:${pull}`]: { number: pullRequest, state: "open", merged: false, draft: false, mergeable: true,
      mergeable_state: "clean", rebaseable: true, merge_commit_sha: merge, head: { ref: branch, sha: headSha, repo: { full_name: repository } },
      base: { ref: "main", sha: baseSha, repo: { full_name: repository } } },
    [`api:${api}`]: { allow_merge_commit: true, allow_squash_merge: false, allow_rebase_merge: false },
    [`api:${api}/commits/${merge}`]: { parents: [{ sha: baseSha }, { sha: headSha }] },
    [`api:${api}/branches/main`]: { protected: false },
    [`api:${api}/rules/branches/main?per_page=100`]: [[]],
    [`api:${api}/commits/${headSha}/check-runs?filter=all&per_page=100`]: [{ check_runs: [] }],
    [`api:${api}/commits/${headSha}/statuses?per_page=100`]: [[]],
    "api:user": { id: 1 },
    "graphql:branch": githubBranchWithoutClassicRules,
    "api:graphql": { data: { repository: { pullRequest: { reviewDecision: null,
      reviewThreads: { nodes: [], pageInfo },
      latestOpinionatedReviews: { nodes: [] },
    } } } },
  };
  await mkdir(bin, { recursive: true });
  const host = [
    "#!/usr/bin/env node",
    "const { existsSync, readFileSync, writeFileSync } = require('node:fs');",
    `const posted = ${JSON.stringify(join(bin, "request-posted"))};`,
    `const reply = ${JSON.stringify(join(bin, "review-reply"))};`,
    `const resolved = ${JSON.stringify(join(bin, "review-resolved"))};`,
    `const request = ${JSON.stringify(request)};`,
    `const review = ${JSON.stringify(review)};`,
    `const thread = ${JSON.stringify(thread)};`,
    `const responses = ${JSON.stringify(responses)};`,
    "const args = process.argv.slice(2);",
    "const route = args[1] === '--paginate' ? 'api:' + args[3] : args[1] === 'graphql' && args.includes('branch=main')",
    "  ? 'graphql:branch' : args.slice(0, 2).join(':');",
    `if (route === ${JSON.stringify(`api:${issue}`)} && args.includes('body=' + request.body)) {`,
    "  if (existsSync(posted)) throw new Error('Duplicate hosted review request');",
    "  writeFileSync(posted, '', { flag: 'wx' });",
    "  responses[route] = request;",
    "}",
    `if (route === ${JSON.stringify(`api:${issue}?per_page=100`)}) responses[route] = [existsSync(posted) ? [request] : []];`,
    `if (route === ${JSON.stringify(`api:${pull}/reviews?per_page=100`)}) responses[route] = [existsSync(posted) ? [review] : []];`,
    `if (route === ${JSON.stringify(`api:${pull}/comments/123/replies`)}) {`,
    "  const body = args.find(arg => arg.startsWith('body='));",
    "  if (body === undefined) throw new Error('Missing reply body');",
    "  writeFileSync(reply, body.slice('body='.length), { flag: 'wx' });",
    "  responses[route] = { id: 222 };",
    "}",
    `if (route === ${JSON.stringify(`api:${pull}/comments?per_page=100`)}) responses[route] = [existsSync(reply)`,
    "  ? [{ id: 222, in_reply_to_id: 123, user: { id: 1 }, body: readFileSync(reply, 'utf8') }] : []];",
    "if (route === 'api:graphql' && existsSync(posted)) {",
    "  if (args.some(arg => arg.includes('resolveReviewThread'))) {",
    "    if (!args.includes('id=' + thread.id) || !existsSync(reply)) throw new Error('Unexpected thread resolution');",
    "    writeFileSync(resolved, '', { flag: 'wx' });",
    "    responses[route] = { data: { resolveReviewThread: { thread: { id: thread.id, isResolved: true } } } };",
    "  } else {",
    "    thread.isResolved = existsSync(resolved);",
    "    responses[route].data.repository.pullRequest.reviewThreads.nodes.push(thread);",
    "  }",
    "}",
    "if (!Object.hasOwn(responses, route)) throw new Error('Unexpected gh invocation: ' + args.join(' '));",
    "process.stdout.write(JSON.stringify(responses[route]) + '\\n');",
    "",
  ].join("\n");
  await writeFile(script, host);
  await chmod(script, 0o755);
  // Windows runs no shebang script; the command shim it resolves from PATH runs the same script.
  if (process.platform === "win32") {
    await writeFile(join(bin, "gh.cjs"), host);
    await writeFile(join(bin, "gh.cmd"), `@"${process.execPath}" "%~dp0gh.cjs" %*\r\n`);
  }
  vi.stubEnv("PATH", `${bin}${delimiter}${process.env.PATH ?? ""}`);
  onTestFinished(() => { vi.unstubAllEnvs(); });
}

type ReviewHandler = typeof handleReviewHostedRequest | typeof handleReviewHostedAwait
  | typeof handleReviewHostedSettle | typeof handleReviewRespond;

it("replays a stored hosted review approval and discharges the original admission at the checkpoint", async () => {
  const { cwd, git, capture, ownerUid, access, invocation } = await hostedReviewCheckout();
  const headSha = await git("rev-parse", "HEAD");
  await installHostedReview(cwd, headSha, await git("rev-parse", "main"));
  const changeRequest = { repository, pullRequest };
  const target = { ...changeRequest, headSha };
  const rubric = STANDARD_REVIEW_RUBRIC_IDENTITY;
  const reservation = createSingletonStandardReviewReservation({
    ownerUid, repository, headSha, sourceId: provider, sources: [provider],
    obligation: { obligation: "required", reasons: ["sensitive-change-set"], retrigger: "full-final", count: 1,
      rubricVersion: rubric.version, rubricDigest: rubric.digest },
  });
  const { family } = createReviewCompositionContext(invocation);
  const readiness = await readSingletonPublicationReadiness({ store: access.store, workItem: access.owner,
    repositoryId: frontlineCleanOutcome.expected.target.repositoryId, inFlight: family.ports.inFlight });
  if (readiness.status !== "complete") throw new Error(readiness.condition);
  await writeSubmissionBoundary(cwd, SingletonPublicationBoundarySchema.parse({
    schemaVersion: 3, mode: "integration-boundary", workUnit, ownerUid, headSha,
    locus: "publication-claimed", readinessBinding: readiness.digest, reservation,
    nextAction: { kind: "continue-publication", command: `git push origin ${branch}`, interactionText: "Continue integration." },
  }), null, access);

  const invoke = async (handler: ReviewHandler, request: unknown) => {
    let output = "";
    const exits: number[] = [];
    await handler("-", {
      resolveRoot: () => cwd, readText: async () => JSON.stringify(request),
      write: text => { output += text; }, setExitCode: code => exits.push(code),
    }, undefined, invocation);
    expect(exits, output).toEqual([]);
    return JSON.parse(output) as unknown;
  };
  const checkpoint = async () => {
    let output = "";
    const exits: number[] = [];
    const previousCwd = process.cwd();
    process.chdir(cwd);
    try {
      await handleIntegrationCheckpoint(workUnit, {}, undefined, {
        resolveRoot: () => cwd, write: text => { output += text; }, setExitCode: code => exits.push(code),
      }, invocation);
    } finally {
      process.chdir(previousCwd);
    }
    expect(exits, output).toEqual([]);
    return IntegrationCheckpointPrintedResultSchema.parse(JSON.parse(output));
  };
  const status = await resolveReviewStatus({ target: { repository, headRef: branch, headSha } }, createReviewStatusPort(invocation));
  if (status.nextAction !== "review-hosted-request") throw new Error(JSON.stringify(status));
  expect(status.action).toMatchObject({ provider, target, coverage: "complete" });
  const requested = HostedRequestCommandResultSchema.parse(await invoke(handleReviewHostedRequest, {
    ...status.action, launch: { schemaVersion: 1, purpose: "follow-up", marks: [], criteriaReaderUnavailable: true },
  }));
  if (requested.nextAction !== "await") throw new Error(JSON.stringify(requested));
  const { handle } = requested;
  expect(handle).toMatchObject({ provider, target, admission: {
    lineage: { kind: "head-bound", vehicleKind: "singleton", vehicleIdentity: ownerUid, headSha },
  } });
  const operationId = hostedLaneAttemptId(handle);
  const awaited = HostedAwaitPrintedResultSchema.parse(await invoke(handleReviewHostedAwait, requested.action));
  if (awaited.state !== "findings" || awaited.responseSourceRef === undefined || awaited.hostedResultId === undefined) {
    throw new Error(JSON.stringify(awaited));
  }
  expect(awaited.handle).toEqual(handle);
  const outcome = createReviewOutcomePort(access.store, access.owner);
  const outcomes = await outcome.list();
  if (outcomes.status !== "complete") throw new Error(outcomes.reason);
  const storedOutcome = outcomes.records.find(record => record.value.attemptId === operationId);
  if (storedOutcome === undefined) throw new Error("Expected the original admission's stored outcome.");
  expect(storedOutcome.value).toMatchObject({
    lane: "standard", outcome: "findings",
    hosted: { admission: handle.admission, target, sealedResult: { hostedResultId: awaited.hostedResultId } },
  });
  const [finding] = awaited.findings;
  if (finding?.origin !== "review-thread") throw new Error("Expected the posted review's thread.");
  expect(finding.severity).toBe("minor");
  const source = { kind: "hosted", attemptRef: awaited.responseSourceRef } as const;
  const proposed = printedRespond(await invoke(handleReviewRespond, withReviewReport({
    schemaVersion: 1, source, proposal: {
      severityGatingPolicy: { minorGating: "record-only" },
      findings: [{
        findingId: finding.findingId, sourceVerification: "verified", verifiedSeverity: "minor", disposition: "defer",
        verificationRefs: [finding.url], title: "Add a usage example", issue: "The exported value has no usage example.",
        rationale: "The example can follow without changing the implementation.",
        recommendation: "Document how to use the exported value.", openQuestions: [],
      }],
    },
  })));
  if (proposed.state !== "awaiting-approval") throw new Error(JSON.stringify(proposed));
  const dispositions = approveDispositionState({
    proposed: proposed.payload.proposal, approvedBy: identity, approvedAt: olderApproval.approval.approvedAt,
  });
  const { dispositionSet, approval } = dispositions;
  const policyRequest = projectReviewPolicyCommandRequest(z.object(ReviewPolicyBoundRequestSchema.unwrap().shape).parse({
    schemaVersion: 1, lane: "standard", frontlineActive: false,
    target, standardReview: reservation.obligation, completedPasses: 1,
    attempts: [{ sourceId: provider, outcome: "findings", reviewOperationId: operationId }],
  }));
  const evidence = createReviewEvidencePort(access.store, access.owner);
  const seeded = await evidence.create({
    schemaVersion: 1, dispositionSet, approval, predecessorDispositionSetId: null, successorDispositionSetId: null,
    result: { outcomeKey: reviewOutcomeKey(storedOutcome.value), resultDigest: dispositionSet.resultDigest },
    binding: { kind: "singleton", singleton: { workUnit, uid: ownerUid, headSha } },
    settlement: {
      findingActions: [{ findingId: finding.findingId, disposition: "defer", channelAction: "reply-and-resolve" }],
      evidence: [],
    },
    responsePolicyRequest: {
      ...policyRequest, frontlineActive: olderApproval.responsePolicyRequest.frontlineActive,
    },
  });
  expect(seeded.value.responsePolicyRequest).toMatchObject({ lane: "standard", frontlineActive: true });
  expect(seeded.value.policyProjectionPending).toBeUndefined();
  await capture.markSeeded();

  try {
    const pending = await checkpoint();
    expect(pending, JSON.stringify(pending)).toMatchObject({ state: "blocked", reason: "hosted-reservation-pending" });
    const response = printedRespond(await invoke(handleReviewRespond, withReviewReport({
      schemaVersion: 1, source, dispositions, policyRequest,
    })));
    if (response.state !== "ready-to-settle") throw new Error(JSON.stringify(response));
    expect(response.payload).toMatchObject({ operationId, hostedSettlementPlan: {
      actorIdentity: handle.admission.actorIdentity, beforeFixFindingIds: [finding.findingId], afterFixFindingIds: [],
    } });
    expect(response.payload.policyRequest).toEqual(policyRequest);
    const settlementRef = { attemptRef: source.attemptRef, dispositionSetId: dispositionSet.dispositionSetId,
      findingId: finding.findingId };
    const settled = HostedSettleCommandResultSchema.parse(await invoke(handleReviewHostedSettle, {
      schemaVersion: 1, response: settlementRef, target: handle.target, fixTarget: null,
      actorIdentity: response.payload.hostedSettlementPlan.actorIdentity,
      finding: { commentId: finding.commentId, threadId: finding.threadId },
      disposition: "defer", reply: "Tracked for follow-up.",
    }));
    expect(settled).toMatchObject({ state: "settled", response: settlementRef, threadId: finding.threadId, replyId: "222" });
    const resolved = await evidence.read(dispositionSet.dispositionSetId);
    expect(resolved?.value).toMatchObject({
      result: seeded.value.result, dispositionSet, approval,
      settlement: { evidence: [{ dispositionSetId: dispositionSet.dispositionSetId, findingId: finding.findingId,
        target: handle.target, threadId: finding.threadId, channelAction: "reply-and-resolve", replyId: "222" }] },
    });
    expect(resolved?.value.responsePolicyRequest).toEqual(seeded.value.responsePolicyRequest);
    expect(resolved?.value.policyProjectionPending).toBeUndefined();

    const dependencies = createIntegrationCheckpointDependencies(invocation);
    const stale = await checkpointIntegration({ schemaVersion: 1, workUnit }, { ...dependencies,
      composeSettlementPlan: async input => {
        const plan = await dependencies.composeSettlementPlan(input);
        await createReviewDecisionPort(access.store, access.owner).create({ ...frontlineSkipDecision.expected,
          decidedBy: identity, decidedAt: "2026-10-19T13:01:00Z", basis: null,
          choice: { kind: "withdrawal", decisionKey: reviewDecisionKey(frontlineSkipDecision.expected) } });
        return plan;
      },
    });
    expect(stale).toMatchObject({ state: "recompose-required", reason: "publication-readiness-moved" });
    expect(stale).not.toHaveProperty("payload.checkpointHandle");

    const ready = await checkpoint();
    expect(ready, JSON.stringify(ready)).toMatchObject({ state: "ready", payload: {
      approvedHead: headSha,
      statusSummary: { changeRequest: target },
      requirementSummary: { requirements: expect.arrayContaining([
        expect.objectContaining({ id: "hosted-review-reservation", state: "satisfied", detail: expect.stringContaining(provider) }),
      ]) },
    } });
    expect(await git("rev-parse", "HEAD")).toBe(headSha);
    expect(await git("status", "--porcelain")).toBe("");
  } finally {
    await capture.finish();
  }
}, 120_000);

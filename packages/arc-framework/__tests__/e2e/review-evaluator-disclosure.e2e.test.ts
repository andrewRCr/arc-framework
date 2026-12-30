/** Through the built CLI, attest records, stops or refuses a local result by what its evaluator disclosed. */
import { access, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { afterAll, describe, expect, it, onTestFailed, onTestFinished } from "vitest";

import { gitExec } from "../../src/lib/io-context.js";
import type { EvaluatorDisclosure } from "../../src/scripts/review-gate/core/evaluator-disclosure.js";
import type { LocalReviewEvaluatorResult } from "../../src/scripts/review-gate/core/local-review-result.js";
import type { ReviewScopeMode } from "../../src/scripts/review-gate/core/review-primitives.js";
import { LocalForwardReviewReceiptStore } from "../../src/scripts/review-gate/hosts/local/receipt-store.js";
import { createReviewCompositionContext } from "../../src/scripts/review-gate/runtime/composition-context.js";
import { readLocalReviewReceipts } from "../../src/scripts/review-gate/runtime/local-outcome-receipts.js";
import { LocalPrepareRequestSchema } from "../../src/scripts/review-gate/runtime/local-prepare-request.js";
import { resolveLocalReviewInvocation } from "../../src/scripts/review-gate/runtime/local-review-invocation.js";
import { answeredStatements, evaluatorDisclosure } from "../fixtures/evaluator-disclosure.js";
import { useInRepoStoreForEach } from "../helpers/in-repo-store-override.js";
import { localReviewResult } from "../helpers/in-process-review.js";
import {
  approvedRejection,
  continuation,
  invoke,
  launchSizing,
  localPrepareRequest,
  prepareLocal,
  seedReviewWorkUnit,
  type LocalPreparePayload,
  type ReductionFindingsPayload,
} from "../helpers/review-protocol.js";
import { timeLimit } from "../helpers/time-limit.js";
import { cleanupTempDir, createTempRepo, git, runArcWithStdin } from "./helpers.js";

const REVIEW_TIMEOUT_MS = timeLimit("derived98527ms");
const ACCEPTED_AT = "2026-12-10T18:00:00Z";
const ATTEST = ["review", "local", "attest", "-", "--json"];
const FIX_NOTE = "Keep the retry loop around the read.";
const PREFERRED_FIX = evaluatorDisclosure({ given: [{ kind: "preferred-fixes", note: FIX_NOTE }] });
const FINDING = { findingId: "finding-1", severity: "major", locus: "reviewed.txt:1", evidenceUrlOrId: "review:finding-1" };

function operation(prepared: LocalPreparePayload) {
  return { schemaVersion: 1, ...continuation(prepared) };
}

function report(prepared: LocalPreparePayload, reviewRunId: string,
  disclosure: EvaluatorDisclosure | undefined, findings: readonly typeof FINDING[] = []) {
  const request = localReviewResult(prepared, reviewRunId, findings);
  return { ...(request.result as LocalReviewEvaluatorResult), disclosure };
}

function acceptance(resultDigest: string, acceptedBy = "test-user") {
  return { acceptedBy, acceptedAt: ACCEPTED_AT, resultDigest };
}

async function reviewStores(root: string, prepared: LocalPreparePayload) {
  const invocation = await resolveLocalReviewInvocation({ cwd: root, exec: gitExec });
  const { family, publisher } = createReviewCompositionContext(invocation);
  const receiptStore = new LocalForwardReviewReceiptStore(publisher, prepared.target.repositoryId);
  const receipts = () => readLocalReviewReceipts({
    receiptStore,
    ...(family.mode === "stored" ? { outcomes: family.ports.outcomes } : {}),
  }, prepared.target.targetId);
  return { receipts, operations: family.ports.inFlight };
}

async function pendingReview(root: string, prepared: LocalPreparePayload, scopeMode?: ReviewScopeMode) {
  const { receipts, operations } = await reviewStores(root, prepared);
  const read = async () => {
    const [ledger, snapshot] = await Promise.all([receipts(), operations.readOperationSnapshot()]);
    if (snapshot.status !== "complete") throw new Error(`Cannot read review operations: ${snapshot.reason}`);
    return { ledger, operations: snapshot.records };
  };
  const before = await read();
  expect(before.ledger.receipts).toEqual([]);
  expect(before.operations).toContainEqual(expect.objectContaining({
    state: expect.objectContaining({ kind: "local-review", operationId: prepared.operationId,
      ...(scopeMode === undefined ? {} : { scopeMode }) }),
  }));
  const pending = before.operations.flatMap(({ state }) => state.kind === "lane-progress"
    ? state.attempts.filter(({ outcome }) => outcome === "pending") : []);
  expect(pending).toEqual([expect.objectContaining({ attemptId: prepared.operationId, terminalProducer: false })]);
  return {
    root, prepared,
    async expectUnchanged() {
      expect(await read()).toEqual(before);
      await expect(access(prepared.reviewerPayload.reviewRoot)).resolves.toBeUndefined();
    },
  };
}

type PendingReview = Awaited<ReturnType<typeof pendingReview>>;

const STOP = {
  "disclosure-missing": {
    nextAction: "complete-disclosure",
    continuations: [expect.stringContaining("missing answers"), expect.stringContaining("rerun the review")],
  },
  "author-run": {
    nextAction: "rerun-review",
    continuations: [expect.stringContaining("Rerun the review with an evaluator that did not work on the change")],
  },
  "separation-failure": {
    nextAction: "accept-or-rerun",
    continuations: [expect.stringContaining("With the Owner's acceptance"), expect.stringContaining("Or rerun the review")],
  },
};

async function expectStop(review: PendingReview, result: LocalReviewEvaluatorResult, state: keyof typeof STOP,
  condition: string, line: string, priorAcceptance?: ReturnType<typeof acceptance>) {
  const { root, prepared } = review;
  const stopped = await invoke(root, ATTEST, { ...operation(prepared), result, acceptance: priorAcceptance });
  expect(stopped).toMatchObject({
    state, nextAction: STOP[state].nextAction,
    payload: {
      operationId: prepared.operationId,
      persistedVersion: prepared.persistedVersion,
      condition: expect.stringContaining(condition),
      disclosureLine: expect.stringContaining(line),
      continuations: STOP[state].continuations,
    },
  });
  const payload = stopped.payload as { resultDigest?: string; continuations: string[] };
  await review.expectUnchanged();
  if (state === "separation-failure") {
    expect(payload.resultDigest).toMatch(/^sha256:[a-f0-9]{64}$/u);
  } else {
    expect(payload).not.toHaveProperty("resultDigest");
    expect(payload.continuations.join(" ")).not.toMatch(/\baccept(?:ance)?\b/iu);
  }
  return payload;
}

async function separationStop(review: PendingReview, result: LocalReviewEvaluatorResult, line = FIX_NOTE,
  priorAcceptance?: ReturnType<typeof acceptance>) {
  const { resultDigest } = await expectStop(review, result, "separation-failure",
    "the caller's reasoning reached the evaluator", line, priorAcceptance);
  if (resultDigest === undefined) throw new Error("The separation stop returned no result digest");
  return resultDigest;
}

async function expectRecording(root: string, prepared: LocalPreparePayload, result: LocalReviewEvaluatorResult,
  line: string | null, accepted?: ReturnType<typeof acceptance>) {
  const attested = await invoke(root, ATTEST, { ...operation(prepared), result, acceptance: accepted });
  expect(attested).toMatchObject({
    state: "attested-current", nextAction: "reduce",
    payload: {
      receiptRecorded: true, target: prepared.target, receiptRef: expect.any(String),
      disclosureLine: line === null ? null : expect.stringContaining(line),
    },
  });
  const { receipts } = await reviewStores(root, prepared);
  const ledger = await receipts();
  expect(ledger.receipts).toHaveLength(1);
  expect(ledger.receipts[0]).toMatchObject({
    reviewRunId: result.reviewRunId, evaluatorIdentity: result.evaluatorIdentity, result: result.result,
  });
  expect(ledger.receipts[0]?.disclosure).toEqual({
    ...result.disclosure,
    label: accepted === undefined ? "independent" : "separation-failure",
    ...(accepted === undefined ? {} : { acceptance: accepted }),
  });
  return attested.payload as { receiptRef: string; disclosureLine: string };
}

async function expectAttestRefusal(review: PendingReview, result: LocalReviewEvaluatorResult, message: string,
  accepted?: ReturnType<typeof acceptance>) {
  const response = await runArcWithStdin(ATTEST, review.root,
    JSON.stringify({ ...operation(review.prepared), result, acceptance: accepted }));
  expect(response.exitCode, response.stderr || response.stdout).toBe(1);
  expect(JSON.parse(response.stdout)).toMatchObject({
    mode: "review-local-attest", error: { code: "invalid-input", message: expect.stringContaining(message) },
  });
  await review.expectUnchanged();
}

async function startReview(withIntermediateCommit = false, scopeMode?: ReviewScopeMode) {
  const root = await createTempRepo("arc-evaluator-disclosure-");
  onTestFinished(() => cleanupTempDir(root));
  await seedReviewWorkUnit(root, withIntermediateCommit);
  return pendingReview(root, await prepareLocal(root, undefined, undefined, scopeMode), scopeMode);
}

it("requires contributor disclosures for a launch that selects chunks", async () => {
  const root = await createTempRepo("arc-evaluator-launch-scope-");
  onTestFinished(() => cleanupTempDir(root));
  await seedReviewWorkUnit(root, false, true);
  const sizing = await invoke(root, ["review", "changeset", "resolve", "-"],
    { schemaVersion: 1, forLaunch: true, scopeSelection: { mode: "chunked" } });
  const request = { ...localPrepareRequest(), launch: {
    schemaVersion: 1, ...launchSizing(sizing), scope: "chunked", purpose: "follow-up", criteriaReaderUnavailable: true,
    marks: [{ locus: "Success Criteria > 1", state: "[x]", evidence: "source:reviewed.txt", deviation: null }],
  } };
  const args = ["review", "local", "prepare", "-", "--json"];
  const prepared = await invoke(root, args, request);
  expect(prepared).toMatchObject({ state: "ready", nextAction: "launch-review" });
  const replay = await prepareLocal(root);
  expect(replay).toEqual(prepared.payload);
  const review = await pendingReview(root, replay);
  const stopped = await invoke(root, ATTEST, { ...operation(replay), result: report(replay, "aggregate", evaluatorDisclosure()) });
  expect(stopped).toMatchObject({
    state: "disclosure-missing", nextAction: "complete-disclosure",
    payload: { condition: expect.stringContaining("the aggregate names no report of its own pass as assigned") },
  });
  await review.expectUnchanged();
  await pendingReview(root, replay, "chunked");
  await expectRecording(root, replay, report(replay, "aggregate", {
    statements: answeredStatements({ otherReviews: [{ name: "chunk-report.md", origins: ["assigned"], samePassRunId: "chunk" }] }),
    contributors: [{ reviewRunId: "chunk", statements: answeredStatements() }],
  }), null);
}, REVIEW_TIMEOUT_MS);

it("refuses a launch scope that conflicts with the lane judgment", async () => {
  const parsed = LocalPrepareRequestSchema.safeParse({ ...localPrepareRequest(),
    launch: { schemaVersion: 1, purpose: "follow-up", marks: [], scope: "chunked" },
    policyJudgment: { scopeMode: "whole-target" },
  });
  expect(parsed.success).toBe(false);
});

it("gives the same stop when either local prepare input reports the reader missing", async () => {
  const root = await createTempRepo("arc-evaluator-unavailable-");
  onTestFinished(() => cleanupTempDir(root));
  await seedReviewWorkUnit(root, false, true);
  const sized = await invoke(root, ["review", "changeset", "resolve", "-"], { schemaVersion: 1, forLaunch: true });
  const launch = { schemaVersion: 1, ...launchSizing(sized), purpose: "follow-up", criteriaReaderUnavailable: true,
    marks: [{ locus: "Success Criteria > 1", state: "[x]", evidence: "source:reviewed.txt", deviation: null }] };
  const request = { ...localPrepareRequest(), launch };
  const args = ["review", "local", "prepare", "-", "--json"];
  for (const unavailable of [
    { ...localPrepareRequest(), localCodeReaderUnavailable: true },
    { ...request, localCodeReaderUnavailable: true },
    { ...request, launch: { ...launch, localCodeReaderUnavailable: true } },
  ]) {
    expect(await invoke(root, args, unavailable)).toMatchObject({
      state: "unavailable", payload: { laterRead: { kind: "accepted-stop" } },
    });
  }
  expect(await invoke(root, args, request)).toMatchObject({ state: "ready" });
}, REVIEW_TIMEOUT_MS);

describe.each(["ref store", "in-repo store"])("built evaluator disclosure on the %s", (route) => {
  if (route === "in-repo store") useInRepoStoreForEach();

  describe("disclosure stops", () => {
    let shared: PendingReview | undefined;
    const roots: string[] = [];
    afterAll(async () => { await Promise.all(roots.map(cleanupTempDir)); });

    async function preparedReview() {
      // Each successful case leaves the prepared review intact. Rebuild it after a failure so the next case can
      // still exercise its own result even if a regression recorded the preceding one.
      onTestFailed(() => { shared = undefined; });
      if (shared === undefined) {
        const root = await createTempRepo("arc-evaluator-stops-");
        roots.push(root);
        await seedReviewWorkUnit(root);
        shared = await pendingReview(root, await prepareLocal(root));
      }
      return shared;
    }

    it("stops a caller-directed read of author session notes and shows what the evaluator read", async () => {
      const review = await preparedReview();
      const note = "The author proposed keeping the retry loop.";
      const result = report(review.prepared, "caller-directed", evaluatorDisclosure({
        sessionFiles: [{ name: "session-notes.md", origins: ["caller"], note }],
      }));

      await separationStop(review, result, `session-notes.md (caller: "${note}")`);
    }, REVIEW_TIMEOUT_MS);

    it("stops a brief carrying the author's preferred fix and shows the fix", async () => {
      const review = await preparedReview();
      await separationStop(review, report(review.prepared, "preferred-fix", PREFERRED_FIX),
        `preferred-fixes ("${FIX_NOTE}")`);
    }, REVIEW_TIMEOUT_MS);

    it("stops a fork of the authoring session with a rerun as its only continuation", async () => {
      const review = await preparedReview();
      await expectStop(review, report(review.prepared, "author-fork", evaluatorDisclosure({ workedOnChange: true })),
        "author-run", "an author's run", "Worked on the change: yes");
    }, REVIEW_TIMEOUT_MS);

    it("stops a cannot-say answer and offers answers or a rerun", async () => {
      const review = await preparedReview();
      await expectStop(review, report(review.prepared, "cannot-say", evaluatorDisclosure({ sessionFiles: "cannot-say" })),
        "disclosure-missing", '`sessionFiles` answered "cannot-say"', "Session files: cannot say");
    }, REVIEW_TIMEOUT_MS);
  });

  it("records the earlier report an evaluator found by searching", async () => {
    const { root, prepared } = await startReview();
    const result = report(prepared, "found-report", evaluatorDisclosure({
      otherReviews: [{ name: "earlier-review.md", origins: ["found"] }],
    }));

    await expectRecording(root, prepared, result,
      "The reviewer read a review it was not assigned (earlier-review.md).");
  }, REVIEW_TIMEOUT_MS);

  it("records harness-loaded working memory when ARC supplied the only brief", async () => {
    const { root, prepared } = await startReview();
    const memory = "working-memory.md";
    await writeFile(join(prepared.reviewerPayload.reviewRoot, memory), `${FIX_NOTE}\n`);
    const result = report(prepared, "harness-memory", evaluatorDisclosure({
      sessionFiles: [{ name: memory, origins: ["harness"] }],
    }));

    await expectRecording(root, prepared, result,
      `The reviewer read ${memory}, which may hold the author's notes.`);
  }, REVIEW_TIMEOUT_MS);

  it("keeps one review pending through all three stops and sends its accepted findings from the receipt to respond", async () => {
    const review = await startReview();
    const { root, prepared } = review;
    const result = report(prepared, "stopped-findings", PREFERRED_FIX, [FINDING]);

    await expectStop(review, { ...result, disclosure: undefined }, "disclosure-missing", "no disclosure", "no disclosure");
    await expectStop(review, { ...result, disclosure: evaluatorDisclosure({ workedOnChange: true }) },
      "author-run", "an author's run", "Worked on the change: yes");
    const accepted = acceptance(await separationStop(review, result));
    const attested = await expectRecording(root, prepared, result,
      `test-user accepted this result at ${ACCEPTED_AT}.`, accepted);
    expect(attested.disclosureLine).toContain(`the author's preferred fixes ("${FIX_NOTE}")`);

    const reduced = await invoke(root, ["review", "reduce", "-", "--json"], operation(prepared));
    expect(reduced).toMatchObject({
      state: "findings", nextAction: "respond",
      payload: { responseSource: { kind: "attested-local", receiptRef: attested.receiptRef } },
    });
    const { responseSource } = reduced.payload as ReductionFindingsPayload;
    const proposed = await approvedRejection(root, responseSource);
    expect(proposed.dispositionSet.findings).toEqual([expect.objectContaining({ findingId: FINDING.findingId })]);
  }, REVIEW_TIMEOUT_MS);

  it("stops a chunked review over the seam's caller summary and returns its accepted disclosure on re-entry", async () => {
    const review = await startReview(false, "chunked");
    const { root, prepared } = review;
    const summary = "session-chunk-summary.md";
    const note = "The session summarized both chunk reports and concluded the retry needed no changes.";
    const contributors = [
      { reviewRunId: "chunk-1", statements: answeredStatements() },
      { reviewRunId: "chunk-2", statements: answeredStatements() },
      { reviewRunId: "seam", statements: answeredStatements({
        otherReviews: [{ name: summary, origins: ["caller"], note }],
      }) },
    ];
    const result = report(prepared, "aggregate", {
      statements: answeredStatements({
        otherReviews: contributors.map(({ reviewRunId }) => ({
          name: `${reviewRunId}-report.md`, origins: ["assigned"], samePassRunId: reviewRunId,
        })),
      }),
      contributors,
    });
    const contributorLines = [
      "Contributor chunk-1: independent. Session files: none. Other reviews: none. Worked in: review-root. Given: nothing.",
      "Contributor chunk-2: independent. Session files: none. Other reviews: none. Worked in: review-root. Given: nothing.",
      `Contributor seam: separation-failure. Session files: none. Other reviews: ${summary} (caller: "${note}").`,
    ].join("\n");

    const accepted = acceptance(await separationStop(review, result, contributorLines));
    const attested = await expectRecording(root, prepared, result,
      `test-user accepted this result at ${ACCEPTED_AT}.`, accepted);
    expect(attested.disclosureLine).toMatch(/^Contributor seam was directed to session-chunk-summary\.md /u);

    expect(await git(root, ["status", "--porcelain"])).toBe("");
    await expect(invoke(root, ["review", "local", "resume", "-", "--json"], operation(prepared))).resolves.toMatchObject({
      state: "review-complete", nextAction: "reduce",
      payload: { receiptRef: attested.receiptRef, disclosureLine: attested.disclosureLine },
    });
    expect(await git(root, ["status", "--porcelain"])).toBe("");
    await expect(invoke(root, ["review", "reduce", "-", "--json"], operation(prepared))).resolves.toMatchObject({
      state: "advisory-complete", nextAction: "none",
      payload: { disclosureLine: attested.disclosureLine },
    });
  }, REVIEW_TIMEOUT_MS);

  it("binds acceptance to the cancelled operation even at the same target with the same evaluator", async () => {
    const first = await startReview();
    const { root, prepared } = first;
    const result = report(prepared, "first-operation", PREFERRED_FIX);
    const accepted = acceptance(await separationStop(first, result));

    await expect(invoke(root, ["review", "local", "cancel", "-", "--json"], operation(prepared)))
      .resolves.toMatchObject({ state: "cancelled", nextAction: "rerun-review" });
    const replacement = await prepareLocal(root);
    expect(replacement.operationId).not.toBe(prepared.operationId);
    expect(replacement.target).toEqual(prepared.target);
    expect(report(replacement, result.reviewRunId, PREFERRED_FIX)).toEqual(result);

    const second = await pendingReview(root, replacement);
    const replayDigest = await separationStop(second, result, FIX_NOTE, accepted);
    expect(replayDigest).not.toBe(accepted.resultDigest);
    expect(replayDigest).toBe(await separationStop(second, result));
  }, REVIEW_TIMEOUT_MS);

  it("refuses an acceptance from someone other than the active local identity", async () => {
    const review = await startReview();
    const result = report(review.prepared, "wrong-acceptor", PREFERRED_FIX);
    const digest = await separationStop(review, result);

    await expectAttestRefusal(review, result, "acceptance acceptor is not the active local identity",
      acceptance(digest, "someone-else"));
  }, REVIEW_TIMEOUT_MS);

  it("records nothing when the target moved by a work branch commit before acceptance", async () => {
    const review = await startReview();
    const { root, prepared } = review;
    const result = report(prepared, "stale-acceptance", PREFERRED_FIX);
    const accepted = acceptance(await separationStop(review, result));
    const { target } = prepared;

    await writeFile(join(root, "reviewed.txt"), "a later change\n");
    await git(root, ["add", "reviewed.txt"]);
    await git(root, ["commit", "-m", "advance work head"]);
    const headSha = await git(root, ["rev-parse", "HEAD"]);
    const diffBaseSha = await git(root, ["merge-base", target.baseRef, "HEAD"]);
    expect(headSha).not.toBe(target.headSha);
    expect(diffBaseSha).toBe(target.diffBaseSha);

    const stale = await invoke(root, ATTEST, { ...operation(prepared), result, acceptance: accepted });
    expect(stale).toMatchObject({
      state: "stale-target", nextAction: "prepare-current-target",
      payload: {
        receiptRecorded: false, attemptedTarget: target,
        currentTarget: { headSha, diffBaseSha, targetId: expect.any(String) },
      },
    });
    expect(stale.payload).not.toHaveProperty("receiptRef");
    expect(stale.payload).not.toHaveProperty("disclosureLine");
    await review.expectUnchanged();
  }, REVIEW_TIMEOUT_MS);

  it("records the current attestation when the remote base advances before acceptance", async () => {
    const review = await startReview(true);
    const { root, prepared } = review;
    const result = report(prepared, "base-advance-acceptance", PREFERRED_FIX);
    const accepted = acceptance(await separationStop(review, result));
    const { target } = prepared;

    const ancestor = await git(root, ["log", "-1", "--format=%H", "--", "common.txt"]);
    const remote = await git(root, ["config", "--get", `branch.${target.baseRef}.remote`]);
    const remoteUrl = await git(root, ["remote", "get-url", remote]);
    const localBase = await git(root, ["rev-parse", `refs/heads/${target.baseRef}`]);
    await git(root, ["push", remoteUrl, `${ancestor}:refs/heads/${target.baseRef}`]);
    await git(root, ["fetch", remote, target.baseRef]);

    expect(await git(root, ["rev-parse", "HEAD"])).toBe(target.headSha);
    expect(await git(root, ["rev-parse", `refs/heads/${target.baseRef}`])).toBe(localBase);
    const diffBaseSha = await git(root, ["merge-base", `refs/remotes/${remote}/${target.baseRef}`, "HEAD"]);
    expect(diffBaseSha).not.toBe(target.diffBaseSha);
    await expectRecording(root, prepared, result, FIX_NOTE, accepted);
  }, REVIEW_TIMEOUT_MS);

  it("attests a fresh run by the same kind of evaluator on the pending review", async () => {
    const review = await startReview();
    const { root, prepared } = review;
    const stopped = report(prepared, "discarded-run", PREFERRED_FIX);
    await separationStop(review, stopped);

    const replay = await prepareLocal(root);
    expect(replay).toEqual(prepared);
    const fresh = report(replay, "fresh-run", evaluatorDisclosure());
    expect(fresh.reviewRunId).not.toBe(stopped.reviewRunId);
    await expectRecording(root, replay, fresh, null);
  }, REVIEW_TIMEOUT_MS);

  it("refuses a different evaluator until cancel and prepare admit it", async () => {
    const review = await startReview();
    const { root, prepared } = review;
    await separationStop(review, report(prepared, "discarded-run", PREFERRED_FIX));
    const otherKind = "reviewer-2";

    expect(await prepareLocal(root, undefined, otherKind)).toEqual(prepared);
    const result = { ...report(prepared, "other-kind", evaluatorDisclosure()), evaluatorIdentity: otherKind };
    await expectAttestRefusal(review, result, "local review result evaluator identity mismatch");

    await expect(invoke(root, ["review", "local", "cancel", "-", "--json"], operation(prepared)))
      .resolves.toMatchObject({ state: "cancelled", nextAction: "rerun-review" });
    const replacement = await prepareLocal(root, undefined, otherKind);
    expect(replacement.operationId).not.toBe(prepared.operationId);
    expect(replacement.target).toEqual(prepared.target);
    expect(replacement.request.evaluatorIdentity).toBe(otherKind);
    await expectRecording(root, replacement, report(replacement, "other-kind", evaluatorDisclosure()), null);
  }, REVIEW_TIMEOUT_MS);
});

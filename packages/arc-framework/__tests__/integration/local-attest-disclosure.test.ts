/**
 * Attest records a complete local result only with the target its reviewer was given, a run of its own, a disclosure it
 * can label, and an acceptance where one is owed.
 */
import { mkdtemp, mkdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { describe, expect, it, onTestFinished, vi } from "vitest";

import { RepositoryGitCommonStatePublisher } from "../../src/lib/git-common-state.js";
import { OwnerIdentitySchema } from "../../src/lib/store/identity.js";
import { ReviewOutcomeSchema } from "../../src/lib/store/kinds/review/outcome/schema.js";
import { createReviewTarget } from "../../src/scripts/review-gate/core/gate-contract-v2.js";
import type { EvaluatorDisclosure } from "../../src/scripts/review-gate/core/evaluator-disclosure.js";
import type { LocalReviewState } from "../../src/scripts/review-gate/core/operation-state-schema.js";
import { LocalForwardReviewReceiptStore } from "../../src/scripts/review-gate/hosts/local/receipt-store.js";
import { attestLocalReviewCommand, type LocalAttestDependencies } from "../../src/scripts/review-gate/runtime/local-attest-command.js";
import { prepareLocalReview } from "../../src/scripts/review-gate/runtime/local-prepare.js";
import { readLocalReviewReceipts } from "../../src/scripts/review-gate/runtime/local-outcome-receipts.js";
import { answeredStatements, evaluatorDisclosure, evaluatorDisclosureFor } from "../fixtures/evaluator-disclosure.js";
import { createLocalContinuationFixture } from "../fixtures/local-review-continuation.js";
import { nativeLocalReview } from "../fixtures/native-local-review.js";
import { localOutcome } from "../fixtures/review-outcome.js";

const NOTE = "Keep the retry loop.";
const ACCEPTED_AT = "2026-12-10T20:00:00Z";

interface Route {
  state: LocalReviewState;
  dependencies: LocalAttestDependencies;
  /** Everything a stop must leave as prepare left it. */
  recorded(): Promise<unknown>;
  /** record run-1 for a review of another target, and give the pending review it did not make */
  besideRecordedRun(): Promise<LocalReviewState>;
}

async function ledgerRoute(fixture?: Awaited<ReturnType<typeof createLocalContinuationFixture>>,
  prepared?: LocalReviewState): Promise<Route & { fixture: Awaited<ReturnType<typeof createLocalContinuationFixture>> }> {
  const local = fixture ?? await createLocalContinuationFixture();
  const root = await mkdtemp(join(tmpdir(), "arc-attest-disclosure-"));
  onTestFinished(() => rm(root, { recursive: true, force: true }));
  const commonDir = join(root, "common.git");
  await mkdir(commonDir, { recursive: true });
  const publisher = new RepositoryGitCommonStatePublisher(async () => ({ stdout: `${commonDir}\n` }), root);
  const state = prepared ?? local.original;
  const dependencies: LocalAttestDependencies = {
    withLocalReviewLock: action => action(),
    operationStore: local.dependencies.operationStore,
    sourceStore: local.dependencies.sourceStore,
    receiptStore: new LocalForwardReviewReceiptStore(publisher, state.repositoryId),
    resolveAuthority: async (evaluator, member, admission) =>
      (await local.dependencies.resolveAuthority(evaluator, member, admission)).authority,
    resolveGuidanceDigest: async () => state.guidanceDigest,
    confirmTarget: target => local.dependencies.confirmTarget(target),
    inspectMaterialization: async () => "materialized",
    releaseMaterialization: vi.fn(async () => {}),
    now: () => "2026-12-10T19:00:00Z",
  };
  return { fixture: local, state, dependencies, besideRecordedRun: async () => {
    await attestLocalReviewCommand(request(state, evaluatorDisclosure()), dependencies);
    return local.moveHead();
  }, recorded: async () => ({
    receipts: await dependencies.receiptStore.readReceipts(state.targetId),
    operations: structuredClone([...local.operations.entries()]),
  }) };
}

async function storedRoute(scopeMode: "whole-target" | "chunked" = "whole-target"): Promise<Route> {
  const h = await nativeLocalReview(undefined, undefined, undefined, scopeMode);
  onTestFinished(h.cleanup);
  const dependencies: LocalAttestDependencies = {
    workItem: h.primary.reference.owner, outcomes: h.outcomes, operationStore: h.operations,
    sourceStore: h.prepared.dependencies.sourceStore,
    receiptStore: new LocalForwardReviewReceiptStore(h.publisher, h.state.repositoryId),
    withLocalReviewLock: action => action(),
    resolveAuthority: async (evaluator, member, admission) =>
      (await h.prepared.dependencies.resolveAuthority(evaluator, member, admission)).authority,
    resolveGuidanceDigest: async () => h.state.guidanceDigest, confirmTarget: h.prepared.dependencies.confirmTarget,
    inspectMaterialization: async () => "materialized", releaseMaterialization: vi.fn(async () => {}),
    now: () => h.prepared.dependencies.now(),
  };
  return { state: h.state, dependencies, besideRecordedRun: async () => {
    const { targetId: _reviewed, ...coordinates } = h.state.target;
    void _reviewed;
    await h.outcomes.create(ReviewOutcomeSchema.parse(localOutcome({
      target: createReviewTarget({ ...coordinates, headSha: "e".repeat(40), headTree: "e".repeat(40) }) })));
    return h.state;
  }, recorded: async () => ({
    outcome: await h.outcomes.read(h.state.operationId),
    operations: await h.operations.readOperationSnapshot(),
  }) };
}

const routes = [["the stored route", storedRoute], ["the in-repository route", ledgerRoute]] as const;

function request(state: LocalReviewState, disclosure?: EvaluatorDisclosure, acceptance?: Record<string, string>) {
  return { schemaVersion: 1, operationId: state.operationId,
    result: { status: "complete", result: "clean", evaluatorIdentity: state.request.evaluatorIdentity,
      reviewRunId: "run-1", targetId: state.targetId, applicabilityId: null, findings: [], ...(disclosure === undefined ? {} : { disclosure }) },
    ...(acceptance === undefined ? {} : { acceptance }) };
}

function withoutWorkedIn() {
  const { workedIn: _unanswered, ...statements } = answeredStatements();
  void _unanswered;
  return statements;
}

const separationFailure = evaluatorDisclosure({ given: [{ kind: "preferred-fixes", note: NOTE }] });

const stops: [string, EvaluatorDisclosure | undefined, string, string][] = [
  ["no disclosure", undefined, "disclosure-missing", "complete-disclosure"],
  ["an unanswered statement", { statements: withoutWorkedIn() }, "disclosure-missing", "complete-disclosure"],
  ["a statement the evaluator cannot say", evaluatorDisclosure({ given: "cannot-say" }), "disclosure-missing",
    "complete-disclosure"],
  ["a contributor that cannot say", { ...evaluatorDisclosure(), contributors: [{ reviewRunId: "chunk-1",
    statements: answeredStatements({ workedOnChange: "cannot-say" }) }] }, "disclosure-missing", "complete-disclosure"],
  ["a fork of the authoring session", evaluatorDisclosure({ workedOnChange: true }), "author-run", "rerun-review"],
  ["a preferred fix in the brief", separationFailure, "separation-failure", "accept-or-rerun"],
  ["the author's notes, pointed to by the caller", evaluatorDisclosure({ sessionFiles: [{ name: "notes.md",
    origins: ["caller"], note: "The session's plan." }] }), "separation-failure", "accept-or-rerun"],
];

describe.each(routes)("on %s", (_route, open) => {
  it.each(stops)("stops %s before recording anything", async (_case, disclosure, state, nextAction) => {
    const route = await open();
    const before = await route.recorded();
    const stopped = await attestLocalReviewCommand(request(route.state, disclosure), route.dependencies);
    expect(stopped).toMatchObject({ state, nextAction, payload: { operationId: route.state.operationId,
      condition: expect.any(String), continuations: expect.arrayContaining([expect.any(String)]),
      disclosureLine: expect.any(String) } });
    expect("resultDigest" in stopped.payload).toBe(state === "separation-failure");
    expect(await route.recorded()).toEqual(before);
    expect(route.dependencies.releaseMaterialization).not.toHaveBeenCalled();
  });

  it("records a separation failure with the Owner's acceptance of the digest its stop carried", async () => {
    const route = await open();
    const stopped = await attestLocalReviewCommand(request(route.state, separationFailure), route.dependencies);
    const resultDigest = (stopped.payload as { resultDigest: string }).resultDigest;
    const acceptance = { acceptedBy: route.state.request.authorIdentity, acceptedAt: ACCEPTED_AT, resultDigest };
    const accepted = request(route.state, separationFailure, acceptance);
    const recorded = await attestLocalReviewCommand(accepted, route.dependencies);
    expect(recorded).toMatchObject({ state: "attested-current", payload: { disclosureLine:
      expect.stringContaining(`${acceptance.acceptedBy} accepted this result at ${ACCEPTED_AT}.`) } });
    const receipts = await readLocalReviewReceipts(route.dependencies, route.state.targetId);
    expect(receipts.receipts.map(receipt => receipt.disclosure)).toEqual([
      { ...separationFailure, label: "separation-failure", acceptance }]);
    expect(await attestLocalReviewCommand(accepted, route.dependencies)).toMatchObject({ state: "attested-current",
      payload: { disclosureLine: (recorded.payload as { disclosureLine: string }).disclosureLine } });
    await expect(attestLocalReviewCommand(request(route.state, separationFailure), route.dependencies))
      .rejects.toThrow("already has a terminal receipt");
  });

  it("replays a recorded result and refuses a retry whose disclosure differs, an incomplete one included", async () => {
    const route = await open();
    const independent = evaluatorDisclosure({ sessionFiles: [{ name: "WORKING-MEMORY.md", origins: ["harness"] }] });
    const first = await attestLocalReviewCommand(request(route.state, independent), route.dependencies);
    expect(first).toMatchObject({ state: "attested-current",
      payload: { disclosureLine: "The reviewer read WORKING-MEMORY.md, which may hold the author's notes." } });
    expect(await attestLocalReviewCommand(request(route.state, independent), route.dependencies)).toMatchObject({
      state: "attested-current", payload: { disclosureLine: (first.payload as { disclosureLine: string }).disclosureLine } });
    for (const differing of [evaluatorDisclosure(), evaluatorDisclosure({ given: "cannot-say" }), undefined]) {
      await expect(attestLocalReviewCommand(request(route.state, differing), route.dependencies))
        .rejects.toThrow("already has a terminal receipt");
    }
  });
});

const chunkedRoutes = [["the stored route", () => storedRoute("chunked")],
  ["the in-repository route", async () => ledgerRoute(await createLocalContinuationFixture("chunked"))]] as const;

/** A report of this pass, handed to the evaluator that names it. */
const assigned = (run: string, name = `${run} report`) => ({ name, origins: ["assigned" as const], samePassRunId: run });
const chunk = (reviewRunId: string, overrides: Parameters<typeof answeredStatements>[0] = {}) =>
  ({ reviewRunId, statements: answeredStatements(overrides) });
const aggregate = (names: ReturnType<typeof assigned>[], contributors: ReturnType<typeof chunk>[]): EvaluatorDisclosure =>
  ({ statements: answeredStatements({ otherReviews: names }), contributors });

describe.each(chunkedRoutes)("a review prepared as chunked, on %s", (_route, open) => {
  it.each<[string, EvaluatorDisclosure, RegExp]>([
    ["a named report whose writer is not listed", aggregate([assigned("chunk-a"), assigned("chunk-b")], [chunk("chunk-a")]),
      /no contributor disclosure for assigned run chunk-b/u],
    ["an aggregate that names no report of its own pass", { statements: answeredStatements(), contributors: [chunk("chunk-a")] },
      /the aggregate names no report of its own pass as assigned/u],
    ["two disclosures of one run", aggregate([assigned("chunk-a")], [chunk("chunk-a"), chunk("chunk-a")]),
      /two contributors report run chunk-a/u],
  ])("stops %s as a missing disclosure, recording nothing", async (_case, disclosure, gap) => {
    const route = await open();
    const before = await route.recorded();
    const stopped = await attestLocalReviewCommand(request(route.state, disclosure), route.dependencies);
    expect(stopped).toMatchObject({ state: "disclosure-missing", nextAction: "complete-disclosure",
      payload: { condition: expect.stringMatching(gap) } });
    expect(stopped.payload).not.toHaveProperty("resultDigest");
    expect(await route.recorded()).toEqual(before);
  });

  it("stops a contributor's separation failure, showing every contributor", async () => {
    const summary = { name: "summary of chunk reports", origins: ["caller" as const], note: "The session's account." };
    const disclosure = aggregate([assigned("seam-1"), assigned("chunk-a"), assigned("chunk-b")],
      [chunk("chunk-a"), chunk("chunk-b"), chunk("seam-1", { otherReviews: [summary] })]);
    const route = await open();
    const before = await route.recorded();
    const stopped = await attestLocalReviewCommand(request(route.state, disclosure), route.dependencies);
    expect(stopped).toMatchObject({ state: "separation-failure", payload: { resultDigest: expect.any(String) } });
    expect((stopped.payload as { disclosureLine: string }).disclosureLine.split("\n")).toEqual([
      expect.stringMatching(/^Contributor seam-1 was directed to summary of chunk reports /u),
      expect.stringMatching(/^separation-failure\. /u), expect.stringMatching(/^Contributor chunk-a: independent\. /u),
      expect.stringMatching(/^Contributor chunk-b: independent\. /u),
      expect.stringMatching(/^Contributor seam-1: separation-failure\. .*summary of chunk reports \(caller: /u)]);
    expect(await route.recorded()).toEqual(before);
  });

  it.each<[string, EvaluatorDisclosure, string | null]>([
    ["a seam that names its children's summary sections, each child listed",
      aggregate([assigned("seam-1"), assigned("chunk-a"), assigned("chunk-b")], [chunk("chunk-a"), chunk("chunk-b"),
        chunk("seam-1", { otherReviews: [assigned("chunk-a", "chunk-a summary"), assigned("chunk-b", "chunk-b summary")] })]),
      null],
    ["a sibling's report a chunk found in the shared root, its writer not listed",
      aggregate([assigned("chunk-a")], [chunk("chunk-a", { otherReviews: [{ name: "chunk-b report",
        origins: ["found" as const], samePassRunId: "chunk-b" }] })]),
      "Contributor chunk-a read a review it was not assigned (chunk-b report)."],
  ])("records %s and shows only what needs weighing", async (_case, disclosure, line) => {
    const route = await open();
    const attested = await attestLocalReviewCommand(request(route.state, disclosure), route.dependencies);
    expect(attested).toMatchObject({ state: "attested-current",
      payload: { disclosureLine: line } });
    const receipts = await readLocalReviewReceipts(route.dependencies, route.state.targetId);
    expect(receipts.receipts.map(receipt => receipt.disclosure)).toEqual([{ ...disclosure, label: "independent" }]);
  });
});

describe("an acceptance", () => {
  async function stoppedDigest(route: Route): Promise<string> {
    const stopped = await attestLocalReviewCommand(request(route.state, separationFailure), route.dependencies);
    return (stopped.payload as { resultDigest: string }).resultDigest;
  }

  it("of one prepared review stops another with that review's own digest", async () => {
    const first = await ledgerRoute();
    const acceptance = { acceptedBy: "author-1", acceptedAt: ACCEPTED_AT, resultDigest: await stoppedDigest(first) };
    const moved = await first.fixture.moveHead();
    const second = await attestLocalReviewCommand(request(moved, separationFailure, acceptance), first.dependencies);
    expect(second).toMatchObject({ state: "separation-failure" });
    expect((second.payload as { resultDigest: string }).resultDigest).not.toBe(acceptance.resultDigest);
  });

  it("for one work item stops the same operation keyed under another", async () => {
    const route = await ledgerRoute();
    const workItem = (name: string) => OwnerIdentitySchema.parse({ type: "work-item", name });
    route.dependencies.workItem = workItem("first");
    const acceptance = { acceptedBy: "author-1", acceptedAt: ACCEPTED_AT, resultDigest: await stoppedDigest(route) };
    route.dependencies.workItem = workItem("second");
    const other = await attestLocalReviewCommand(request(route.state, separationFailure, acceptance), route.dependencies);
    expect(other).toMatchObject({ state: "separation-failure" });
    expect((other.payload as { resultDigest: string }).resultDigest).not.toBe(acceptance.resultDigest);
  });

  it("from anyone but the active local identity is invalid input", async () => {
    const route = await ledgerRoute();
    const acceptance = { acceptedBy: "someone-else", acceptedAt: ACCEPTED_AT, resultDigest: await stoppedDigest(route) };
    await expect(attestLocalReviewCommand(request(route.state, separationFailure, acceptance), route.dependencies))
      .rejects.toMatchObject({ code: "invalid-input", message: expect.stringMatching(/not the active local identity/u) });
  });

  it("sent with an independent result is invalid input", async () => {
    const route = await ledgerRoute();
    const acceptance = { acceptedBy: "author-1", acceptedAt: ACCEPTED_AT, resultDigest: `sha256:${"a".repeat(64)}` };
    await expect(attestLocalReviewCommand(request(route.state, evaluatorDisclosure(), acceptance), route.dependencies))
      .rejects.toMatchObject({ code: "invalid-input", message: expect.stringMatching(/only to a separation failure/u) });
  });

  it.each<[string, EvaluatorDisclosure, string]>([
    ["a missing answer", evaluatorDisclosure({ workedIn: "cannot-say" }), "disclosure-missing"],
    ["an author's run", evaluatorDisclosure({ workedOnChange: true, given: [{ kind: "preferred-fixes", note: NOTE }] }),
      "author-run"],
  ])("never records %s", async (_case, disclosure, state) => {
    const route = await ledgerRoute();
    const acceptance = { acceptedBy: "author-1", acceptedAt: ACCEPTED_AT, resultDigest: await stoppedDigest(route) };
    expect(await attestLocalReviewCommand(request(route.state, disclosure, acceptance), route.dependencies))
      .toMatchObject({ state });
  });

  it.each([["a commit", { headSha: "e".repeat(40), headTree: "e".repeat(40) }],
    ["base moving", { diffBaseSha: "9".repeat(40), diffBaseTree: "9".repeat(40) }]])(
    "after the target moved by %s answers stale-target", async (_case, moved) => {
      const route = await ledgerRoute();
      const acceptance = { acceptedBy: "author-1", acceptedAt: ACCEPTED_AT, resultDigest: await stoppedDigest(route) };
      const { targetId: _old, ...coordinates } = route.state.target;
      void _old;
      const currentTarget = createReviewTarget({ ...coordinates, ...moved });
      route.dependencies.confirmTarget = async attemptedTarget => ({ state: "stale-target", attemptedTarget, currentTarget });
      expect(await attestLocalReviewCommand(request(route.state, separationFailure, acceptance), route.dependencies))
        .toMatchObject({ state: "stale-target", payload: { receiptRecorded: false, currentTarget } });
      expect(await readLocalReviewReceipts(route.dependencies, route.state.targetId)).toMatchObject({ receipts: [] });
    });
});

describe("a complete successor", () => {
  it.each(["whole-target", "chunked"] as const)(
    "records a %s successor given the earlier findings as reported and where fixes were made", async (scopeMode) => {
      const fixture = await createLocalContinuationFixture(scopeMode);
      await fixture.conclude(fixture.original, "findings");
      const successor = await fixture.moveHead("e", { requestedCoverage: "complete" });
      expect(successor.logicalPass).toBe(fixture.original.logicalPass + 1);
      const route = await ledgerRoute(fixture, successor);
      const base = evaluatorDisclosureFor(scopeMode);
      const earlier = { name: "pass-1 findings", origins: ["assigned" as const] };
      const otherReviews = base.statements.otherReviews;
      const disclosure = { ...base, statements: { ...base.statements, given: [{ kind: "fix-locations" as const }],
        otherReviews: [...(Array.isArray(otherReviews) ? otherReviews : []), earlier] } };
      const attested = await attestLocalReviewCommand(request(successor, disclosure), route.dependencies);
      expect(attested).toMatchObject({ state: "attested-current", payload: { disclosureLine: null } });
      const receipts = await readLocalReviewReceipts(route.dependencies, successor.targetId);
      expect(receipts.receipts.map(receipt => receipt.disclosure?.label)).toEqual(["independent"]);
    });
});

describe("refusals attest made before disclosures still come first", () => {
  it.each(["partial", "unavailable", "failed"] as const)("a %s result is not attestable", async (status) => {
    const route = await ledgerRoute();
    const sent = request(route.state, separationFailure);
    expect(await attestLocalReviewCommand({ ...sent, result: { ...sent.result, status, result: null } },
      route.dependencies)).toMatchObject({ state: "not-attestable" });
  });

  it("an evaluator that never returned is attested as unavailable with no disclosure", async () => {
    const route = await ledgerRoute();
    const before = await route.recorded();
    const unavailable = { ...request(route.state).result, status: "unavailable", result: null };
    const attested = await attestLocalReviewCommand({ ...request(route.state), result: unavailable }, route.dependencies);
    expect(attested).toMatchObject({ state: "not-attestable", nextAction: "rerun-review",
      payload: { result: { status: "unavailable" } } });
    expect((attested.payload as { result: object }).result).not.toHaveProperty("disclosure");
    expect(await route.recorded()).toEqual(before);
    expect(route.dependencies.releaseMaterialization).toHaveBeenCalledWith(route.state.operationId);
  });

  it.each<[string, (dependencies: LocalAttestDependencies, state: LocalReviewState) => void, unknown]>([
    ["an expired root", deps => { deps.inspectMaterialization = async () => "absent"; }, { state: "expired" }],
    ["a stale target", (deps, state) => { deps.confirmTarget = async () => ({ state: "stale-target",
      attemptedTarget: state.target, currentTarget: { ...state.target, headSha: "f".repeat(40) } } as never); },
    { state: "stale-target" }],
  ])("%s", async (_case, change, expected) => {
    const route = await ledgerRoute();
    change(route.dependencies, route.state);
    expect(await attestLocalReviewCommand(request(route.state, separationFailure), route.dependencies))
      .toMatchObject(expected as object);
  });

  it.each<[string, (dependencies: LocalAttestDependencies) => void, RegExp]>([
    ["an authority mismatch", deps => { const resolve = deps.resolveAuthority; deps.resolveAuthority = async (...args) =>
      ({ ...await resolve(...args), authorIdentity: "another-author" }); }, /authority mismatch/u],
    ["a guidance mismatch", deps => { deps.resolveGuidanceDigest = async () => `sha256:${"9".repeat(64)}`; },
      /guidance changed/u],
  ])("%s", async (_case, change, message) => {
    const route = await ledgerRoute();
    change(route.dependencies);
    await expect(attestLocalReviewCommand(request(route.state), route.dependencies)).rejects.toThrow(message);
  });
});

describe.each(routes)("the target a result names, on %s", (_route, open) => {
  it("is required to record a complete result, and not to repeat a recorded one", async () => {
    const route = await open();
    const { targetId: _named, ...unnamed } = request(route.state, evaluatorDisclosure()).result;
    void _named;
    const before = await route.recorded();
    const sent = { ...request(route.state, evaluatorDisclosure()), result: unnamed };
    await expect(attestLocalReviewCommand(sent, route.dependencies)).rejects.toMatchObject({ code: "invalid-input",
      message: expect.stringMatching(/does not name the target.*arc review local prepare/u) });
    expect(await route.recorded()).toEqual(before);
    const attested = await attestLocalReviewCommand(request(route.state, evaluatorDisclosure()), route.dependencies);
    expect(attested).toMatchObject({ state: "attested-current" });
    expect(await attestLocalReviewCommand(sent, route.dependencies)).toMatchObject({ state: "attested-current" });
  });

  it("is that review's own, never another's", async () => {
    const route = await open();
    const before = await route.recorded();
    const sent = request(route.state, evaluatorDisclosure());
    await expect(attestLocalReviewCommand({ ...sent, result: { ...sent.result, targetId: `sha256:${"a".repeat(64)}` } },
      route.dependencies)).rejects.toMatchObject({ code: "invalid-input", message: expect.stringMatching(/targetId.*its instructions name/u) });
    expect(await route.recorded()).toEqual(before);
  });

  it("comes from a run no other review recorded", async () => {
    const route = await open();
    const pending = await route.besideRecordedRun();
    const sent = request(pending, evaluatorDisclosure());
    await expect(attestLocalReviewCommand(sent, route.dependencies)).rejects.toMatchObject({ code: "invalid-input",
      message: expect.stringMatching(/run-1 is already recorded for another review/u) });
    expect(await attestLocalReviewCommand({ ...sent, result: { ...sent.result, reviewRunId: "run-2" } }, route.dependencies))
      .toMatchObject({ state: "attested-current", payload: { target: { targetId: pending.targetId } } });
  });
});

it("gives the reviewer the target to return each time a review is prepared, and saves instructions without it", async () => {
  const fixture = await createLocalContinuationFixture();
  const saved = fixture.original.reviewerInstructions;
  const prepared = await prepareLocalReview(fixture.input, fixture.dependencies);
  expect(saved).not.toContain(fixture.original.targetId);
  expect(prepared).toMatchObject({ state: "ready", payload: { operationId: fixture.original.operationId } });
  if (prepared.state !== "ready") throw new Error("Expected the pending review");
  expect(prepared.payload.reviewerPayload.reviewerInstructions).toMatch(new RegExp(`\`targetId\`.*\`${fixture.original.targetId}\``, "u"));
  const moved = await fixture.moveHead();
  const first = await prepareLocalReview(fixture.input, fixture.dependencies);
  expect(first).toMatchObject({ state: "ready", payload: { operationId: moved.operationId,
    reviewerPayload: { reviewerInstructions: expect.stringContaining(moved.targetId) } } });
});

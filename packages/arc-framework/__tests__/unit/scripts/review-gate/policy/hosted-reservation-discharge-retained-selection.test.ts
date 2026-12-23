import { withReviewNextPassContext } from "../../../../fixtures/review-next-pass.js";
/** Retained admitted source authority with reservation-wide settlement. */

import { describe, expect, it } from "vitest";

import { createHostedHandleFixture } from "../../../../fixtures/hosted-review.js";
import { HostedRequestHandleSchema, hostedLaneAttemptId } from
  "../../../../../src/scripts/review-gate/hosted/request.js";
import { createStandardReviewReservation } from
  "../../../../../src/scripts/review-gate/policy/integration-boundary-locus.js";
import { projectHostedReservationDischarge } from
  "../../../../../src/scripts/review-gate/policy/hosted-reservation-discharge.js";
import { resolveReviewPolicy } from
  "../../../../../src/scripts/review-gate/policy/review-policy-driver.js";
import type { EarlierApplicableAttempt } from
  "../../../../../src/scripts/review-gate/policy/hosted-reservation-support.js";

const handle = HostedRequestHandleSchema.parse({
  ...createHostedHandleFixture({ provider: "codex-pr", logicalPass: 2 }),
  invocation: { mode: "force", sourceId: "codex-pr" },
});
if (handle.admission.lineage.kind !== "candidate") throw new Error("expected singleton admission");
const reservation = createStandardReviewReservation({
  candidateId: handle.admission.lineage.candidateId,
  sourceId: "coderabbit-pr",
  sources: ["coderabbit-pr", "codex-pr"],
  repository: handle.target.repository,
  headSha: handle.target.headSha,
  obligation: {
    obligation: handle.admission.requirement.obligation,
    reasons: handle.admission.requirement.reasons,
    rubricVersion: handle.admission.requirement.rubricVersion,
    rubricDigest: handle.admission.requirement.rubricDigest,
    retrigger: handle.admission.requirement.retrigger,
    count: handle.admission.requirement.count,
  },
});
const retained: EarlierApplicableAttempt = {
  operationId: "lane-progress/selected",
  attemptId: hostedLaneAttemptId(handle),
  attemptIndex: 0,
  logicalPass: handle.admission.logicalPass,
  updatedAt: "2026-10-03T00:00:00Z",
  sourceId: handle.provider,
  outcome: "clean",
  requestedCoverage: handle.requestedCoverage,
  effectiveCoverage: handle.effectiveCoverage,
  scopeMode: "whole-target",
  producerTarget: handle.admission.reviewTarget,
  hosted: { handle, admission: handle.admission },
  applicability: "retain-prior-attempt",
};

async function discharge(attempts: readonly EarlierApplicableAttempt[], invocation?: {
  mode: "force"; sourceId: string;
}, ordinaryGrant = false, bindCurrentOperationRef?: (operationId: string) => string,
{ sources, materialFix = false, unreadable }: { sources?: readonly [string, ...string[]]; materialFix?: boolean;
  unreadable?: string } = {}) {
  return projectHostedReservationDischarge({
    reservation: sources === undefined ? reservation : { ...reservation, sources: [...sources] },
    ...(bindCurrentOperationRef === undefined ? {} : { bindCurrentOperationRef }),
    ...(ordinaryGrant ? { nativePassGrants: true as const } : {}),
    ...(invocation === undefined ? {} : { invocation }),
    span: ["d".repeat(40)],
    target: { ...handle.target, headSha: "d".repeat(40) },
    readLaneProgress: async () => ({ status: "unrecorded" }),
    readEarlierAttemptApplicability: async (sourceId) => {
      if (sourceId === unreadable) return { status: "unavailable", detail: "Earlier review evidence is unreadable." };
      const matching = attempts.filter((attempt) => attempt.sourceId === sourceId);
      return matching.length === 0 ? { status: "not-found" } : { status: "complete", attempts: matching };
    },
    resolveTerminalPolicy: async () => { throw new Error("no current producer"); },
    resolveEarlierTerminalPolicy: async (attempt) => resolveReviewPolicy(withReviewNextPassContext({
      schemaVersion: 1,
      target: handle.target,
      lane: "standard",
      standardReview: reservation.obligation,
      sources: [attempt.sourceId],
      maxPasses: 3,
      completedPasses: attempt.logicalPass,
      ...(ordinaryGrant ? { additionalPassAuthorization: { target: handle.target, lane: "standard" as const,
        precedingProducerId: attempt.attemptId, completedPasses: attempt.logicalPass, nextPass: attempt.logicalPass + 1 } } : {}),
      attempts: [{ sourceId: attempt.sourceId, outcome: materialFix ? "findings" : "clean",
        reviewOperationId: attempt.attemptId }],
      verifiedTerminalSignal: {
        reviewOperationId: attempt.attemptId,
        confirmedFindingCount: materialFix ? 1 : 0,
        maxConfirmedSeverity: materialFix ? "major" : null,
        materialFix,
        effectiveCoverage: attempt.effectiveCoverage, coverageAdequate: attempt.effectiveCoverage === "complete",
      },
    })),
  });
}

describe("retained admitted source selection", () => {
  it("retains the exact producer and count when native authority admits another pass over retained evidence", async () => {
    await expect(discharge([retained], undefined, true)).resolves.toMatchObject({ discharged: false,
      nextSource: "codex-pr", completedPasses: 2, requestCoverage: "complete", terminalAttempt: {
        sourceId: "codex-pr", outcome: "clean", reviewOperationId: retained.attemptId,
      } });
  });

  it("discharges an applicable complete selected source without repeating the invocation", async () => {
    await expect(discharge([retained])).resolves.toMatchObject({ discharged: true, nextSource: null });
  });

  it.each([
    ["no invocation", { ...retained, hosted: { admission: handle.admission, handle: {
      ...handle, invocation: undefined,
    } } }],
    ["wrong invocation source", { ...retained, hosted: { admission: handle.admission, handle: {
      ...handle, invocation: { mode: "force", sourceId: "coderabbit-pr" },
    } } }],
    ["mismatched owning admission", { ...retained, hosted: {
      handle, admission: createHostedHandleFixture({ provider: "codex-pr", logicalPass: 1 }).admission,
    } }],
    ["incomplete effective coverage", { ...retained, effectiveCoverage: "incremental" }],
    ["incomplete chunk series", { ...retained, scopeMode: "chunked", chunkSeriesComplete: false }],
  ] as const)("keeps the default order for %s", async (_case, attempt) => {
    await expect(discharge([attempt])).resolves.toMatchObject({ discharged: false, nextSource: "coderabbit-pr" });
  });

  it("honors a newly supplied source choice", async () => {
    await expect(discharge([retained], { mode: "force", sourceId: "coderabbit-pr" }))
      .resolves.toMatchObject({ discharged: false, nextSource: "coderabbit-pr" });
  });

  it("keeps a later review attempt ahead of an old admitted selection", async () => {
    await expect(discharge([retained, { ...retained, logicalPass: 3, outcome: "rate-limited" }]))
      .resolves.toMatchObject({ discharged: false, nextSource: "coderabbit-pr" });
  });

  it("keeps an earlier source's unsettled findings even after selected clean evidence", async () => {
    await expect(discharge([retained, {
      ...retained, sourceId: "coderabbit-pr", outcome: "findings", logicalPass: 1, hosted: undefined,
    }])).resolves.toMatchObject({ discharged: false, nextSource: null, detail: expect.stringContaining("finding") });
  });

  it("keeps an earlier source's pending request even after selected clean evidence", async () => {
    const pendingHandle = createHostedHandleFixture({ logicalPass: 1 });
    const pending: EarlierApplicableAttempt = {
      ...retained, sourceId: "coderabbit-pr", outcome: "pending", logicalPass: 1,
      operationId: "lane-progress/pending",
      attemptId: hostedLaneAttemptId(pendingHandle),
      producerTarget: pendingHandle.admission.reviewTarget,
      hosted: { handle: pendingHandle, admission: pendingHandle.admission },
    };
    await expect(discharge([retained, pending]))
      .resolves.toMatchObject({ discharged: false, nextSource: null, awaitAction: { handle: pendingHandle } });
    const { bindNativeReviewOperationReference } = await import("../../../../../src/scripts/review-gate/core/review-operation-reference.js");
    const { OwnerIdentitySchema } = await import("../../../../../src/lib/store/identity.js");
    const workItem = OwnerIdentitySchema.parse({ type: "work-item", name: "example", uid: "123e4567-e89b-42d3-a456-426614174001" });
    const bind = (operationId: string) => bindNativeReviewOperationReference({ repositoryId: "repo-1", workItem, operationId });
    await expect(discharge([retained, pending], undefined, false, bind)).resolves.toMatchObject({
      awaitAction: { handle: pendingHandle, operationRef: bind(pendingHandle.admission.admissionId) } });
    await expect(discharge([retained, { ...pending, outcome: "clean" }]))
      .resolves.toMatchObject({ discharged: true, nextSource: null });
  });
});

describe("a settled local review under a hosted-first plan, after the head moves", () => {
  const plan = ["codex-pr", "delegated-agent"] as const;
  const local: EarlierApplicableAttempt = { ...retained, sourceId: "delegated-agent", hosted: undefined };
  const hosted: EarlierApplicableAttempt = { ...retained, operationId: "lane-progress/hosted", attemptId: "hosted-attempt",
    logicalPass: 1, hosted: undefined };
  const read = (attempts: readonly EarlierApplicableAttempt[], options: {
    invocation?: { mode: "force"; sourceId: string }; materialFix?: boolean; unreadable?: string;
    sources?: readonly [string, ...string[]] } = {}) =>
    discharge(attempts, options.invocation, false, undefined, { sources: plan, ...options });

  it.each(["clean", "settled-findings"] as const)("discharges from its %s result while it still applies", async outcome => {
    await expect(read([{ ...local, outcome }])).resolves.toMatchObject({
      discharged: true, nextSource: null, detail: expect.stringContaining("`delegated-agent`"),
    });
  });

  it("asks whether it still applies instead of requesting the hosted source that never ran", async () => {
    const result = await read([{ ...local, applicability: "stop", authorityState: "decision-required" }]);
    expect(result).toMatchObject({ discharged: false, nextSource: null, applicabilityAuthority: "decision-required" });
  });

  it.each([
    ["the plan has no local result", [], {}],
    ["the applicability choice asked for a new review", [{ ...local, applicability: "request-review" }], {}],
    ["its applicability could not be read", [{ ...local, applicability: "stop", authorityState: "blocked" }], {}],
    ["its findings took a material fix", [{ ...local, outcome: "settled-findings" }], { materialFix: true }],
    ["its coverage was incomplete", [{ ...local, effectiveCoverage: "incremental" }], {}],
    ["the hosted source was chosen for this read", [local], { invocation: { mode: "force", sourceId: "codex-pr" } }],
  ] as const)("requests the hosted source when %s", async (_case, attempts, options) => {
    await expect(read(attempts, options)).resolves.toMatchObject({ discharged: false, nextSource: "codex-pr" });
  });

  it("keeps the hosted source's unsettled findings ahead of it", async () => {
    await expect(read([local, { ...hosted, outcome: "findings" }]))
      .resolves.toMatchObject({ discharged: false, nextSource: null, detail: expect.stringContaining("finding") });
  });

  it("keeps a hosted request still in flight ahead of it", async () => {
    await expect(read([local, { ...hosted, outcome: "pending" }]))
      .resolves.toMatchObject({ discharged: false, nextSource: null, detail: expect.stringContaining("pending request") });
  });

  it("keeps a hosted review of the same pass ahead of it while its applicability is open", async () => {
    await expect(read([local, { ...hosted, logicalPass: local.logicalPass, applicability: "stop",
      authorityState: "decision-required" }]))
      .resolves.toMatchObject({ discharged: false, nextSource: null, applicabilityAuthority: "decision-required" });
  });

  describe.each([
    ["still applies", local, null],
    ["awaits its own applicability decision", { ...local, applicability: "stop", authorityState: "decision-required" },
      "decision-required"],
  ] as const)("beside a converged local review that %s", (_state, latest, ownQuestion) => {
    it("comes after open work and past every other earlier record, in every plan order, chosen by name or not", async () => {
      const plans = [plan, ["delegated-agent", "codex-pr"], ["coderabbit-pr", "delegated-agent", "codex-pr"]] as const;
      for (const sources of plans) for (const sourceId of ["codex-pr", "delegated-agent"]) for (const choice of [undefined, "delegated-agent"])
        for (const outcome of ["clean", "settled-findings", "findings", "pending", "rate-limited", "terminal-failure"] as const)
          for (const state of [{ applicability: "retain-prior-attempt" }, { applicability: "request-review" },
            { applicability: "stop", authorityState: "decision-required" }, { applicability: "stop", authorityState: "blocked" }] as const) {
            const { discharged, nextSource, applicabilityAuthority = null } = await read([latest, { ...hosted, ...state, sourceId, outcome }],
              { sources, ...(choice === undefined ? {} : { invocation: { mode: "force", sourceId: choice } }) });
            const unfinished = outcome === "findings" || outcome === "pending";
            expect({ sources, sourceId, choice, outcome, state, discharged, nextSource, applicabilityAuthority }).toEqual({ sources, sourceId,
              choice, outcome, state, discharged: !unfinished && ownQuestion === null, nextSource: null,
              applicabilityAuthority: unfinished ? null : ownQuestion });
          }
    });
  });

  it.each([
    ["there is no local review", [], {}],
    ["the local review's applicability could not be read", [{ ...local, applicability: "stop", authorityState: "blocked" }], {}],
    ["the applicability choice asked for a new local review", [{ ...local, applicability: "request-review" }], {}],
    ["the local review's findings took a material fix", [{ ...local, outcome: "settled-findings" }], { materialFix: true }],
    ["the local review's coverage was incomplete", [{ ...local, effectiveCoverage: "incremental" }], {}],
  ] as const)("asks whether an earlier hosted review still applies before its findings when %s", async (_case, locals, options) => {
    await expect(read([...locals, { ...hosted, outcome: "findings", applicability: "stop", authorityState: "decision-required" }], options))
      .resolves.toMatchObject({ discharged: false, nextSource: null, applicabilityAuthority: "decision-required" });
  });

  it("holds the plan while another source's evidence can't be read", async () => {
    await expect(read([local], { unreadable: "codex-pr" })).resolves.toMatchObject({
      discharged: false, nextSource: null, detail: "Earlier review evidence is unreadable.",
    });
  });
});

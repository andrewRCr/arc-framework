import { describe, expect, it, vi } from "vitest";
import { assertSchemaAccepts, assertSchemaRefuses } from "../../../../helpers/schema-assertion.js";

import { DeliveryReviewMemberVehicleSchema } from
  "../../../../../src/lib/delivery/review-vehicle.js";
import {
  HostedAwaitResultSchema,
  HostedReviewBodyFindingSchema,
  HostedThreadFindingSchema,
  awaitHostedReview,
  type HostedAwaitClock,
  type HostedReviewObserver,
} from "../../../../../src/scripts/review-gate/hosted/await.js";
import { HostedGitHubReadError } from "../../../../../src/scripts/review-gate/hosted/github.js";
import { createHostedHandleFixture } from "../../../../fixtures/hosted-review.js";
import { unscaledTimeLimit } from "../../../../helpers/time-limit.js";

const HEAD = "a".repeat(40);
const handle = createHostedHandleFixture({
  target: { repository: "owner/repo", pullRequest: 42, headSha: HEAD },
  artifact: {
    kind: "issue-comment",
    id: "IC_kwDO123",
    url: "https://github.com/owner/repo/pull/42#issuecomment-1",
    createdAt: "2026-07-23T12:00:00.000Z",
  },
});
const deliveryVehicle = DeliveryReviewMemberVehicleSchema.parse({
    kind: "delivery-member",
    planId: "123e4567-e89b-12d3-a456-426614174000",
    deliverableId: `sha256:${"d".repeat(64)}`,
    workUnitId: "example",
    head: HEAD,
});
const deliveryHandle = createHostedHandleFixture({
  target: handle.target,
  artifact: handle.artifact,
  vehicle: deliveryVehicle,
});
const incrementalHandle = createHostedHandleFixture({
  requestedCoverage: "incremental",
  target: handle.target,
  artifact: handle.artifact,
});
const nativeCoverageEvidence = {
  schemaVersion: 1 as const,
  kind: "provider-native-incremental" as const,
  sourceId: "coderabbit-pr" as const,
  requestArtifactId: handle.artifact.id,
  status: "established" as const,
  baselineSha: incrementalHandle.admission.correctionScope!.predecessorHeadSha,
  headSha: HEAD,
  providerGeneration: {
    artifactId: "IC_SUMMARY",
    url: "https://github.com/owner/repo/pull/42#issuecomment-summary",
    createdAt: "2026-07-23T11:00:00.000Z",
    updatedAt: "2026-07-23T12:05:00.000Z",
    actorIdentity: "136622811" as const,
    appId: "347564" as const,
  },
};

const CREATED_AT_MS = Date.parse(handle.artifact.createdAt);
const ATTENTION_AFTER_MS = 15 * 60 * 1_000;

function clock(startAt = CREATED_AT_MS): HostedAwaitClock {
  let now = startAt;
  return {
    now: () => now,
    sleep: (milliseconds) => {
      now += milliseconds;
      return Promise.resolve();
    },
  };
}

function observer(observe: HostedReviewObserver["observe"]): HostedReviewObserver {
  return {
    id: "coderabbit-pr",
    readHead: () => Promise.resolve(HEAD),
    observe,
  };
}

describe("hosted review await", () => {
  it.each([
    { boundary: "timeout", startAge: 0 },
    { boundary: "attention", startAge: ATTENTION_AFTER_MS - 2_000 },
  ].flatMap(timing => [
    { ...timing, state: "clean" as const },
    { ...timing, state: "findings" as const },
  ]))("observes a $state review posted during the final sleep at the $boundary boundary", async ({ startAge, state }) => {
    const time = clock(CREATED_AT_MS + startAge);
    const result = await awaitHostedReview({ schemaVersion: 1, handle,
      // eslint-disable-next-line arc/time-limit-class -- the fake clock compares this deadline with the unattended-wait attention threshold
      timeoutMs: unscaledTimeLimit(2_000),
      pollIntervalMs: 500,
    }, {
      clock: time, attentionAfterMs: ATTENTION_AFTER_MS,
      observers: [observer(async (_handle, options) => {
        if (time.now() < CREATED_AT_MS + startAge + 2_000) return { kind: "pending" };
        await new Promise(resolve => setTimeout(resolve, 1));
        options?.signal?.throwIfAborted();
        const reviewUrl = "https://github.com/owner/repo/pull/42#pullrequestreview-late";
        return state === "clean" ? { kind: "clean", reviewUrl } : { kind: "findings", reviewUrl,
          findings: [{ findingId: "late-finding", origin: "review-thread", commentId: "late-comment",
            threadId: "late-thread", settlement: "reply-and-resolve", severity: "major", locus: "src/a.ts:7",
            url: "https://github.com/owner/repo/pull/42#discussion-late", sourceOrdinal: 1 }] };
      })],
    });
    expect(result).toMatchObject({ state, nextAction: state === "clean" ? "complete" : "triage", handle,
      reviewUrl: "https://github.com/owner/repo/pull/42#pullrequestreview-late" });
  });

  it("carries authenticated provider-native coverage evidence into the terminal result", async () => {
    const result = await awaitHostedReview({
      schemaVersion: 1,
      handle: incrementalHandle,
      // eslint-disable-next-line arc/time-limit-class -- the hosted await receives its own deadline while the test checks terminal coverage evidence
      timeoutMs: unscaledTimeLimit(2_000),
      pollIntervalMs: 500,
    }, {
      clock: clock(),
      attentionAfterMs: ATTENTION_AFTER_MS,
      observers: [observer(() => Promise.resolve({
        kind: "clean",
        reviewUrl: "https://github.com/owner/repo/pull/42#pullrequestreview-1",
        coverageEvidence: nativeCoverageEvidence,
      }))],
    });

    expect(result).toMatchObject({
      state: "clean",
      coverageEvidence: nativeCoverageEvidence,
    });
    assertSchemaRefuses(HostedAwaitResultSchema, {
      ...result,
      coverageEvidence: undefined,
    });
  });

  it("accepts the durable response source attached to a findings result", () => {
    assertSchemaAccepts(HostedAwaitResultSchema, {
      schemaVersion: 1,
      mode: "review-hosted-await",
      handle,
      state: "findings",
      nextAction: "triage",
      reviewUrl: "https://github.com/owner/repo/pull/42#pullrequestreview-1",
      findings: [{
        findingId: "PRRT_1",
        origin: "review-thread",
        commentId: "PRRC_1",
        threadId: "PRRT_1",
        settlement: "reply-and-resolve",
        severity: "major",
        locus: "src/index.ts:7",
        url: "https://github.com/owner/repo/pull/42#discussion_r1",
        sourceOrdinal: 1,
      }],
      responseSourceRef: "arc-review-source:v1:hosted:lane-progress%2F1:hosted%2F1",
    });
  });

  it("rejects hosted findings whose ordinals do not match final combined order", () => {
    assertSchemaRefuses(HostedAwaitResultSchema, {
      schemaVersion: 1,
      mode: "review-hosted-await",
      handle,
      state: "findings",
      nextAction: "triage",
      reviewUrl: "https://github.com/owner/repo/pull/42#pullrequestreview-1",
      findings: [{
        findingId: "PRRT_1",
        origin: "review-thread",
        commentId: "PRRC_1",
        threadId: "PRRT_1",
        settlement: "reply-and-resolve",
        severity: "major",
        locus: "src/index.ts:7",
        url: "https://github.com/owner/repo/pull/42#discussion_r1",
        sourceOrdinal: 2,
      }],
    });
  });

  it.each([
    [HostedThreadFindingSchema, {
      findingId: "PRRT_1",
      origin: "review-thread",
      commentId: "PRRC_1",
      threadId: "PRRT_1",
      settlement: "reply-and-resolve",
      locus: "src/index.ts:7",
      url: "https://github.com/owner/repo/pull/42#discussion_r1",
      sourceOrdinal: 1,
    }],
    [HostedReviewBodyFindingSchema, {
      findingId: "PRR_1:0",
      origin: "review-body",
      reviewId: "PRR_1",
      fingerprint: "finding-fingerprint",
      settlement: "not-applicable",
      locus: "src/index.ts:7",
      url: "https://github.com/owner/repo/pull/42#pullrequestreview-1",
      body: "Finding body",
      sourceOrdinal: 1,
    }],
  ] as const)("accepts critical and rejects retired blocker in hosted finding schemas", (schema, finding) => {
    assertSchemaAccepts(schema, { ...finding, severity: "critical" });
    assertSchemaRefuses(schema, { ...finding, severity: "blocker" });
    assertSchemaAccepts(schema, { ...finding, severity: "minor", nit: true });
    assertSchemaRefuses(schema, { ...finding, severity: "major", nit: true });
  });

  it("accepts a pending result that asks for inspection or an explicit extension", () => {
    assertSchemaAccepts(HostedAwaitResultSchema, {
      schemaVersion: 1,
      mode: "review-hosted-await",
      handle,
      action: { schemaVersion: 1, handle },
      state: "pending",
      nextAction: "inspect-or-extend",
      ageMs: ATTENTION_AFTER_MS,
      attentionAfterMs: ATTENTION_AFTER_MS,
      wait: { owner: handle.admission.lineage, ...handle.target, deadline: handle.artifact.createdAt,
        progress: { ageMs: ATTENTION_AFTER_MS, remainingMs: 0 }, rerun: "checks-once", extension: "continueAfterAttention" },
    });
  });

  it("returns a resumable pending state at the bounded deadline", async () => {
    const result = await awaitHostedReview({
      schemaVersion: 1,
      handle,
      // eslint-disable-next-line arc/time-limit-class -- the pending result is asserted at this fake-clock deadline
      timeoutMs: unscaledTimeLimit(2_000),
      pollIntervalMs: 500,
    }, {
      clock: clock(),
      attentionAfterMs: ATTENTION_AFTER_MS,
      observers: [observer(() => Promise.resolve({ kind: "pending" }))],
    });

    expect(result).toMatchObject({
      state: "pending",
      nextAction: "await",
      handle,
      action: { schemaVersion: 1, handle },
      elapsedMs: 2_000,
    });
  });

  it.each([
    ["clean", { kind: "clean", reviewUrl: "https://github.com/owner/repo/pull/42#pullrequestreview-1" }],
    ["findings", {
      kind: "findings",
      reviewUrl: "https://github.com/owner/repo/pull/42#pullrequestreview-1",
      findings: [{
        findingId: "PRRT_1",
        origin: "review-thread",
        commentId: "PRRC_1",
        threadId: "PRRT_1",
        settlement: "reply-and-resolve",
        severity: "major",
        locus: "src/a.ts:7",
        url: "https://github.com/owner/repo/pull/42#discussion_r1",
        sourceOrdinal: 1,
      }],
    }],
    ["rate-limited", { kind: "rate-limited" }],
    ["transient-unavailable", { kind: "transient-unavailable" }],
  ] as const)("normalizes terminal %s observations", async (state, observation) => {
    const result = await awaitHostedReview({
      schemaVersion: 1,
      handle,
      // eslint-disable-next-line arc/time-limit-class -- the hosted await receives its own deadline while the test checks the result state
      timeoutMs: unscaledTimeLimit(2_000),
      pollIntervalMs: 500,
    }, {
      clock: clock(),
      attentionAfterMs: ATTENTION_AFTER_MS,
      observers: [observer(() => Promise.resolve(observation))],
    });

    expect(result.state).toBe(state);
  });

  it("returns stale-target before accepting a provider result", async () => {
    const stale = observer(() => Promise.resolve({ kind: "clean", reviewUrl: "https://example.com/review" }));
    stale.readHead = () => Promise.resolve("b".repeat(40));

    const result = await awaitHostedReview({
      schemaVersion: 1,
      handle,
      // eslint-disable-next-line arc/time-limit-class -- the hosted await receives its own deadline while the test checks a stale target
      timeoutMs: unscaledTimeLimit(2_000),
      pollIntervalMs: 500,
    }, { clock: clock(), attentionAfterMs: ATTENTION_AFTER_MS, observers: [stale] });

    expect(result).toMatchObject({
      state: "stale-target",
      nextAction: "stop",
      expectedHeadSha: HEAD,
      actualHeadSha: "b".repeat(40),
    });
  });

  it("keeps polling through a failed GitHub read and reports it while the review is pending", async () => {
    const observe = vi.fn<HostedReviewObserver["observe"]>()
      .mockRejectedValue(new HostedGitHubReadError("transient-unavailable", "HTTP 502: Bad Gateway"));

    const result = await awaitHostedReview({
      schemaVersion: 1,
      handle,
      // eslint-disable-next-line arc/time-limit-class -- the fake-clock deadline bounds how long failed reads can be retried before yielding pending
      timeoutMs: unscaledTimeLimit(2_000),
      pollIntervalMs: 500,
    }, { clock: clock(), attentionAfterMs: ATTENTION_AFTER_MS, observers: [observer(observe)] });

    expect(result).toMatchObject({
      state: "pending",
      nextAction: "await",
      action: { schemaVersion: 1, handle },
      readFailure: { kind: "transient-unavailable", detail: "HTTP 502: Bad Gateway" },
    });
    expect(observe.mock.calls.length).toBeGreaterThan(1);
  });

  it("takes a review that lands after a failed GitHub read", async () => {
    const observe = vi.fn<HostedReviewObserver["observe"]>()
      .mockRejectedValueOnce(new HostedGitHubReadError("transient-unavailable", "timed out"))
      .mockResolvedValue({ kind: "clean", reviewUrl: "https://example.com/review" });

    const result = await awaitHostedReview({
      schemaVersion: 1,
      handle,
      // eslint-disable-next-line arc/time-limit-class -- the fake-clock deadline leaves room for the next poll to find the review
      timeoutMs: unscaledTimeLimit(2_000),
      pollIntervalMs: 500,
    }, { clock: clock(), attentionAfterMs: ATTENTION_AFTER_MS, observers: [observer(observe)] });

    expect(result).toMatchObject({ state: "clean", nextAction: "complete" });
  });

  it("drops a read failure once a later poll reads the review", async () => {
    const observe = vi.fn<HostedReviewObserver["observe"]>()
      .mockRejectedValueOnce(new HostedGitHubReadError("transient-unavailable", "timed out"))
      .mockResolvedValue({ kind: "pending" });

    const result = await awaitHostedReview({
      schemaVersion: 1,
      handle,
      // eslint-disable-next-line arc/time-limit-class -- the fake-clock deadline ends polling after the read failure has cleared
      timeoutMs: unscaledTimeLimit(2_000),
      pollIntervalMs: 500,
    }, { clock: clock(), attentionAfterMs: ATTENTION_AFTER_MS, observers: [observer(observe)] });

    expect(result).toMatchObject({ state: "pending", nextAction: "await" });
    expect(result).not.toHaveProperty("readFailure");
  });

  it("keeps the last failed read when the deadline cuts off the next one", async () => {
    const observe = vi.fn<HostedReviewObserver["observe"]>()
      .mockRejectedValueOnce(new HostedGitHubReadError("transient-unavailable", "timed out"))
      .mockImplementation((_handle, options) => new Promise((_resolve, reject) => {
        options?.signal?.addEventListener("abort", () => reject(options.signal?.reason));
      }));

    const result = await awaitHostedReview({
      schemaVersion: 1,
      handle,
      // eslint-disable-next-line arc/time-limit-class -- the deadline cuts off the read after the prior failure
      timeoutMs: unscaledTimeLimit(200),
      pollIntervalMs: 100,
    }, { clock: clock(), attentionAfterMs: ATTENTION_AFTER_MS, observers: [observer(observe)] });

    expect(result).toMatchObject({
      state: "pending",
      nextAction: "await",
      readFailure: { kind: "transient-unavailable", detail: "timed out" },
    });
    expect(observe).toHaveBeenCalledTimes(2);
  });

  it("treats a rate-limited head read as a failed read, not the provider's outcome", async () => {
    const limited = observer(() => Promise.resolve({ kind: "pending" }));
    limited.readHead = () => Promise.reject(new HostedGitHubReadError("rate-limited", "HTTP 429: rate limit exceeded"));

    const result = await awaitHostedReview({
      schemaVersion: 1,
      handle,
      // eslint-disable-next-line arc/time-limit-class -- the hosted await receives its own deadline while the test checks a rate-limited read
      timeoutMs: unscaledTimeLimit(2_000),
      pollIntervalMs: 500,
    }, { clock: clock(), attentionAfterMs: ATTENTION_AFTER_MS, observers: [limited] });

    expect(result).toMatchObject({
      state: "pending",
      nextAction: "await",
      readFailure: { kind: "rate-limited", detail: "HTTP 429: rate limit exceeded" },
    });
  });

  it("reports a failed GitHub read when unattended waiting reaches its attention threshold", async () => {
    const failing = observer(() => Promise.reject(new HostedGitHubReadError("transient-unavailable", "timed out")));

    const result = await awaitHostedReview({
      schemaVersion: 1,
      handle,
      // eslint-disable-next-line arc/time-limit-class -- the fake clock exercises the attention threshold within the configured await deadline
      timeoutMs: unscaledTimeLimit(2_000),
      pollIntervalMs: 500,
    }, {
      clock: clock(CREATED_AT_MS + ATTENTION_AFTER_MS),
      attentionAfterMs: ATTENTION_AFTER_MS,
      observers: [failing],
    });

    expect(result).toMatchObject({
      state: "pending",
      nextAction: "inspect-or-extend",
      readFailure: { kind: "transient-unavailable", detail: "timed out" },
    });
  });

  it("preserves request identity across repeated bounded calls", async () => {
    const input = { schemaVersion: 1 as const, handle,
      // eslint-disable-next-line arc/time-limit-class -- the request's fixed window is used for both identity-preserving await calls
      timeoutMs: unscaledTimeLimit(500),
      pollIntervalMs: 500,
    };
    const dependencies = {
      clock: clock(),
      attentionAfterMs: ATTENTION_AFTER_MS,
      observers: [observer(() => Promise.resolve({ kind: "pending" as const }))],
    };

    const first = await awaitHostedReview(input, dependencies);
    const second = await awaitHostedReview(input, { ...dependencies, clock: clock() });

    expect(first.handle).toEqual(handle);
    expect(second.handle).toEqual(handle);
  });

  it("round-trips the exact delivery selector through a terminal await result", async () => {
    const result = await awaitHostedReview({
      schemaVersion: 1,
      handle: deliveryHandle,
      // eslint-disable-next-line arc/time-limit-class -- the explicit request window equals one poll interval for the delivery selector round trip
      timeoutMs: unscaledTimeLimit(500),
      pollIntervalMs: 500,
    }, {
      clock: clock(),
      attentionAfterMs: ATTENTION_AFTER_MS,
      observers: [observer(() => Promise.resolve({
        kind: "clean",
        reviewUrl: "https://github.com/owner/repo/pull/42#pullrequestreview-2",
      }))],
    });

    expect(result).toMatchObject({ state: "clean", handle: deliveryHandle });
  });

  it.each(["readHead", "observe"] as const)(
    "returns resumable pending when %s is aborted at the bounded deadline",
    async (boundary) => {
      const waitForAbort = (signal: AbortSignal | undefined): Promise<never> => new Promise((_, reject) => {
        if (signal === undefined) return reject(new Error("missing bounded-wait signal"));
        signal.addEventListener("abort", () => reject(signal.reason), { once: true });
      });
      const aborted = observer((_handle, options) => boundary === "observe"
        ? waitForAbort(options?.signal)
        : Promise.resolve({ kind: "pending" as const }));
      if (boundary === "readHead") {
        aborted.readHead = (_handle, options) => waitForAbort(options?.signal);
      }

      const result = await awaitHostedReview({
        schemaVersion: 1,
        handle,
        // eslint-disable-next-line arc/time-limit-class -- the stalled read must abort under the configured hosted-await deadline
        timeoutMs: unscaledTimeLimit(5),
        pollIntervalMs: 5,
      }, {
        clock: { now: () => Date.now(), sleep: async () => undefined },
        attentionAfterMs: Number.MAX_SAFE_INTEGER,
        observers: [aborted],
      });

      expect(result).toMatchObject({
        state: "pending",
        nextAction: "await",
        handle,
      });
    },
  );

  it("checks once and requests attention after unattended waiting reaches its limit", async () => {
    const observe = vi.fn(() => Promise.resolve({ kind: "pending" as const }));
    const result = await awaitHostedReview({
      schemaVersion: 1,
      handle,
      // eslint-disable-next-line arc/time-limit-class -- the fake clock checks the attention threshold with this configured await deadline
      timeoutMs: unscaledTimeLimit(2_000),
      pollIntervalMs: 500,
    }, {
      clock: clock(CREATED_AT_MS + ATTENTION_AFTER_MS),
      attentionAfterMs: ATTENTION_AFTER_MS,
      observers: [observer(observe)],
    });

    expect(result).toMatchObject({
      state: "pending",
      nextAction: "inspect-or-extend",
      handle,
      action: { schemaVersion: 1, handle },
      ageMs: ATTENTION_AFTER_MS,
      attentionAfterMs: ATTENTION_AFTER_MS,
    });
    expect(observe).toHaveBeenCalledOnce();
  });

  it("accepts a completed result from the same handle after attention was requested", async () => {
    const input = { schemaVersion: 1 as const, handle,
      // eslint-disable-next-line arc/time-limit-class -- the replay and completion use the same one-interval request window
      timeoutMs: unscaledTimeLimit(500),
      pollIntervalMs: 500,
    };
    const replay = await awaitHostedReview(input, {
      clock: clock(CREATED_AT_MS + ATTENTION_AFTER_MS + 60_000),
      attentionAfterMs: ATTENTION_AFTER_MS,
      observers: [observer(() => Promise.resolve({
        kind: "clean" as const,
        reviewUrl: "https://github.com/owner/repo/pull/42#pullrequestreview-2",
      }))],
    });

    expect(replay).toMatchObject({
      state: "clean",
      nextAction: "complete",
      handle,
    });
  });

  it("caps automatic waiting at the remaining unattended interval", async () => {
    const observe = vi.fn(() => Promise.resolve({ kind: "pending" as const }));
    const result = await awaitHostedReview({
      schemaVersion: 1,
      handle,
      // eslint-disable-next-line arc/time-limit-class -- the remaining unattended interval must cap this longer requested wait
      timeoutMs: unscaledTimeLimit(2_000),
      pollIntervalMs: 500,
    }, {
      clock: clock(CREATED_AT_MS + ATTENTION_AFTER_MS - 500),
      attentionAfterMs: ATTENTION_AFTER_MS,
      observers: [observer(observe)],
    });

    expect(result).toMatchObject({
      state: "pending",
      nextAction: "inspect-or-extend",
      ageMs: ATTENTION_AFTER_MS,
    });
    expect(observe).toHaveBeenCalledTimes(2);
  });

  it("moves the deadline only by an explicit extension, which the returned action carries", async () => {
    const observe = vi.fn(() => Promise.resolve({ kind: "pending" as const }));
    const extendedAt = CREATED_AT_MS + ATTENTION_AFTER_MS + 60_000;
    const time = clock(extendedAt);
    const extended = await awaitHostedReview({ schemaVersion: 1, handle,
      // eslint-disable-next-line arc/time-limit-class -- the request fixes the exact extension the case checks
      timeoutMs: unscaledTimeLimit(2_000), pollIntervalMs: 500,
      continueAfterAttention: true }, { clock: time, attentionAfterMs: ATTENTION_AFTER_MS, observers: [observer(observe)] });
    const deadline = new Date(extendedAt + 2_000).toISOString();
    expect(extended).toMatchObject({ state: "pending", nextAction: "inspect-or-extend", handle, action: { handle, deadline },
      ageMs: ATTENTION_AFTER_MS + 62_000, wait: { deadline, rerun: "checks-once" } });
    expect(observe).toHaveBeenCalledTimes(4);
    if (extended.state !== "pending") throw new Error(JSON.stringify(extended));
    const rerun = await awaitHostedReview({ ...extended.action,
      // eslint-disable-next-line arc/time-limit-class -- the rerun receives the same request window as the extension
      timeoutMs: unscaledTimeLimit(2_000), pollIntervalMs: 500 },
      { clock: time, attentionAfterMs: ATTENTION_AFTER_MS, observers: [observer(observe)] });
    expect(rerun).toMatchObject({ nextAction: "inspect-or-extend", action: { deadline }, wait: { deadline } });
    expect(observe).toHaveBeenCalledTimes(5);
  });

  it("states the owner, pull request, head, absolute deadline and progress of a wait that ends first", async () => {
    const result = await awaitHostedReview({ schemaVersion: 1, handle,
      // eslint-disable-next-line arc/time-limit-class -- the case checks the exact progress after this request window ends
      timeoutMs: unscaledTimeLimit(2_000), pollIntervalMs: 500 }, {
      clock: clock(), attentionAfterMs: ATTENTION_AFTER_MS, observers: [observer(() => Promise.resolve({ kind: "pending" }))],
    });
    const deadline = new Date(CREATED_AT_MS + ATTENTION_AFTER_MS).toISOString();
    expect(result).toMatchObject({ state: "pending", nextAction: "await", action: { handle, deadline }, wait: {
      owner: handle.admission.lineage, repository: "owner/repo", pullRequest: 42, headSha: HEAD, deadline,
      progress: { ageMs: 2_000, remainingMs: ATTENTION_AFTER_MS - 2_000 }, rerun: "resumes",
      extension: "continueAfterAttention" } });
  });

  it("resumes a rerun against the deadline its action carries and does not restart the clock", async () => {
    const pending = () => Promise.resolve({ kind: "pending" as const });
    const later = CREATED_AT_MS + ATTENTION_AFTER_MS + 120_000;
    const carried = new Date(later + 60_000).toISOString();
    const resumed = await awaitHostedReview({ schemaVersion: 1, handle, deadline: carried,
      // eslint-disable-next-line arc/time-limit-class -- the case compares the carried deadline to this longer request window
      timeoutMs: unscaledTimeLimit(120_000), pollIntervalMs: 500 },
      { clock: clock(later), attentionAfterMs: ATTENTION_AFTER_MS, observers: [observer(pending)] });
    expect(resumed).toMatchObject({ state: "pending", nextAction: "inspect-or-extend", action: { deadline: carried },
      wait: { deadline: carried, progress: { remainingMs: 0 }, rerun: "checks-once" } });
    const restarted = await awaitHostedReview({ schemaVersion: 1, handle,
      // eslint-disable-next-line arc/time-limit-class -- the fake clock checks the notice at the shorter carried deadline
      timeoutMs: unscaledTimeLimit(2_000), pollIntervalMs: 500 },
      { clock: clock(CREATED_AT_MS + ATTENTION_AFTER_MS - 500), attentionAfterMs: ATTENTION_AFTER_MS, observers: [observer(pending)] });
    expect(restarted).toMatchObject({ nextAction: "inspect-or-extend",
      wait: { deadline: new Date(CREATED_AT_MS + ATTENTION_AFTER_MS).toISOString() } });
  });

  it("ends after the deadline with its retry rule, checking once without moving it", async () => {
    const observe = vi.fn(() => Promise.resolve({ kind: "pending" as const }));
    const deadline = new Date(CREATED_AT_MS + ATTENTION_AFTER_MS).toISOString();
    const result = await awaitHostedReview({ schemaVersion: 1, handle, deadline,
      // eslint-disable-next-line arc/time-limit-class -- the short request must not move the expired absolute deadline
      timeoutMs: unscaledTimeLimit(2_000), pollIntervalMs: 500 }, {
      clock: clock(CREATED_AT_MS + ATTENTION_AFTER_MS + 300_000), attentionAfterMs: ATTENTION_AFTER_MS, observers: [observer(observe)],
    });
    expect(result).toMatchObject({ state: "pending", nextAction: "inspect-or-extend", action: { deadline },
      wait: { deadline, progress: { remainingMs: 0 }, rerun: "checks-once", extension: "continueAfterAttention" } });
    expect(observe).toHaveBeenCalledOnce();
  });
});

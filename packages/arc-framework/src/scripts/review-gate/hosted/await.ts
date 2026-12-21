/** Bounded passive wait contract for hosted pull-request reviews. */

import { z } from "zod";
import { CanonicalDigestSchema } from "../../../lib/kernel/schema/vocabulary.js";
import {
  boundedWait,
  type BoundedWaitAttempt,
  type BoundedWaitClock,
} from "../bounded-wait.js";
import {
  NormalizedReviewFindingSchema,
  ReviewFindingIdentitySchema,
  ReviewFindingSourceLabelSchema,
  ReviewFindingSourceOrdinalSchema,
  type NormalizedReviewFinding,
} from "../core/finding-records.js";

import {
  HostedAwaitActionSchema,
  HostedTargetSchema,
  hostedAwaitAction,
  hostedLaneAttemptId,
  type HostedProviderId,
  type HostedRequestHandle,
} from "./request.js";
import { ReviewAttemptSchema } from "../policy/review-policy-attempt.js";
import { HostedGitHubReadError } from "./github.js";
import { AWAIT_POLL_INTERVAL_LIMIT_MS, AWAIT_TIMEOUT_LIMIT_MS } from "../await-timing.js";
import { ReviewCommandDiagnosticSchema } from "../core/review-command-diagnostic.js";
import { HostedCompletionSchema, UnobservedHostedCompletionSchema } from "./completion.js";
import { ReviewCopyInDiffSchema } from "../core/review-primitives.js";

const HostedFindingNavigationShape = {
  sourceOrdinal: ReviewFindingSourceOrdinalSchema,
  sourceLabel: ReviewFindingSourceLabelSchema.optional(),
  sourceLabelTruncated: z.literal(true).optional(),
};

const HostedFindingClassificationShape = {
  severity: z.enum(["critical", "major", "minor"]),
  nit: z.literal(true).optional(),
};

interface HostedFindingValidationInput {
  severity: "critical" | "major" | "minor";
  nit?: true;
  sourceLabel?: string;
  sourceLabelTruncated?: true;
}

function validateHostedFinding(
  finding: HostedFindingValidationInput,
  context: z.RefinementCtx,
): void {
  if (finding.nit === true && finding.severity !== "minor") {
    context.addIssue({
      code: "custom",
      message: "nit is valid only for minor findings",
      path: ["nit"],
    });
  }
  if (finding.sourceLabelTruncated === true
    && (finding.sourceLabel === undefined || Array.from(finding.sourceLabel).length !== 512)) {
    context.addIssue({
      code: "custom",
      message: "truncated source labels must retain a 512-code-point prefix",
      path: ["sourceLabelTruncated"],
    });
  }
}

export const HostedThreadFindingSchema = z.strictObject({
  findingId: ReviewFindingIdentitySchema,
  origin: z.literal("review-thread"),
  commentId: z.string().min(1),
  threadId: z.string().min(1),
  settlement: z.literal("reply-and-resolve"),
  ...HostedFindingClassificationShape,
  locus: z.string().min(1),
  url: z.url(),
  ...HostedFindingNavigationShape,
}).superRefine(validateHostedFinding);

export const HostedReviewBodyFindingSchema = z.strictObject({
  findingId: ReviewFindingIdentitySchema,
  origin: z.literal("review-body"),
  reviewId: z.string().min(1),
  fingerprint: z.string().min(1),
  settlement: z.literal("not-applicable"),
  ...HostedFindingClassificationShape,
  locus: z.string().min(1),
  url: z.url(),
  body: z.string().min(1),
  ...HostedFindingNavigationShape,
}).superRefine(validateHostedFinding);

export const HostedFindingSchema = z.discriminatedUnion("origin", [
  HostedThreadFindingSchema,
  HostedReviewBodyFindingSchema,
]);
export type HostedFinding = z.infer<typeof HostedFindingSchema>;

export const HostedFindingsSchema = z.array(HostedFindingSchema).superRefine((findings, context) => {
  for (const [index, finding] of findings.entries()) {
    if (finding.sourceOrdinal !== index + 1) {
      context.addIssue({
        code: "custom",
        message: "source ordinal must match one-based capture order",
        path: [index, "sourceOrdinal"],
      });
    }
  }
});
const NonEmptyHostedFindingsSchema = HostedFindingsSchema.refine((findings) => findings.length > 0, {
  message: "hosted finding results require at least one finding",
});

/**
 * Project one hosted finding without changing its native source navigation.
 *
 * @param finding - Captured hosted finding in final combined source order.
 * @returns The channel-neutral finding consumed by response projections.
 */
export function projectHostedFinding(finding: HostedFinding): NormalizedReviewFinding {
  return NormalizedReviewFindingSchema.parse({
    findingId: finding.findingId,
    severity: finding.severity,
    ...(finding.nit === undefined ? {} : { nit: finding.nit }),
    locus: finding.locus,
    evidenceUrlOrId: finding.url,
    sourceOrdinal: finding.sourceOrdinal,
    ...(finding.sourceLabel === undefined ? {} : { sourceLabel: finding.sourceLabel }),
    ...(finding.sourceLabelTruncated === undefined
      ? {}
      : { sourceLabelTruncated: finding.sourceLabelTruncated }),
  });
}

const ProviderNativeShaSchema = z.string().regex(/^[0-9a-f]{7,40}$/u);
const CodeRabbitNativeIncrementalEvidenceBaseShape = {
  schemaVersion: z.literal(1),
  kind: z.literal("provider-native-incremental"),
  sourceId: z.literal("coderabbit-pr"),
  requestArtifactId: z.string().trim().min(1),
};

/** Immutable provider evidence that either establishes or refuses native incremental coverage. */
export const HostedCoverageEvidenceSchema = z.discriminatedUnion("status", [
  z.strictObject({
    ...CodeRabbitNativeIncrementalEvidenceBaseShape,
    status: z.literal("established"),
    baselineSha: ProviderNativeShaSchema,
    headSha: ProviderNativeShaSchema,
    providerGeneration: z.strictObject({
      artifactId: z.string().trim().min(1),
      url: z.url(),
      createdAt: z.iso.datetime({ offset: true }),
      updatedAt: z.iso.datetime({ offset: true }),
      actorIdentity: z.literal("136622811"),
      appId: z.literal("347564"),
    }),
  }),
  z.strictObject({
    ...CodeRabbitNativeIncrementalEvidenceBaseShape,
    status: z.literal("unestablished"),
    reason: z.enum([
      "provider-incremental-range-missing",
      "provider-incremental-range-ambiguous",
      "provider-incremental-range-mismatch",
    ]),
  }),
]);
export type HostedCoverageEvidence = z.infer<typeof HostedCoverageEvidenceSchema>;

const HostedTerminalCoverageShape = {
  coverageEvidence: HostedCoverageEvidenceSchema.optional(),
};

const HostedObservationSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("pending") }),
  z.strictObject({
    kind: z.literal("clean"),
    reviewUrl: z.url(),
    ...HostedTerminalCoverageShape,
  }),
  z.strictObject({
    kind: z.literal("findings"),
    reviewUrl: z.url(),
    findings: NonEmptyHostedFindingsSchema,
    responseSourceRef: z.string().trim().min(1).optional(),
    ...HostedTerminalCoverageShape,
  }),
  z.strictObject({ kind: z.literal("rate-limited") }),
  z.strictObject({ kind: z.literal("transient-unavailable") }),
  z.strictObject({ kind: z.literal("terminal-failure"), reason: z.string().min(1) }),
]);
export type HostedObservation = z.infer<typeof HostedObservationSchema>;

/** A GitHub read that failed while polling; the review it was reading may still be in progress. */
const HostedReadFailureSchema = z.strictObject({
  kind: z.enum(["rate-limited", "transient-unavailable"]),
  detail: z.string().min(1),
});
type HostedReadFailure = z.infer<typeof HostedReadFailureSchema>;

const HostedAwaitRequestSchema = HostedAwaitActionSchema.unwrap();

// A request above a limit waits at the limit, so only the composed execution timing is bounded.
const TimeoutSecondsSchema = z.int().positive();
const InitialPollIntervalSecondsSchema = z.int().positive();
const TimeoutMsSchema = z.int().positive().max(AWAIT_TIMEOUT_LIMIT_MS);
const PollIntervalMsSchema = z.int().positive().max(AWAIT_POLL_INTERVAL_LIMIT_MS);

export const HostedAwaitEnvelopeSchema = HostedAwaitRequestSchema.safeExtend({
  timeoutSeconds: TimeoutSecondsSchema.optional(),
  initialPollIntervalSeconds: InitialPollIntervalSecondsSchema.optional(),
  continueAfterAttention: z.literal(true).optional(),
}).refine((value) => value.timeoutSeconds === undefined
  || value.initialPollIntervalSeconds === undefined
  || value.initialPollIntervalSeconds <= value.timeoutSeconds, {
  message: "initialPollIntervalSeconds must not exceed timeoutSeconds",
});
export type HostedAwaitEnvelope = z.infer<typeof HostedAwaitEnvelopeSchema>;

export const HostedAwaitExecutionEnvelopeSchema = HostedAwaitRequestSchema.safeExtend({
  timeoutMs: TimeoutMsSchema,
  pollIntervalMs: PollIntervalMsSchema,
  continueAfterAttention: z.literal(true).optional(),
}).refine((value) => value.pollIntervalMs <= value.timeoutMs, {
  message: "pollIntervalMs must not exceed timeoutMs",
});
export type HostedAwaitExecutionEnvelope = z.infer<typeof HostedAwaitExecutionEnvelopeSchema>;

export type HostedAwaitClock = BoundedWaitClock;

export interface HostedReviewObserver {
  id: HostedProviderId;
  readHead(handle: HostedRequestHandle, options?: { signal?: AbortSignal }): Promise<string>;
  observe(handle: HostedRequestHandle, options?: { signal?: AbortSignal }): Promise<unknown>;
}

const HostedAwaitResultBaseSchema = HostedAwaitRequestSchema.safeExtend({
  mode: z.literal("review-hosted-await"),
  /** This call's notices, such as a timing override applied at its limit; never part of a sealed result. */
  diagnostics: z.array(ReviewCommandDiagnosticSchema).min(1).optional(),
});

const HostedAwaitCleanResultSchema = HostedAwaitResultBaseSchema.safeExtend({
  state: z.literal("clean"),
  nextAction: z.enum(["complete", "review-again"]),
  reviewUrl: z.url(),
  completion: HostedCompletionSchema.optional(),
  ...HostedTerminalCoverageShape,
  responseSourceRef: z.string().trim().min(1).optional(),
  hostedResultId: CanonicalDigestSchema.optional(),
  attempt: ReviewAttemptSchema.optional(),
});

const HostedAwaitFindingsResultSchema = HostedAwaitResultBaseSchema.safeExtend({
  state: z.literal("findings"),
  nextAction: z.literal("triage"),
  reviewUrl: z.url(),
  completion: HostedCompletionSchema.optional(),
  findings: NonEmptyHostedFindingsSchema,
  ...HostedTerminalCoverageShape,
  responseSourceRef: z.string().trim().min(1).optional(),
  hostedResultId: CanonicalDigestSchema.optional(),
  attempt: ReviewAttemptSchema.optional(),
});

const HostedAwaitNonTerminalResultSchema = z.union([
  HostedAwaitResultBaseSchema.safeExtend({
    state: z.literal("completion-not-observed"),
    nextAction: z.literal("await"),
    action: HostedAwaitActionSchema,
    completion: UnobservedHostedCompletionSchema,
  }),
  HostedAwaitResultBaseSchema.safeExtend({
    state: z.literal("pending"),
    nextAction: z.literal("await"),
    action: HostedAwaitActionSchema,
    elapsedMs: z.number().nonnegative(),
    readFailure: HostedReadFailureSchema.optional(),
  }),
  HostedAwaitResultBaseSchema.safeExtend({
    state: z.literal("pending"),
    nextAction: z.literal("inspect-or-extend"),
    action: HostedAwaitActionSchema,
    ageMs: z.number().nonnegative(),
    attentionAfterMs: z.number().int().positive(),
    readFailure: HostedReadFailureSchema.optional(),
  }),
  HostedAwaitResultBaseSchema.safeExtend({
    state: z.enum(["rate-limited", "transient-unavailable"]),
    nextAction: z.literal("try-next-source"),
  }),
  HostedAwaitResultBaseSchema.safeExtend({
    state: z.literal("stale-target"),
    nextAction: z.literal("stop"),
    expectedHeadSha: HostedTargetSchema.shape.headSha,
    actualHeadSha: HostedTargetSchema.shape.headSha,
  }),
  HostedAwaitResultBaseSchema.safeExtend({
    state: z.literal("source-unavailable"),
    nextAction: z.literal("stop"),
  }),
  HostedAwaitResultBaseSchema.safeExtend({
    state: z.enum(["malformed-output", "terminal-failure"]),
    nextAction: z.literal("stop"),
    reason: z.string().min(1),
  }),
]);

const HostedAwaitObservedResultSchema = z.union([
  HostedAwaitNonTerminalResultSchema, HostedAwaitCleanResultSchema, HostedAwaitFindingsResultSchema,
]);

/** whether the acknowledged provider must prove a requested incremental range */
export function hostedRequiresCoverageEvidence(handle: HostedRequestHandle): boolean {
  return handle.provider === "coderabbit-pr" && handle.requestedCoverage === "incremental";
}

function validateHostedTerminalCoverage(
  result: z.infer<typeof HostedAwaitObservedResultSchema>,
  context: z.RefinementCtx,
): void {
  if (result.state !== "clean" && result.state !== "findings") return;
  if (result.state === "clean"
    && (result.nextAction === "review-again") !== (result.completion?.kind === "refused-completion")) {
    context.addIssue({ code: "custom", path: ["nextAction"], message: "clean receipts require a fresh read after a refused completion" });
  }
  const nativeIncremental = hostedRequiresCoverageEvidence(result.handle);
  if (nativeIncremental !== (result.coverageEvidence !== undefined)) {
    context.addIssue({
      code: "custom",
      path: ["coverageEvidence"],
      message: nativeIncremental
        ? "CodeRabbit incremental terminal results require provider coverage evidence"
        : "provider-native coverage evidence belongs only to CodeRabbit incremental results",
    });
    return;
  }
  const evidence = result.coverageEvidence;
  if (evidence === undefined) return;
  if (evidence.requestArtifactId !== result.handle.artifact.id) {
    context.addIssue({
      code: "custom",
      path: ["coverageEvidence", "requestArtifactId"],
      message: "provider coverage evidence does not match the admitted request artifact",
    });
  }
  if (evidence.status === "established") {
    const scope = result.handle.admission.correctionScope;
    if (scope === undefined
      || !scope.predecessorHeadSha.startsWith(evidence.baselineSha)
      || !scope.headSha.startsWith(evidence.headSha)
      || evidence.providerGeneration.updatedAt < result.handle.artifact.createdAt) {
      context.addIssue({
        code: "custom",
        path: ["coverageEvidence"],
        message: "provider coverage evidence does not establish the admitted correction range",
      });
    }
  }
}

export const HostedAwaitResultSchema = HostedAwaitObservedResultSchema.superRefine(validateHostedTerminalCoverage);
export type HostedAwaitResult = z.infer<typeof HostedAwaitResultSchema>;

/** Public terminal output carries the sealed producer reference accepted by the policy command. */
export const HostedAwaitCommandResultSchema = z.union([
  HostedAwaitNonTerminalResultSchema,
  HostedAwaitCleanResultSchema.safeExtend({ attempt: ReviewAttemptSchema, reviewCopyInDiff: ReviewCopyInDiffSchema.optional() }),
  HostedAwaitFindingsResultSchema.safeExtend({ attempt: ReviewAttemptSchema, reviewCopyInDiff: ReviewCopyInDiffSchema.optional() }),
]).superRefine(validateHostedTerminalCoverage).superRefine((result, context) => {
  if (result.state !== "clean" && result.state !== "findings") return;
  const attempt = result.attempt;
  if (attempt.outcome !== result.state
    || attempt.sourceId !== result.handle.provider
    || !("reviewOperationId" in attempt)
    || attempt.reviewOperationId !== hostedLaneAttemptId(result.handle)) {
    context.addIssue({ code: "custom", path: ["attempt"],
      message: "terminal hosted output requires its exact policy attempt" });
  }
});

interface HostedAwaitBase {
  schemaVersion: 1;
  mode: "review-hosted-await";
  handle: HostedRequestHandle;
}

function base(handle: HostedRequestHandle): HostedAwaitBase {
  return { schemaVersion: 1, mode: "review-hosted-await", handle };
}

function requestAgeMs(handle: HostedRequestHandle, nowMs: number): number {
  return Math.max(0, nowMs - Date.parse(handle.artifact.createdAt));
}

function attentionRequired(
  handle: HostedRequestHandle,
  ageMs: number,
  attentionAfterMs: number,
  readFailure: HostedReadFailure | undefined,
): HostedAwaitResult {
  return {
    ...base(handle),
    state: "pending",
    nextAction: "inspect-or-extend",
    action: hostedAwaitAction(handle),
    ageMs,
    attentionAfterMs,
    ...(readFailure === undefined ? {} : { readFailure }),
  };
}

function retryableReadFailure(error: unknown): HostedReadFailure | undefined {
  if (!(error instanceof HostedGitHubReadError) || error.kind === "terminal-failure") return undefined;
  return { kind: error.kind, detail: error.message.trim() || error.kind };
}

async function observeHostedReview(
  observer: HostedReviewObserver,
  handle: HostedRequestHandle,
  signal: AbortSignal,
): Promise<BoundedWaitAttempt<HostedAwaitResult>> {
  const actualHeadSha = await observer.readHead(handle, { signal });
  if (actualHeadSha !== handle.target.headSha) {
    return { kind: "return", value: {
      ...base(handle),
      state: "stale-target",
      nextAction: "stop",
      expectedHeadSha: handle.target.headSha,
      actualHeadSha,
    } } as const;
  }

  const rawObservation = await observer.observe(handle, { signal });
  const parsed = HostedObservationSchema.safeParse(rawObservation);
  if (!parsed.success) {
    return { kind: "return", value: {
      ...base(handle),
      state: "malformed-output",
      nextAction: "stop",
      reason: parsed.error.message,
    } } as const;
  }
  const observation = parsed.data;
  if ((observation.kind === "clean" || observation.kind === "findings")
    && hostedRequiresCoverageEvidence(handle)
    && observation.coverageEvidence === undefined) {
    return { kind: "return", value: { ...base(handle), state: "terminal-failure", nextAction: "stop",
      reason: "Hosted incremental review is unavailable. Run a local fix check on delegated-agent or request a complete hosted pass." } };
  }

  if (observation.kind === "clean") {
    return { kind: "return", value: {
      ...base(handle),
      state: "clean",
      nextAction: "complete",
      reviewUrl: observation.reviewUrl,
      ...(observation.coverageEvidence === undefined
        ? {}
        : { coverageEvidence: observation.coverageEvidence }),
    } } as const;
  }
  if (observation.kind === "findings") {
    return { kind: "return", value: {
      ...base(handle),
      state: "findings",
      nextAction: "triage",
      reviewUrl: observation.reviewUrl,
      findings: observation.findings,
      ...(observation.coverageEvidence === undefined
        ? {}
        : { coverageEvidence: observation.coverageEvidence }),
    } } as const;
  }
  if (observation.kind === "rate-limited" || observation.kind === "transient-unavailable") {
    return { kind: "return", value: {
      ...base(handle), state: observation.kind, nextAction: "try-next-source",
    } } as const;
  }
  if (observation.kind === "terminal-failure") {
    return { kind: "return", value: {
      ...base(handle),
      state: "terminal-failure",
      nextAction: "stop",
      reason: observation.reason,
    } } as const;
  }
  return { kind: "continue" } as const;
}

/**
 * Observe one already-requested review until it completes or a timing boundary expires.
 *
 * @param input - Effective await request with a bounded call window.
 * @param dependencies - Provider observers, clock, and unattended-wait attention threshold.
 * @returns A provider result, resumable pending state, or pending state requiring attention.
 */
export async function awaitHostedReview(
  input: unknown,
  dependencies: {
    observers: readonly HostedReviewObserver[];
    clock: HostedAwaitClock;
    attentionAfterMs: number;
  },
): Promise<HostedAwaitResult> {
  const request = HostedAwaitExecutionEnvelopeSchema.parse(input);
  const attentionAfterMs = z.number().int().positive().parse(dependencies.attentionAfterMs);
  const observer = dependencies.observers.find((candidate) => candidate.id === request.handle.provider);
  if (observer === undefined) {
    return {
      ...base(request.handle),
      state: "source-unavailable",
      nextAction: "stop",
    };
  }
  // A failed GitHub read keeps the poll going and is reported if the call ends with the review still pending.
  let readFailure: HostedReadFailure | undefined;
  const poll = async (signal: AbortSignal): Promise<BoundedWaitAttempt<HostedAwaitResult>> => {
    try {
      const observation = await observeHostedReview(observer, request.handle, signal);
      readFailure = undefined;
      return observation;
    } catch (error) {
      const failure = retryableReadFailure(error);
      if (failure === undefined) throw error;
      readFailure = failure;
      return { kind: "continue" };
    }
  };
  const initialAgeMs = requestAgeMs(request.handle, dependencies.clock.now());
  if (initialAgeMs >= attentionAfterMs && request.continueAfterAttention !== true) {
    const attention = () => attentionRequired(
      request.handle,
      requestAgeMs(request.handle, dependencies.clock.now()),
      attentionAfterMs,
      readFailure,
    );
    return boundedWait<HostedAwaitResult>({
      timeoutMs: request.timeoutMs,
      pollIntervalMs: request.pollIntervalMs,
      clock: dependencies.clock,
      deadline: attention,
      attempt: async ({ signal }) => {
        const observation = await poll(signal);
        return observation.kind === "continue" ? { kind: "return", value: attention() } : observation;
      },
    });
  }

  return boundedWait<HostedAwaitResult>({
    timeoutMs: request.continueAfterAttention === true
      ? request.timeoutMs
      : Math.min(request.timeoutMs, attentionAfterMs - initialAgeMs),
    pollIntervalMs: request.pollIntervalMs,
    clock: dependencies.clock,
    deadline: (elapsedMs): HostedAwaitResult => {
      const ageMs = requestAgeMs(request.handle, dependencies.clock.now());
      return ageMs >= attentionAfterMs
        ? attentionRequired(request.handle, ageMs, attentionAfterMs, readFailure)
        : {
            ...base(request.handle),
            state: "pending",
            nextAction: "await",
            action: hostedAwaitAction(request.handle),
            elapsedMs,
            ...(readFailure === undefined ? {} : { readFailure }),
          };
    },
    attempt: ({ signal }) => poll(signal),
  });
}

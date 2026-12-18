import { describe, expect, it, vi } from "vitest";

import { responsePolicyRequestFixture } from "../../../../fixtures/review-response-policy.js";

import { canonicalDigest } from "../../../../../src/lib/kernel/index.js";
import {
  ApprovedDispositionRecordSchema,
  type ApprovedDispositionRecord,
} from "../../../../../src/scripts/review-gate/core/advisory-records.js";
import {
  approveDispositionState,
  createDispositionSet,
  proposeDispositionSet,
} from "../../../../../src/scripts/review-gate/core/dispositions.js";
import {
  createReviewRequirement,
  createReviewTarget,
} from "../../../../../src/scripts/review-gate/core/gate-contract-v2.js";
import type {
  ReviewReceiptV2,
  ReviewTarget,
} from "../../../../../src/scripts/review-gate/core/gate-contract-v2-schema.js";
import { createLocalReviewAdmission } from "../../../../../src/scripts/review-gate/core/local-operation.js";
import { createLocalReviewSource } from "../../../../../src/scripts/review-gate/core/local-review-source.js";
import type {
  LocalReviewState,
} from "../../../../../src/scripts/review-gate/core/operation-state-schema.js";
import { ReduceEnvelopeSchema } from "../../../../../src/scripts/review-gate/core/review-command-envelope.js";
import { bindReviewSourceReference } from "../../../../../src/scripts/review-gate/core/review-source-reference.js";
import type { ReviewResult } from "../../../../../src/scripts/review-gate/core/review-result.js";
import { projectLocalReviewGuidance } from
  "../../../../../src/scripts/review-gate/policy/local-review-guidance.js";
import {
  DurableReviewReductionPort,
  reduceReviewCommand,
  type ReduceCommandDependencies,
  type ReviewReductionAdapterDependencies,
} from "../../../../../src/scripts/review-gate/runtime/reduce-command.js";
import { createLocalReviewReceipt } from "../../../../../src/scripts/review-gate/runtime/local-attestation.js";
import type { RecordedEvaluatorDisclosure } from "../../../../../src/scripts/review-gate/core/evaluator-disclosure.js";
import { acceptedDisclosure, recordedDisclosure } from "../../../../fixtures/evaluator-disclosure.js";

const digest = (value: string): `sha256:${string}` => canonicalDigest({ value });
const objectId = (character: string): string => character.repeat(40);
const durableReceiptRef = "git-common:review-gate/evidence/receipts-v2.json#1";

function localFixture(result: "clean" | "findings" | "failed" | "unavailable" = "clean",
  disclosure?: RecordedEvaluatorDisclosure) {
  const target = createReviewTarget({
    schemaVersion: 2,
    semanticsVersion: "review-gate/v2",
    kind: "change-set",
    repositoryId: "repo-1",
    baseRef: "main",
    diffBaseSha: objectId("a"),
    diffBaseTree: objectId("b"),
    headSha: objectId("c"),
    headTree: objectId("d"),
  });
  const requirement = createReviewRequirement({
    target,
    projection: {
      obligation: "recommended",
      reasons: ["routine-code"],
      rubricVersion: "standard-review/v1",
      rubricDigest: digest("rubric"),
      retrigger: "full-final",
      count: 1,
    },
    acceptableSources: [{ sourceKind: "agent", qualifier: "standard-review/v1" }],
    initialAdmission: "checkpoint",
  });
  if (requirement === null) throw new Error("expected requirement");
  const authority = {
    vehicle: { kind: "work-unit" as const, identity: "review-surface-binding" },
    authorIdentity: "author-1",
    evaluatorIdentity: "evaluator-1",
    attestationRuntimeKind: "arc-cli",
    runtimeIdentity: "arc-cli/0.1.0",
    attestationMechanism: "local-attestation" as const,
  };
  const admission = createLocalReviewAdmission({
    target,
    requirement,
    authority,
    laneSourceId: "delegated-agent",
    lineage: { kind: "candidate" as const, candidateId: "sha256:7777777777777777777777777777777777777777777777777777777777777777" },
    logicalPass: 1,
    retryGeneration: 0,
    coverageAdmission: { requestedCoverage: "complete" },
    policyBindingDigest: digest("binding"),
    requestMechanism: "local-attestation",
  });
  const source = createLocalReviewSource({
    schemaVersion: 1,
    semanticsVersion: "git-object-range/v1",
    repositoryId: target.repositoryId,
    targetId: target.targetId,
    objectFormat: "sha1",
    diffBaseSha: target.diffBaseSha,
    diffBaseTree: target.diffBaseTree,
    headSha: target.headSha,
    headTree: target.headTree,
    reachabilityRef: `refs/arc/review/local/${admission.operationId}`,
    materializationRef: `/tmp/${admission.operationId}`,
  });
  const operation: LocalReviewState = {
    schemaVersion: 1,
    semanticsVersion: "review-operation/v1",
    kind: "local-review",
    operationId: admission.operationId,
    updatedAt: "2026-07-23T17:00:00Z",
    vehicle: authority.vehicle,
    repositoryId: target.repositoryId,
    targetId: target.targetId,
    requestId: admission.carrier.request.requestId,
    policyVersion: requirement.policyVersion,
    policyBindingDigest: admission.policyBindingDigest,
    laneSourceId: admission.laneSourceId,
    scopeMode: admission.scopeMode,
    lineage: admission.lineage,
    logicalPass: admission.logicalPass,
    retryGeneration: admission.retryGeneration,
    coverageAdmission: admission.coverageAdmission,
    attestationRuntimeKind: authority.attestationRuntimeKind,
    sourceRef: "source.json",
    sourceDigest: source.sourceDigest,
    guidance: projectLocalReviewGuidance().projection,
    guidanceDigest: digest("guidance"),
    reviewerInstructions: projectLocalReviewGuidance().reviewerInstructions,
    target,
    requirement,
    request: admission.carrier.request,
    attestation: admission.carrier.attestation,
    cleanupTtlMs: 60_000,
  };
  const finding = {
    findingId: "finding-1",
    severity: "major" as const,
    locus: "src/index.ts:7",
    evidenceUrlOrId: "review:finding-1",
    sourceOrdinal: 1,
  };
  const terminal = result === "findings" ? "findings" : "clean";
  const cleanOrFindings = createLocalReviewReceipt({
    target,
    requirement,
    carrier: admission.carrier,
    result: {
      status: "complete",
      result: terminal,
      repositoryId: target.repositoryId,
      targetId: target.targetId,
      headSha: target.headSha,
      headTree: target.headTree,
      rubricVersion: requirement.rubricVersion,
      rubricDigest: requirement.rubricDigest,
      sourceDigest: source.sourceDigest,
      guidanceDigest: operation.guidanceDigest,
      evaluatorIdentity: authority.evaluatorIdentity,
      reviewRunId: "run-1",
      applicabilityId: null,
      findings: terminal === "findings" ? [finding] : [],
    },
    runtimeIdentity: authority.runtimeIdentity,
    attestationMechanism: authority.attestationMechanism,
    sourceDigest: source.sourceDigest,
    guidanceDigest: operation.guidanceDigest,
    ...(disclosure === undefined ? {} : { disclosure }),
  });
  const receipt: ReviewReceiptV2 = result === "failed" || result === "unavailable"
    ? { ...cleanOrFindings, result }
    : cleanOrFindings;
  return { target, operation, source, receipt, finding, authority };
}

function localResult(records: ReturnType<typeof localFixture>): ReviewResult {
  if (records.receipt.result !== "clean" && records.receipt.result !== "findings") {
    throw new Error("local result fixture must be terminal");
  }
  return {
    kind: "attested-local",
    vehicle: records.operation.vehicle,
    producerId: records.operation.operationId,
    repositoryId: records.operation.repositoryId,
    target: records.target,
    sourceIdentity: records.operation.request.evaluatorIdentity,
    originalOutcome: records.receipt.result,
    findings: records.receipt.findings,
    resultDigest: canonicalDigest({
      domain: "test.review-result/local",
      producerId: records.operation.operationId,
      receipt: records.receipt,
    }),
    admission: {
      lineage: records.operation.lineage,
      logicalPass: records.operation.logicalPass,
      retryGeneration: records.operation.retryGeneration,
      requestedCoverage: "complete",
      effectiveCoverage: "complete",
      scopeMode: records.operation.scopeMode,
      policyVersion: records.operation.policyVersion,
    },
    receiptRef: durableReceiptRef,
    localSourceRef: records.operation.sourceRef,
    requirement: records.operation.requirement,
    request: records.operation.request,
  };
}

function approvedLocal(records: ReturnType<typeof localFixture>): ApprovedDispositionRecord {
  const result = localResult(records);
  const disposition = approveDispositionState({
    proposed: proposeDispositionSet(createDispositionSet({
      schemaVersion: 2,
      semanticsVersion: "review-gate/v2",
      targetId: records.operation.targetId,
      producerId: result.producerId,
      resultDigest: result.resultDigest,
      policyVersion: records.operation.policyVersion,
      rubricVersion: records.operation.requirement.rubricVersion,
      rubricDigest: records.operation.requirement.rubricDigest,
      proposedBy: records.operation.attestation.runtimeIdentity,
      proposedVerification: "full",
      findings: [{
        findingId: records.finding.findingId,
        sourceIdentity: records.operation.request.evaluatorIdentity,
        locus: records.finding.locus,
        sourceVerification: "verified",
        verificationRefs: ["source:src/index.ts:7"],
        reportedSeverity: records.finding.severity,
        verifiedSeverity: records.finding.severity,
        disposition: "reject",
        gating: "blocking",
        rationale: "The source supports this disposition.",
        recommendation: "Record the disposition.",
        openQuestions: [],
      }],
    })),
    approvedBy: records.authority.authorIdentity,
    approvedAt: "2026-07-23T20:00:00Z",
  });
  return ApprovedDispositionRecordSchema.parse({
    schemaVersion: 1,
    semanticsVersion: "review-advisory/v1",
    repositoryId: records.operation.repositoryId,
    operationId: records.operation.operationId,
    candidate: { workUnit: "example", candidateId: `sha256:${"c".repeat(64)}` },
    errand: null,
    deliveryMember: null,
    source: {
      kind: "attested-local",
      receiptRef: bindReviewSourceReference({
        kind: "attested-local",
        operationId: records.operation.operationId,
        durableRef: durableReceiptRef,
      }),
      localSourceRef: records.operation.sourceRef,
    },
    currentDispositionSetId: disposition.dispositionSet.dispositionSetId,
    approvedDispositionLineage: [{
      approvedDisposition: disposition,
      responsePolicyRequest: responsePolicyRequestFixture({
        headSha: records.target.headSha,
        sourceId: records.operation.laneSourceId,
        reviewOperationId: records.operation.operationId,
      }),
      fixAuthorization: null,
      errandFixResponse: null,
      deliveryMemberFixResponse: null,
      predecessorDispositionSetId: null,
      successorDispositionSetId: null,
    }],
  });
}

function localDependencies(
  records: ReturnType<typeof localFixture>,
  disposition: ApprovedDispositionRecord | null = null,
) {
  const publishOperation = vi.fn();
  const adapterDependencies: ReviewReductionAdapterDependencies = {
    operationStore: {
      readOperation: async () => ({ version: 1, state: records.operation }),
      publishOperation,
    },
    sourceStore: {
      readSource: async () => records.source,
      appendSource: vi.fn(),
    },
    resultReader: { readResult: async () => localResult(records) },
    dispositionStore: {
      readDispositionRecord: async () => disposition,
    },
    readReceiptEntries: async () => [{
      receipt: records.receipt,
      durableEvidenceRef: durableReceiptRef,
    }],
    confirmTarget: async (target) => ({ state: "current", target }),
  };
  const dependencies = {
    reductionPort: new DurableReviewReductionPort(adapterDependencies),
  };
  return {
    dependencies,
    adapterDependencies,
    publishOperation,
  };
}

function changedTarget(target: ReviewTarget): ReviewTarget {
  return createReviewTarget({
    schemaVersion: target.schemaVersion,
    semanticsVersion: target.semanticsVersion,
    kind: target.kind,
    repositoryId: target.repositoryId,
    baseRef: target.baseRef,
    diffBaseSha: target.diffBaseSha,
    diffBaseTree: target.diffBaseTree,
    headSha: objectId("e"),
    headTree: objectId("f"),
  });
}

describe("review reduction command boundary", () => {
  it("dispatches a validated operation through the reduction port", async () => {
    const records = localFixture();
    const projected = {
      schemaVersion: 1 as const,
      semanticsVersion: "review-advisory/v1" as const,
      operationId: records.operation.operationId,
      persistedVersion: 1,
      currentTarget: records.target,
      state: "advisory-complete" as const,
      nextAction: "none" as const,
    };
    const expected = ReduceEnvelopeSchema.parse({
      schemaVersion: 1,
      mode: "review-reduce",
      diagnostics: [],
      state: "advisory-complete",
      nextAction: "none",
      payload: {
        operationId: records.operation.operationId,
        persistedVersion: 1,
        currentTarget: records.target,
        projection: projected,
      },
    });
    const dependencies: ReduceCommandDependencies = {
      reductionPort: { reduce: async () => expected },
    };

    await expect(reduceReviewCommand({
      schemaVersion: 1,
      operationId: records.operation.operationId,
    }, dependencies)).resolves.toEqual(expected);
  });
});

describe("review reduction command: attested local", () => {
  it.each([
    ["recorded without a disclosure", undefined, "disclosure not recorded"],
    ["recording an ordinary run", recordedDisclosure(), null],
    ["recording an accepted separation failure", acceptedDisclosure(), expect.stringContaining("owner-1 accepted this result at 2026-12-10T18:00:00Z.")],
  ])("maps clean, undispositioned findings, and completely dispositioned findings, %s", async (_case, disclosure, disclosureLine) => {
    const clean = localFixture("clean", disclosure);
    await expect(reduceReviewCommand({
      schemaVersion: 1,
      operationId: clean.operation.operationId,
    }, localDependencies(clean).dependencies)).resolves.toMatchObject({
      state: "advisory-complete",
      nextAction: "none",
      payload: { projection: { state: "advisory-complete" }, disclosureLine },
    });

    const findings = localFixture("findings", disclosure);
    await expect(reduceReviewCommand({
      schemaVersion: 1,
      operationId: findings.operation.operationId,
    }, localDependencies(findings).dependencies)).resolves.toMatchObject({
      state: "findings",
      nextAction: "respond",
      payload: {
        projection: { state: "findings" },
        responseSource: { kind: "attested-local" },
        disclosureLine,
      },
    });

    await expect(reduceReviewCommand({
      schemaVersion: 1,
      operationId: findings.operation.operationId,
    }, localDependencies(findings, approvedLocal(findings)).dependencies)).resolves.toMatchObject({
      state: "settled",
      nextAction: "none",
      payload: { projection: { state: "settled" }, disclosureLine },
    });
  });

  it.each(["failed", "unavailable"] as const)("maps an imported %s receipt to local attest retry", async (result) => {
    const records = localFixture(result);
    await expect(reduceReviewCommand({
      schemaVersion: 1,
      operationId: records.operation.operationId,
    }, localDependencies(records).dependencies)).resolves.toMatchObject({
      state: "retryable",
      payload: {
        retryCommand: "local-attest",
        requestRef: records.operation.requestId,
      },
    });
  });

  it("rejects multiple terminal receipts for one local operation", async () => {
    const records = localFixture();
    const setup = localDependencies(records);
    setup.adapterDependencies.readReceiptEntries = async () => [
      {
        receipt: records.receipt,
        durableEvidenceRef: durableReceiptRef,
      },
      {
        receipt: records.receipt,
        durableEvidenceRef: "git-common:review-gate/evidence/receipts-v2.json#2",
      },
    ];

    await expect(reduceReviewCommand({
      schemaVersion: 1,
      operationId: records.operation.operationId,
    }, setup.dependencies)).rejects.toThrow("local review operation has multiple terminal receipts");
  });

  it("returns stale-target before reading advisory records", async () => {
    const records = localFixture();
    const setup = localDependencies(records);
    const readReceiptEntries = vi.fn();
    setup.adapterDependencies.readReceiptEntries = readReceiptEntries;
    setup.adapterDependencies.confirmTarget = async () => ({
      state: "stale-target",
      attemptedTarget: records.target,
      currentTarget: changedTarget(records.target),
    });
    await expect(reduceReviewCommand({
      schemaVersion: 1,
      operationId: records.operation.operationId,
    }, setup.dependencies)).resolves.toMatchObject({
      state: "stale-target",
      nextAction: "prepare-current-target",
    });
    expect(readReceiptEntries).not.toHaveBeenCalled();
  });

  it("rejects source and disposition reference mismatches as corrupt state", async () => {
    const records = localFixture("findings");
    const sourceMismatch = localDependencies(records);
    sourceMismatch.adapterDependencies.sourceStore.readSource = async () => ({
      ...records.source,
      sourceDigest: digest("tampered-source"),
    });
    await expect(reduceReviewCommand({
      schemaVersion: 1,
      operationId: records.operation.operationId,
    }, sourceMismatch.dependencies)).rejects.toThrow("source snapshot mismatch");

    const disposition = approvedLocal(records);
    const dispositionMismatch = localDependencies(records, {
      ...disposition,
      source: {
        kind: "attested-local",
        receiptRef: bindReviewSourceReference({
          kind: "attested-local",
          operationId: records.operation.operationId,
          durableRef: "git-common:review-gate/evidence/receipts-v2.json#99",
        }),
        localSourceRef: records.operation.sourceRef,
      },
    });
    await expect(reduceReviewCommand({
      schemaVersion: 1,
      operationId: records.operation.operationId,
    }, dispositionMismatch.dependencies)).rejects.toThrow("disposition snapshot mismatch");
  });

  it.each(["producer", "result digest"] as const)(
    "refuses an approved local disposition bound to a substituted %s",
    async (substitution) => {
      const records = localFixture("findings");
      const setup = localDependencies(records, approvedLocal(records));
      const result = localResult(records);
      setup.adapterDependencies.resultReader.readResult = async () => substitution === "producer"
        ? { ...result, producerId: "later-review-operation" }
        : { ...result, resultDigest: digest("later-review-result") };

      await expect(reduceReviewCommand({
        schemaVersion: 1,
        operationId: records.operation.operationId,
      }, setup.dependencies)).rejects.toThrow("disposition snapshot mismatch");
    },
  );

  it("reduces an approved regraded reviewer nit without treating it as stale", async () => {
    const records = localFixture("findings");
    const sourceFinding = records.receipt.findings[0];
    if (sourceFinding === undefined) throw new Error("expected a source finding");
    Object.assign(sourceFinding, { severity: "minor", nit: true });

    const approvedDisposition = approvedLocal(records);
    const dispositionSet = createDispositionSet({
      schemaVersion: 2,
      semanticsVersion: "review-gate/v2",
      targetId: records.operation.targetId,
      producerId: localResult(records).producerId,
      resultDigest: localResult(records).resultDigest,
      policyVersion: records.operation.policyVersion,
      rubricVersion: records.operation.requirement.rubricVersion,
      rubricDigest: records.operation.requirement.rubricDigest,
      proposedBy: records.operation.attestation.runtimeIdentity,
      proposedVerification: "full",
      findings: [{
        findingId: records.finding.findingId,
        sourceIdentity: records.operation.request.evaluatorIdentity,
        locus: records.finding.locus,
        sourceVerification: "verified",
        verificationRefs: ["source:src/index.ts:7"],
        reportedSeverity: "minor",
        reportedNit: true,
        verifiedSeverity: "major",
        disposition: "reject",
        rationale: "The source supports this disposition.",
        recommendation: "Record the disposition.",
        openQuestions: [],
      }],
    });
    const replacement = approveDispositionState({
      proposed: proposeDispositionSet(dispositionSet),
      approvedBy: records.authority.authorIdentity,
      approvedAt: "2026-07-23T20:00:00Z",
    });
    const disposition = ApprovedDispositionRecordSchema.parse({
      ...approvedDisposition,
      currentDispositionSetId: replacement.dispositionSet.dispositionSetId,
      approvedDispositionLineage: approvedDisposition.approvedDispositionLineage.map((node) => ({
        ...node,
        approvedDisposition: replacement,
      })),
    });

    await expect(reduceReviewCommand({
      schemaVersion: 1,
      operationId: records.operation.operationId,
    }, localDependencies(records, disposition).dependencies)).resolves.toMatchObject({
      state: "settled",
      nextAction: "none",
    });
  });
});

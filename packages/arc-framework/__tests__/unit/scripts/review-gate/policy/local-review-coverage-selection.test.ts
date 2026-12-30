import { nextPassFactsFixture } from "../../../../fixtures/next-pass-facts.js";
import { approvedRecord, performedFix } from "../../../../fixtures/review-response-proof.js";
import { nativeListingRefusal } from "../../../../fixtures/native-refusal.js";
import { firstReviewNextPassContext } from "../../../../fixtures/review-next-pass.js";
import { withReviewNextPassContext } from "../../../../fixtures/review-next-pass.js";
/** Unit coverage for typed non-delivery local review coverage recovery. */

import { deriveReviewNextPassContext, type ReviewNextPassInput } from "../../../../../src/scripts/review-gate/policy/review-next-pass.js";
import { describe, expect, it, vi } from "vitest";

import { canonicalDigest } from "../../../../../src/lib/kernel/index.js";
import { SlugSchema } from "../../../../../src/lib/kernel/schema/slug.js";
import type { RawGitExec } from "../../../../../src/lib/git/exec.js";
import { makeGitProcessError, scriptGitExec, scriptRawGitExec } from "../../../../helpers/git-exec-fake.js";
import {
  createCandidateReviewResponseEvidence, createCandidateSubjectSnapshot, type CandidateManagedRecordV1,
} from "../../../../../src/lib/work-unit/candidate-attestation.js";
import {
  createReviewRequirement,
  createReviewTarget,
} from "../../../../../src/scripts/review-gate/core/gate-contract-v2.js";
import type {
  ReviewResultReader,
} from "../../../../../src/scripts/review-gate/core/ports.js";
import type { LaneSubjectLineage } from
  "../../../../../src/scripts/review-gate/core/lane-admission.js";
import type { ReviewResult } from
  "../../../../../src/scripts/review-gate/core/review-result.js";
import {
  confirmDeliveryMemberIncrementalApplicability,
  confirmErrandFixResponseApplicability,
  confirmNonDeliveryIncrementalApplicability,
  confirmPrivateCandidateCorrectionBasis,
  resolveLocalReviewCoverageSelection,
} from
  "../../../../../src/scripts/review-gate/policy/local-review-coverage-selection.js";
import { resolveReviewPolicy } from
  "../../../../../src/scripts/review-gate/policy/review-policy-driver.js";
import { projectGitReviewContributionApplicability } from
  "../../../../../src/scripts/review-gate/policy/git-review-contribution-applicability.js";
import { resolveEvidenceBoundReviewPolicy } from
  "../../../../../src/scripts/review-gate/policy/review-policy-evidence.js";
import type { StandardReviewObligationProjection } from
  "../../../../../src/scripts/review-gate/policy/standard-review-projection-schema.js";

const objectId = (character: string): string => character.repeat(40);
const digest = (value: string) => canonicalDigest({ value });
const lineage = { kind: "candidate" as const, candidateId: digest("candidate") };
const standardReview = {
  obligation: "required" as const,
  reasons: ["routine-code" as const],
  rubricVersion: "standard-review/v1",
  rubricDigest: digest("rubric"),
  retrigger: "incremental" as const,
  count: 1 as const,
};

function carriedProofExec(mechanical = true): RawGitExec {
  const trees = new Map([
    [objectId("0"), objectId("1")],
    [objectId("1"), objectId("4")],
    [objectId("a"), objectId("5")],
    [objectId("2"), objectId("6")],
    [objectId("b"), objectId("7")],
    [objectId("3"), objectId("8")],
    [objectId("c"), objectId("9")],
  ]);
  const bytes = (value: string) => ({ stdout: new TextEncoder().encode(value) });
  const mergedTrees = new Map([
    [`${objectId("2")} ${objectId("a")}`, objectId("d")],
    [`${objectId("3")} ${objectId("a")}`, objectId("e")],
    [`${objectId("3")} ${objectId("b")}`, objectId(mechanical ? "9" : "f")],
  ]);
  return scriptRawGitExec([
    {
      match: { predicate: (args) => args[0] === "rev-parse" && args.at(-1) === "HEAD^{commit}" },
      responses: [bytes(`${objectId("a")}\n`)],
    },
    {
      match: { predicate: (args) => args[0] === "rev-parse" &&
        trees.has(/^([0-9a-f]+)\^\{(commit|tree)\}$/u.exec(args.at(-1) ?? "")?.[1] ?? "") },
      responses: [({ args }) => {
        const match = /^([0-9a-f]+)\^\{(commit|tree)\}$/u.exec(args.at(-1) ?? "")!;
        return bytes(`${match[2] === "commit" ? match[1] : trees.get(match[1]!)}\n`);
      }],
    },
    {
      match: { predicate: (args) => args[0] === "merge-tree" && !args.includes("--name-only") },
      responses: [bytes(`${objectId("4")}\n`)],
    },
    {
      match: { predicate: (args) => args[0] === "merge-tree" && args.includes("--name-only") &&
        mergedTrees.has(`${args.at(-2)} ${args.at(-1)}`) },
      responses: [({ args }) => bytes(`${mergedTrees.get(`${args.at(-2)} ${args.at(-1)}`)}\n`)],
    },
    {
      match: { predicate: (args) => args[0] === "diff" && args.includes("--name-only") },
      responses: [bytes("src/example.ts\0")],
    },
  ]).exec;
}

function target(headSha: string) {
  return createReviewTarget({
    schemaVersion: 2,
    semanticsVersion: "review-gate/v2",
    kind: "change-set",
    repositoryId: "repo-1",
    baseRef: "main",
    diffBaseSha: objectId("0"),
    diffBaseTree: objectId("1"),
    headSha,
    headTree: objectId("2"),
  });
}

function completeLocalResult(
  resultLineage: LaneSubjectLineage = lineage,
  projection: StandardReviewObligationProjection = standardReview,
): Extract<ReviewResult, { kind: "attested-local" }> {
  const predecessorTarget = target(objectId("a"));
  const requirement = createReviewRequirement({
    target: predecessorTarget,
    projection,
    acceptableSources: [{ sourceKind: "agent", qualifier: "standard-review/v1" }],
    initialAdmission: "checkpoint",
  });
  if (requirement === null) throw new Error("expected standard review requirement");
  return {
    kind: "attested-local",
    vehicle: { kind: "work-unit", identity: "example" },
    producerId: "local-predecessor",
    repositoryId: predecessorTarget.repositoryId,
    target: predecessorTarget,
    sourceIdentity: "delegated-agent",
    originalOutcome: "clean",
    findings: [],
    resultDigest: digest("result"),
    admission: {
      lineage: resultLineage,
      logicalPass: 1,
      retryGeneration: 0,
      requestedCoverage: "complete",
      effectiveCoverage: "complete",
      scopeMode: "whole-target",
      policyVersion: requirement.policyVersion,
    },
    receiptRef: "refs/arc/review/receipts/local-predecessor",
    localSourceRef: "refs/arc/review/local/local-predecessor",
    requirement,
    request: {} as never,
  };
}

function fixedLocalResult(owner: LaneSubjectLineage = lineage,
  projection: StandardReviewObligationProjection = standardReview) {
  const predecessor = completeLocalResult(owner, projection);
  return { ...predecessor, originalOutcome: "findings" as const,
    findings: [{ findingId: "finding-1", severity: "minor" as const, locus: "src/example.ts:1",
      evidenceUrlOrId: "finding-1", sourceOrdinal: 1 }] };
}

function incrementalLocalResult(): ReviewResult {
  const predecessor = completeLocalResult();
  return {
    ...predecessor,
    producerId: "incremental-predecessor",
    target: target(objectId("b")),
    admission: {
      ...predecessor.admission,
      requestedCoverage: "incremental",
      effectiveCoverage: "incremental",
      correctionScope: {
        schemaVersion: 1,
        predecessorProducerId: "missing-complete-root",
        predecessorHeadSha: objectId("a"),
        basisHeadSha: objectId("a"),
        headSha: objectId("b"),
        requiredFindings: [],
      },
    },
  };
}

function dependencies(predecessor: ReviewResult, producedHeadSha = objectId("c"),
  verification: "targeted" | "focused" | "full" = "focused") {
  const record = predecessor.originalOutcome === "findings" ? approvedRecord(predecessor, [{
    sourceVerification: "verified", verifiedSeverity: "minor", disposition: "fix",
  }], verification) : null;
  return {
    resultReader: { readResult: async (producerId: string) => {
      if (producerId !== predecessor.producerId) throw new Error("missing result");
      return predecessor;
    } },
    dispositionStore: { readDispositionRecord: async () => record,
      appendDispositionRecord: async () => ({ dispositionRecordRef: "unused" }) },
    readResponsePerformance: async () => record === null ? null : { ...performedFix(predecessor, record), producedHeadSha },
    confirmCurrentApplicability: async () => "applicable" as const,
  };
}

async function resolveWithEvidence(
  input: Omit<Parameters<typeof resolveLocalReviewCoverageSelection>[0], "nextPassContext" | "facts"> & { lineage: LaneSubjectLineage },
  proof: Pick<ReviewNextPassInput, "resultReader" | "dispositionStore"> & {
    readResponsePerformance?: ReviewNextPassInput["readResponsePerformance"];
    confirmIncrementalApplicability?: ReviewNextPassInput["confirmApplicability"];
    confirmCurrentApplicability?: (predecessor: ReviewResult, target: ReviewResult["target"])
      => ReturnType<NonNullable<ReviewNextPassInput["confirmCurrentApplicability"]>>;
    deltaAdmission?: ReviewNextPassInput["deltaAdmission"];
  },
) {
  const terminal = input.policy.state === "coverage-required" ? input.policy.payload.attemptedSources.at(-1) : undefined;
  const producerId = terminal !== undefined && "reviewOperationId" in terminal
    ? terminal.reviewOperationId : input.predecessorOperationId;
  const predecessor = producerId === undefined ? null : await proof.resultReader.readResult(producerId).catch(() => null);
  const nextPassContext = await deriveReviewNextPassContext({ predecessor, completedPasses: predecessor?.admission.logicalPass ?? 0, completePasses: predecessor === null ? 0 : 1,
    currentTarget: input.target, currentLineage: input.lineage, standardReview: input.standardReview,
    resultReader: proof.resultReader, dispositionStore: proof.dispositionStore,
    readResponsePerformance: proof.readResponsePerformance ?? (async () => null),
    confirmApplicability: proof.confirmIncrementalApplicability,
    confirmCurrentApplicability: proof.confirmCurrentApplicability === undefined ? undefined
      : predecessor => proof.confirmCurrentApplicability!(predecessor, input.target),
    ...(proof.deltaAdmission === undefined ? {} : { deltaAdmission: proof.deltaAdmission }),
  });
  const facts = nextPassFactsFixture();
  facts.chainProven = nextPassContext.incremental !== null;
  if (!facts.chainProven) facts.rangeSize.fix = null;
  return resolveLocalReviewCoverageSelection({ ...input, nextPassContext, facts });
}

function readyPolicy(headSha: string, projection: StandardReviewObligationProjection = standardReview) {
  return resolveReviewPolicy(withReviewNextPassContext({
    schemaVersion: 1,
    target: { repository: "local/repo-1", pullRequest: null, headSha },
    lane: "standard",
    frontlineActive: false,
    standardReview: projection,
    completedPasses: 1,
    attempts: [],
    sources: ["delegated-agent"],
    maxPasses: 2,
    invocation: { mode: "force", sourceId: "delegated-agent" },
  }));
}

describe("local review coverage selection", () => {
  it("withholds a private Candidate correction choice without performed response or Candidate authority", async () => {
    const predecessor = {
      ...completeLocalResult(),
      originalOutcome: "findings" as const,
    };
    const currentTarget = target(objectId("b"));
    const exec = vi.fn(async () => { throw new Error("Git proof must not run without response authority"); });
    const readResponsePerformance = vi.fn(async () => null);
    const common = {
      predecessor,
      currentTarget,
      currentLineage: lineage,
      cwd: "/fixture",
      baseRef: "main",
      exec,
      observeTarget: async () => currentTarget,
      readResponsePerformance,
    };
    await expect(confirmPrivateCandidateCorrectionBasis({
      ...common,
      candidate: null,
    })).resolves.toBe("unavailable");
    expect(readResponsePerformance).not.toHaveBeenCalled();
    await expect(confirmPrivateCandidateCorrectionBasis({
      ...common,
      candidate: {
        attestation: { candidateId: lineage.candidateId, workUnit: "example" },
        transitions: [],
      } as unknown as CandidateManagedRecordV1,
    })).resolves.toBe("unavailable");
    expect(readResponsePerformance).toHaveBeenCalledOnce();
    expect(exec).not.toHaveBeenCalled();
  });

  it("raises a refused private Candidate response-performance read whole, and proves the correction once it answers", async () => {
    const predecessor = { ...completeLocalResult(), originalOutcome: "findings" as const };
    const currentTarget = target(objectId("b"));
    const subject = createCandidateSubjectSnapshot([]), dispositionId = digest("disposition");
    const response = createCandidateReviewResponseEvidence({ candidateId: lineage.candidateId,
      oldTarget: { revision: objectId("a"), subject }, newTarget: { revision: objectId("b"), subject }, dispositionId,
      approvedBy: "test-user", appliedBy: "test-user", applicability: "full", approvedVerification: "full",
      verificationEvidenceRefs: ["verified-response"], implementationChanged: true });
    const { exec } = scriptGitExec([
      { match: { predicate: args => args[0] === "merge-base" && args.at(-1) === objectId("9") },
        responses: [{ stdout: `${objectId("0")}\n` }] },
      { match: { predicate: args => args[0] === "diff" && args.includes("--name-only") }, responses: [{ stdout: "" }] },
      { match: { predicate: args => args[0] === "rev-parse" && /\^\{tree\}$/u.test(args.at(-1) ?? "") },
        responses: [{ stdout: `${objectId("2")}\n` }] },
    ]);
    const refusal = nativeListingRefusal();
    let repaired = false;
    const input = {
      predecessor, currentTarget, currentLineage: lineage, cwd: "/fixture", baseRef: "main", exec,
      readObservedBaseTip: async () => objectId("9"),
      observeTarget: async () => currentTarget,
      readResponsePerformance: async () => {
        if (!repaired) throw refusal;
        return { schemaVersion: 1 as const, producerId: predecessor.producerId, dispositionSetId: dispositionId,
          originatingHeadSha: objectId("a"), producedHeadSha: objectId("b"), performedAt: "2026-10-20T12:00:00Z" };
      },
      candidate: {
        attestation: { candidateId: lineage.candidateId, workUnit: "example" },
        transitions: [response],
      } as unknown as CandidateManagedRecordV1,
    };
    await expect(confirmPrivateCandidateCorrectionBasis(input)).rejects.toBe(refusal);
    repaired = true;
    await expect(confirmPrivateCandidateCorrectionBasis(input)).resolves.toBe("applicable");
  });

  it("raises a native refusal observing a delivery member's live target whole, and proves the member once it reads", async () => {
    const memberLineage = { kind: "delivery-member" as const, planId: "123e4567-e89b-42d3-a456-426614174000",
      workUnitId: SlugSchema.parse("example"), deliverableId: digest("member") };
    const memberTarget = (headSha: string) => createReviewTarget({ schemaVersion: 2, semanticsVersion: "review-gate/v2",
      kind: "delivery-member", repositoryId: "repo-1", baseRef: "main", diffBaseSha: objectId("0"), diffBaseTree: objectId("1"),
      headSha, headTree: objectId("2") });
    const predecessor = { ...completeLocalResult(memberLineage), target: memberTarget(objectId("a")) };
    const currentTarget = memberTarget(objectId("b"));
    const refusal = nativeListingRefusal();
    let repaired = false;
    const trees = new Map([[objectId("0"), objectId("1")], [objectId("a"), objectId("2")], [objectId("b"), objectId("2")]]);
    const bytes = (value: string) => ({ stdout: new TextEncoder().encode(`${value}\n`) });
    const exec = scriptRawGitExec([{ match: { predicate: args => args[0] === "rev-parse" },
      responses: [({ args }) => {
        const [, revision, kind] = /^([0-9a-f]+)\^\{(commit|tree)\}$/u.exec(args.at(-1) ?? "") ?? [];
        return bytes(kind === "commit" ? revision ?? "" : trees.get(revision ?? "") ?? "");
      }] }]).exec;
    const input = { predecessor, currentTarget, currentLineage: memberLineage, exec,
      observeTarget: async () => { if (!repaired) throw refusal; return currentTarget; } };
    await expect(confirmDeliveryMemberIncrementalApplicability(input)).rejects.toBe(refusal);
    repaired = true;
    await expect(confirmDeliveryMemberIncrementalApplicability(input)).resolves.toBe("applicable");
  });

  it("withholds private correction coverage when the Candidate owner or exact base changes", async () => {
    const predecessor = { ...completeLocalResult(), originalOutcome: "findings" as const };
    const currentTarget = target(objectId("b"));
    const readResponsePerformance = vi.fn(async () => null);
    const exec = vi.fn(async () => { throw new Error("mismatched authority must stop before Git"); });
    const candidate = {
      attestation: { candidateId: lineage.candidateId, workUnit: "example" },
      transitions: [],
    } as unknown as CandidateManagedRecordV1;
    const common = {
      predecessor, currentTarget, candidate, cwd: "/fixture", baseRef: "main", exec,
      observeTarget: async () => currentTarget, readResponsePerformance,
    };
    await expect(confirmPrivateCandidateCorrectionBasis({
      ...common,
      currentLineage: { kind: "candidate", candidateId: digest("different") },
    })).resolves.toBe("unavailable");
    await expect(confirmPrivateCandidateCorrectionBasis({
      ...common,
      currentLineage: lineage,
      currentTarget: { ...currentTarget, diffBaseSha: objectId("9") },
    })).resolves.toBe("unavailable");
    expect(readResponsePerformance).not.toHaveBeenCalled();
    expect(exec).not.toHaveBeenCalled();
  });

  it.each([
    "fresh-subagent", "fresh-subagent/claude-opus-5-5", "Fresh_Subagent:Claude/Opus",
  ])("carries exact Candidate coverage by review source with evaluator %s", async (evaluatorIdentity) => {
    const predecessor = { ...completeLocalResult(), sourceIdentity: evaluatorIdentity };
    const selectedTarget = { ...target(objectId("b")), diffBaseSha: objectId("2") };
    const currentTarget = { ...target(objectId("c")), diffBaseSha: objectId("3") };
    const exec = carriedProofExec();
    const selector = {
      schemaVersion: 1 as const,
      repositoryId: currentTarget.repositoryId,
      repository: "local/repo-1",
      pullRequest: 42,
      lane: "standard" as const,
      sourceId: "delegated-agent",
      priorAttemptId: predecessor.producerId,
      priorHead: predecessor.target.headSha,
      currentHead: selectedTarget.headSha,
      priorBase: predecessor.target.diffBaseSha,
      currentBase: selectedTarget.diffBaseSha,
    };
    const selected = await projectGitReviewContributionApplicability({
      selector, exec,
      observeEndpoints: async () => ({ head: selectedTarget.headSha, base: selectedTarget.diffBaseSha }),
    });
    expect(selected.state).toBe("decision-required");
    if (selected.state !== "decision-required") return;
    const candidate = (choice: "covered" | "review-required") => ({
      attestation: { candidateId: lineage.candidateId, workUnit: "example" },
      transitions: [{
        transitionKind: "review-applicability-selection",
        schemaVersion: 1,
        semanticsVersion: "candidate-attestation/v1",
        candidateId: lineage.candidateId,
        selector,
        projectionDigest: selected.projectionDigest,
        residualDigest: selected.residualDigest,
        selectedBy: "andrew",
        selectedAt: "2026-09-25T12:00:00.000Z",
        choice,
      }],
    }) as CandidateManagedRecordV1;
    const common = {
      predecessor, currentTarget, currentLineage: lineage,
      repository: "local/repo-1", pullRequest: 42,
      exec, observeTarget: async () => currentTarget,
    };
    await expect(confirmNonDeliveryIncrementalApplicability({
      ...common, candidate: candidate("covered"),
    })).resolves.toBe("applicable");
    await expect(confirmNonDeliveryIncrementalApplicability({
      ...common, candidate: candidate("review-required"),
    })).resolves.toBe("review-required");
    await expect(confirmNonDeliveryIncrementalApplicability({
      ...common,
      candidate: candidate("covered"),
      observeTarget: async () => ({ ...currentTarget, targetId: digest("moved") }),
    })).resolves.toBe("unavailable");
    await expect(confirmNonDeliveryIncrementalApplicability({
      ...common, candidate: candidate("covered"), exec: carriedProofExec(false),
    })).resolves.toBe("unavailable");
    await expect(confirmNonDeliveryIncrementalApplicability({
      ...common, repository: "Local/Repo-1", candidate: candidate("covered"),
    })).resolves.toBe("applicable");
  });

  it.each([
    "fresh-subagent/claude-opus-5-5", "Fresh_Subagent:Claude/Opus",
  ])("proves mixed-case noncandidate contribution with evaluator %s", async (evaluatorIdentity) => {
    const earlierLineage = {
      kind: "head-bound" as const,
      vehicleKind: "errand" as const,
      vehicleIdentity: "repair-review-state",
      headSha: objectId("a"),
    };
    const { targetId: _priorId, ...priorInput } = target(objectId("a"));
    const { targetId: _currentId, ...currentInput } = target(objectId("b"));
    void _priorId;
    void _currentId;
    const predecessor = {
      ...completeLocalResult(earlierLineage),
      sourceIdentity: evaluatorIdentity,
      target: createReviewTarget({
        ...priorInput,
        diffBaseSha: objectId("1"), diffBaseTree: objectId("4"),
        headSha: objectId("a"), headTree: objectId("5"),
      }),
    };
    const currentTarget = createReviewTarget({
      ...currentInput,
      diffBaseSha: objectId("2"), diffBaseTree: objectId("6"),
      headSha: objectId("b"), headTree: objectId("7"),
    });
    await expect(confirmNonDeliveryIncrementalApplicability({
      predecessor,
      currentTarget,
      currentLineage: { ...earlierLineage, headSha: objectId("b") },
      repository: "Local/Repo-1",
      pullRequest: 42,
      candidate: null,
      exec: carriedProofExec(false),
      observeTarget: async () => currentTarget,
    })).resolves.toBe("review-required");
  });

  it("does not equate same Errand lineage with changed-base contribution proof", async () => {
    const earlierLineage = {
      kind: "head-bound" as const,
      vehicleKind: "errand" as const,
      vehicleIdentity: "repair-review-state",
      headSha: objectId("a"),
    };
    const predecessor = completeLocalResult(earlierLineage);
    const currentTarget = { ...target(objectId("c")), diffBaseSha: objectId("b") };
    const exec = vi.fn(async (args: string[]) => {
      throw makeGitProcessError({ command: "git", args, exitCode: 128, stderr: "contribution proof unavailable" });
    });
    await expect(confirmNonDeliveryIncrementalApplicability({
      predecessor,
      currentTarget,
      currentLineage: { ...earlierLineage, headSha: currentTarget.headSha },
      repository: "local/repo-1",
      pullRequest: 42,
      candidate: null,
      exec,
      observeTarget: async () => currentTarget,
    })).resolves.toBe("unavailable");
    expect(exec).toHaveBeenCalledWith(
      ["rev-parse", "--verify", `${predecessor.target.diffBaseSha}^{commit}`],
      { objectAccess: "local-only" },
    );
  });

  it("routes a noncandidate D4 divergence to a typed review requirement", async () => {
    const earlierLineage = {
      kind: "head-bound" as const,
      vehicleKind: "errand" as const,
      vehicleIdentity: "repair-review-state",
      headSha: objectId("a"),
    };
    const { targetId: _priorId, ...priorInput } = target(objectId("a"));
    const { targetId: _currentId, ...currentInput } = target(objectId("b"));
    void _priorId;
    void _currentId;
    const predecessor = {
      ...completeLocalResult(earlierLineage),
      target: createReviewTarget({
        ...priorInput,
        diffBaseSha: objectId("1"), diffBaseTree: objectId("4"),
        headSha: objectId("a"), headTree: objectId("5"),
      }),
    };
    const currentTarget = createReviewTarget({
      ...currentInput,
      diffBaseSha: objectId("2"), diffBaseTree: objectId("6"),
      headSha: objectId("b"), headTree: objectId("7"),
    });
    await expect(confirmNonDeliveryIncrementalApplicability({
      predecessor,
      currentTarget,
      currentLineage: { ...earlierLineage, headSha: objectId("b") },
      repository: "local/repo-1",
      pullRequest: 42,
      candidate: null,
      exec: carriedProofExec(false),
      observeTarget: async () => currentTarget,
    })).resolves.toBe("review-required");
  });

  it("withholds the Errand response bridge when the live target or produced head differs", async () => {
    const errandLineage = {
      kind: "head-bound" as const,
      vehicleKind: "errand" as const,
      vehicleIdentity: "claim-old",
      headSha: objectId("a"),
    };
    const predecessor = {
      ...fixedLocalResult(errandLineage),
      originalOutcome: "findings" as const,
      vehicle: { kind: "errand" as const, identity: "repair-review-state", claimId: "claim-old" },
      request: { carrier: {
        kind: "local-change-set", adapterId: "delegated-agent",
        changeRequestId: null, errandClaimId: "claim-old",
      } } as Extract<ReviewResult, { kind: "attested-local" }>["request"],
    };
    const { targetId: _targetId, ...currentInput } = predecessor.target;
    void _targetId;
    const currentTarget = createReviewTarget({
      ...currentInput, headSha: objectId("b"), headTree: objectId("c"),
    });
    const readResponsePerformance = vi.fn(async () => ({
      schemaVersion: 1 as const,
      producerId: predecessor.producerId,
      dispositionSetId: digest("approved"),
      originatingHeadSha: predecessor.target.headSha,
      producedHeadSha: objectId("c"),
      performedAt: "2026-09-25T12:00:00.000Z",
    }));
    const common = {
      predecessor,
      currentTarget,
      currentLineage: { ...errandLineage, headSha: currentTarget.headSha },
      currentClaimId: "claim-old",
      dispositionStore: dependencies(predecessor).dispositionStore,
      readResponsePerformance,
    };
    await expect(confirmErrandFixResponseApplicability({
      ...common,
      observeTarget: async () => ({ ...currentTarget, targetId: digest("moved") }),
    })).resolves.toBe("unavailable");
    expect(readResponsePerformance).not.toHaveBeenCalled();
    await expect(confirmErrandFixResponseApplicability({
      ...common,
      observeTarget: async () => currentTarget,
    })).resolves.toBe("unavailable");
    expect(readResponsePerformance).toHaveBeenCalledOnce();
  });

  it("raises a native refusal from the Errand performance read whole, and carries the fix once readable", async () => {
    const errandLineage = {
      kind: "head-bound" as const, vehicleKind: "errand" as const, vehicleIdentity: "claim-old", headSha: objectId("a"),
    };
    const predecessor = {
      ...fixedLocalResult(errandLineage),
      originalOutcome: "findings" as const,
      vehicle: { kind: "errand" as const, identity: "repair-review-state", claimId: "claim-old" },
      request: { carrier: {
        kind: "local-change-set", adapterId: "delegated-agent", changeRequestId: null, errandClaimId: "claim-old",
      } } as Extract<ReviewResult, { kind: "attested-local" }>["request"],
    };
    const { targetId: _targetId, ...currentInput } = predecessor.target;
    void _targetId;
    const currentTarget = createReviewTarget({ ...currentInput, headSha: objectId("b"), headTree: objectId("c") });
    const record = approvedRecord(predecessor, [{ sourceVerification: "verified", verifiedSeverity: "major", disposition: "fix" }]);
    const performance = { ...performedFix(predecessor, record), producedHeadSha: currentTarget.headSha };
    const refusal = nativeListingRefusal();
    let readable = false;
    const input = { predecessor, currentTarget, currentLineage: { ...errandLineage, headSha: currentTarget.headSha },
      currentClaimId: "claim-old", observeTarget: async () => currentTarget,
      dispositionStore: { readDispositionRecord: async () => record },
      readResponsePerformance: async () => { if (!readable) throw refusal; return performance; } };
    await expect(confirmErrandFixResponseApplicability(input)).rejects.toBe(refusal);
    readable = true;
    await expect(confirmErrandFixResponseApplicability(input)).resolves.toBe("applicable");
  });

  it("does not carry an old Errand response into a new claim using the same slug", async () => {
    const errandLineage = {
      kind: "head-bound" as const,
      vehicleKind: "errand" as const,
      vehicleIdentity: "claim-old",
      headSha: objectId("a"),
    };
    const predecessor = {
      ...fixedLocalResult(errandLineage),
      originalOutcome: "findings" as const,
      vehicle: { kind: "errand" as const, identity: "repair-review-state", claimId: "claim-old" },
      request: { carrier: {
        kind: "local-change-set", adapterId: "delegated-agent",
        changeRequestId: null, errandClaimId: "claim-old",
      } } as Extract<ReviewResult, { kind: "attested-local" }>["request"],
    };
    const { targetId: _targetId, ...currentInput } = predecessor.target;
    void _targetId;
    const currentTarget = createReviewTarget({
      ...currentInput, headSha: objectId("b"), headTree: objectId("c"),
    });
    const readResponsePerformance = vi.fn(async () => null);
    await expect(confirmErrandFixResponseApplicability({
      predecessor,
      currentTarget,
      currentLineage: { ...errandLineage, headSha: currentTarget.headSha },
      currentClaimId: "claim-new",
      observeTarget: async () => currentTarget,
      dispositionStore: dependencies(predecessor).dispositionStore,
      readResponsePerformance,
    })).resolves.toBe("unavailable");
    await expect(confirmErrandFixResponseApplicability({
      predecessor,
      currentTarget,
      currentLineage: { ...errandLineage, headSha: currentTarget.headSha },
      currentClaimId: "claim-old",
      currentResult: {
        ...predecessor,
        target: currentTarget,
        vehicle: { kind: "errand", identity: "repair-review-state", claimId: "claim-new" },
      },
      observeTarget: async () => currentTarget,
      dispositionStore: dependencies(predecessor).dispositionStore,
      readResponsePerformance,
    })).resolves.toBe("unavailable");
    expect(readResponsePerformance).not.toHaveBeenCalled();
  });

  it("requires a real pull request coordinate before applying contribution authority", async () => {
    const earlierLineage = {
      kind: "head-bound" as const,
      vehicleKind: "errand" as const,
      vehicleIdentity: "repair-review-state",
      headSha: objectId("a"),
    };
    const predecessor = completeLocalResult(earlierLineage);
    const exec = vi.fn(async () => { throw new Error("unchanged head needs no Git query"); });
    const common = {
      predecessor,
      currentTarget: predecessor.target,
      currentLineage: earlierLineage,
      repository: "arc-framework/example",
      candidate: null,
      exec,
      observeTarget: async () => predecessor.target,
    };
    await expect(confirmNonDeliveryIncrementalApplicability({
      ...common, pullRequest: null,
    })).resolves.toBe("unavailable");
    expect(exec).not.toHaveBeenCalled();
    await expect(confirmNonDeliveryIncrementalApplicability({
      ...common, pullRequest: 42,
    })).resolves.toBe("applicable");
  });
  it("withholds incremental coverage when current contribution proof requires review", async () => {
    const predecessor = completeLocalResult();
    const currentTarget = target(objectId("c"));
    const common = {
      policy: readyPolicy(currentTarget.headSha),
      target: currentTarget,
      sourceId: "delegated-agent",
      lineage,
      standardReview,
      predecessorOperationId: predecessor.producerId,
    };
    for (const decision of ["review-required", "unavailable"] as const) {
      const proof = { ...dependencies(predecessor), confirmCurrentApplicability: async () => decision };
      await expect(resolveWithEvidence(common, proof)).resolves.toMatchObject({
        state: "coverage-required",
        action: { choices: [{ requestedCoverage: "complete" }] },
      });
    }
    await expect(resolveWithEvidence(common, {
      resultReader: dependencies(predecessor).resultReader,
      dispositionStore: dependencies(predecessor).dispositionStore,
    })).resolves.toMatchObject({
      state: "coverage-required",
      action: { choices: [{ requestedCoverage: "complete" }] },
    });
  });
  it("offers an exact predecessor-backed incremental choice after the target head changes", async () => {
    const predecessor = fixedLocalResult();
    const currentTarget = target(objectId("c"));

    await expect(resolveWithEvidence({
      policy: readyPolicy(currentTarget.headSha),
      target: currentTarget,
      sourceId: "delegated-agent",
      lineage,
      standardReview,
      predecessorOperationId: predecessor.producerId,
    }, dependencies(predecessor))).resolves.toMatchObject({
      state: "coverage-required",
      action: {
        target: currentTarget,
        choices: [{
          requestedCoverage: "incremental",
          correctionScope: {
            predecessorProducerId: predecessor.producerId,
            predecessorHeadSha: predecessor.target.headSha,
            basisHeadSha: predecessor.target.headSha,
            headSha: currentTarget.headSha,
          },
        }, { requestedCoverage: "complete" }],
      },
    });
  });

  it("keeps the completed count on a coverage choice for a sparse logical pass", async () => {
    const predecessor = fixedLocalResult();
    const currentTarget = target(objectId("c"));
    const policy = readyPolicy(currentTarget.headSha);
    if (policy.state !== "ready") throw new Error("expected ready policy");
    await expect(resolveWithEvidence({
      policy: { ...policy, payload: { ...policy.payload, pass: 7 } },
      target: currentTarget, sourceId: "delegated-agent", lineage, standardReview,
      predecessorOperationId: predecessor.producerId, completedPasses: 1,
    }, dependencies(predecessor))).resolves.toMatchObject({
      state: "coverage-required", action: { pass: 7, completedPasses: 1 },
    });
  });

  it("accepts only the exact offered correction admission", async () => {
    const predecessor = fixedLocalResult();
    const currentTarget = target(objectId("c"));
    const common = {
      policy: readyPolicy(currentTarget.headSha),
      target: currentTarget,
      sourceId: "delegated-agent",
      lineage,
      standardReview,
      predecessorOperationId: predecessor.producerId,
    };
    const offered = await resolveWithEvidence(common, dependencies(predecessor));
    if (offered.state !== "coverage-required") throw new Error("expected coverage choice");
    const incremental = offered.action.choices[0];
    if (incremental?.requestedCoverage !== "incremental") {
      throw new Error("expected incremental choice first");
    }
    const exactScope = incremental.correctionScope;
    if (exactScope === undefined) throw new Error("expected exact correction scope");

    await expect(resolveWithEvidence({
      ...common,
      coverageAdmission: incremental,
    }, dependencies(predecessor))).resolves.toEqual({ state: "ready", coverageSelected: false, coverageAdmission: incremental });
    await expect(resolveWithEvidence({
      ...common,
      coverageAdmission: {
        ...incremental,
        correctionScope: { ...exactScope, basisHeadSha: objectId("9") },
      },
    }, dependencies(predecessor))).rejects.toThrow(/current offered choice/u);
  });

  it("offers an Errand predecessor after its correction changes the head", async () => {
    const predecessorLineage = {
      kind: "head-bound" as const,
      vehicleKind: "errand" as const,
      vehicleIdentity: "repair-review-state",
      headSha: objectId("a"),
    };
    const predecessor = fixedLocalResult(predecessorLineage);
    const currentTarget = target(objectId("c"));

    await expect(resolveWithEvidence({
      policy: readyPolicy(currentTarget.headSha),
      target: currentTarget,
      sourceId: "delegated-agent",
      lineage: { ...predecessorLineage, headSha: currentTarget.headSha },
      standardReview,
      predecessorOperationId: predecessor.producerId,
    }, dependencies(predecessor))).resolves.toMatchObject({
      state: "coverage-required",
      action: {
        choices: [
          { requestedCoverage: "incremental" },
          { requestedCoverage: "complete" },
        ],
      },
    });

    await expect(resolveWithEvidence({
      policy: readyPolicy(currentTarget.headSha),
      target: currentTarget,
      sourceId: "delegated-agent",
      lineage: {
        ...predecessorLineage,
        vehicleIdentity: "other-errand",
        headSha: currentTarget.headSha,
      },
      standardReview,
      predecessorOperationId: predecessor.producerId,
    }, dependencies(predecessor))).resolves.toMatchObject({
      state: "coverage-required",
      action: { choices: [{ requestedCoverage: "complete" }] },
    });
  });

  it("offers, admits, and reduces changed-head Errand incremental coverage", async () => {
    const predecessorLineage = {
      kind: "head-bound" as const,
      vehicleKind: "errand" as const,
      vehicleIdentity: "repair-review-state",
      headSha: objectId("a"),
    };
    const currentLineage = { ...predecessorLineage, headSha: objectId("c") };
    const predecessor = fixedLocalResult(predecessorLineage);
    if (predecessor.kind !== "attested-local") throw new Error("expected local predecessor");
    const currentTarget = target(currentLineage.headSha);
    const offered = await resolveWithEvidence({
      policy: readyPolicy(currentTarget.headSha),
      target: currentTarget,
      sourceId: "delegated-agent",
      lineage: currentLineage,
      standardReview,
      predecessorOperationId: predecessor.producerId,
    }, dependencies(predecessor));
    if (offered.state !== "coverage-required") throw new Error("expected coverage selection");
    const coverage = offered.action.choices[0];
    if (coverage?.requestedCoverage !== "incremental") throw new Error("expected incremental choice");
    const requirement = createReviewRequirement({
      target: currentTarget,
      projection: standardReview,
      acceptableSources: [{ sourceKind: "agent", qualifier: "standard-review/v1" }],
      initialAdmission: "checkpoint",
    });
    if (requirement === null) throw new Error("expected current requirement");
    const current: ReviewResult = {
      ...predecessor,
      producerId: "local-incremental",
      originalOutcome: "clean", findings: [],
      target: currentTarget,
      resultDigest: digest("incremental-result"),
      admission: {
        ...predecessor.admission,
        lineage: currentLineage,
        logicalPass: 2,
        requestedCoverage: "incremental",
        effectiveCoverage: "incremental",
        correctionScope: coverage.correctionScope,
        policyVersion: requirement.policyVersion,
      },
      requirement,
    };

    await expect(resolveEvidenceBoundReviewPolicy({
      schemaVersion: 1,
      target: { repository: "local/repo-1", pullRequest: null, headSha: currentTarget.headSha },
      lane: "standard",
      frontlineActive: false,
      standardReview,
      completedPasses: 2,
      attempts: [{
        sourceId: "delegated-agent",
        outcome: "clean",
        reviewOperationId: current.producerId,
      }],
    }, {
      sources: ["delegated-agent"],
      maxPasses: 3,
      nextPassContext: firstReviewNextPassContext,
      resultReader: {
        readResult: async (producerId) => producerId === predecessor.producerId
          ? predecessor
          : current,
      },
      dispositionStore: dependencies(predecessor).dispositionStore,
      readResponsePerformance: dependencies(predecessor).readResponsePerformance,
      confirmTarget: async () => currentTarget,
      confirmIncrementalApplicability: async (earlier, later) => (
        earlier.admission.lineage.kind === "head-bound"
          && later.admission.lineage.kind === "head-bound"
          && earlier.admission.lineage.vehicleKind === later.admission.lineage.vehicleKind
          && earlier.admission.lineage.vehicleIdentity === later.admission.lineage.vehicleIdentity
          ? "applicable"
          : "unavailable"
      ),
    })).resolves.toMatchObject({
      state: "pass-complete",
      payload: { verifiedTerminalSignal: { coverageAdequate: true } },
    });
  });

  it("offers and completes a third Errand pass over two exact correction legs", async () => {
    const owner = { kind: "head-bound" as const, vehicleKind: "errand" as const,
      vehicleIdentity: "claim-1" };
    const first = fixedLocalResult({ ...owner, headSha: objectId("a") });
    const middleTarget = target(objectId("b"));
    const currentTarget = target(objectId("c"));
    const requirementFor = (reviewTarget: typeof middleTarget) => {
      const requirement = createReviewRequirement({
        target: reviewTarget,
        projection: standardReview,
        acceptableSources: [{ sourceKind: "agent", qualifier: "standard-review/v1" }],
        initialAdmission: "checkpoint",
      });
      if (requirement === null) throw new Error("expected local requirement");
      return requirement;
    };
    const middleRequirement = requirementFor(middleTarget);
    const middle: ReviewResult = {
      ...first,
      producerId: "errand-middle",
      target: middleTarget,
      resultDigest: digest("errand-middle"),
      admission: {
        ...first.admission,
        lineage: { ...owner, headSha: middleTarget.headSha },
        logicalPass: 2,
        requestedCoverage: "incremental",
        effectiveCoverage: "incremental",
        correctionScope: {
          schemaVersion: 1,
          predecessorProducerId: first.producerId,
          predecessorHeadSha: first.target.headSha,
          basisHeadSha: first.target.headSha,
          headSha: middleTarget.headSha,
          requiredFindings: [],
        },
        policyVersion: middleRequirement.policyVersion,
      },
      requirement: middleRequirement,
    };
    const reader: ReviewResultReader = { readResult: async (producerId) => {
      if (producerId === first.producerId) return first;
      if (producerId === middle.producerId) return middle;
      throw new Error("missing result");
    } };
    const firstProof = dependencies(first, middleTarget.headSha);
    const middleProof = dependencies(middle, currentTarget.headSha);
    const dispositionStore = { ...firstProof.dispositionStore,
      readDispositionRecord: async (producerId: string) => producerId === first.producerId
        ? firstProof.dispositionStore.readDispositionRecord() : middleProof.dispositionStore.readDispositionRecord() };
    const readResponsePerformance = async (producer: ReviewResult) => producer.producerId === first.producerId
      ? firstProof.readResponsePerformance() : middleProof.readResponsePerformance();
    const applicable = async (earlier: ReviewResult, later: ReviewResult) => (
      (earlier.producerId === first.producerId && later.producerId === middle.producerId)
      || (earlier.producerId === middle.producerId && later.producerId === "errand-current")
        ? "applicable" as const : "unavailable" as const
    );
    const policy = resolveReviewPolicy(withReviewNextPassContext({
      schemaVersion: 1,
      target: { repository: "local/repo-1", pullRequest: null, headSha: currentTarget.headSha },
      lane: "standard",
      frontlineActive: false,
      standardReview,
      completedPasses: 2,
      attempts: [],
      sources: ["delegated-agent"],
      maxPasses: 3,
      invocation: { mode: "force", sourceId: "delegated-agent" },
    }));
    const offered = await resolveWithEvidence({
      policy, target: currentTarget, sourceId: "delegated-agent",
      lineage: { ...owner, headSha: currentTarget.headSha }, standardReview,
      predecessorOperationId: middle.producerId,
    }, {
      resultReader: reader,
      dispositionStore, readResponsePerformance,
      confirmIncrementalApplicability: applicable,
      confirmCurrentApplicability: async () => "applicable",
    });
    if (offered.state !== "coverage-required") throw new Error("expected coverage selection");
    const coverage = offered.action.choices[0];
    if (coverage?.requestedCoverage !== "incremental") throw new Error("expected incremental choice");
    const currentRequirement = requirementFor(currentTarget);
    const current: ReviewResult = {
      ...first,
      producerId: "errand-current",
      originalOutcome: "clean", findings: [],
      target: currentTarget,
      resultDigest: digest("errand-current"),
      admission: {
        ...first.admission,
        lineage: { ...owner, headSha: currentTarget.headSha },
        logicalPass: 3,
        requestedCoverage: "incremental",
        effectiveCoverage: "incremental",
        correctionScope: coverage.correctionScope,
        policyVersion: currentRequirement.policyVersion,
      },
      requirement: currentRequirement,
    };
    await expect(resolveEvidenceBoundReviewPolicy({
      schemaVersion: 1,
      target: { repository: "local/repo-1", pullRequest: null, headSha: currentTarget.headSha },
      lane: "standard", frontlineActive: false, standardReview, completedPasses: 3,
      attempts: [{ sourceId: "delegated-agent", outcome: "clean", reviewOperationId: current.producerId }],
    }, {
      sources: ["delegated-agent"], maxPasses: 3,
      nextPassContext: firstReviewNextPassContext,
      resultReader: { readResult: async (producerId) => producerId === current.producerId
        ? current : reader.readResult(producerId) },
      dispositionStore, readResponsePerformance,
      confirmTarget: async () => currentTarget,
      confirmIncrementalApplicability: applicable,
    })).resolves.toMatchObject({
      state: "pass-complete",
      payload: { verifiedTerminalSignal: { coverageAdequate: true } },
    });
  });

  it("does not offer correction coverage over an unreadable predecessor chain", async () => {
    const predecessor = incrementalLocalResult();
    const currentTarget = target(objectId("c"));

    await expect(resolveWithEvidence({
      policy: readyPolicy(currentTarget.headSha),
      target: currentTarget,
      sourceId: "delegated-agent",
      lineage,
      standardReview,
      predecessorOperationId: predecessor.producerId,
    }, dependencies(predecessor))).resolves.toMatchObject({
      state: "coverage-required",
      action: { choices: [{ requestedCoverage: "complete" }] },
    });
  });
});


describe("full-final local correction coverage", () => {
  const fullFinal: StandardReviewObligationProjection = {
    ...standardReview, reasons: ["sensitive-change-set"], retrigger: "full-final",
  };
  const owner = { kind: "head-bound" as const, vehicleKind: "errand" as const,
    vehicleIdentity: "claim-1", headSha: objectId("a") };
  const currentTarget = target(objectId("c"));
  const input = (projection: StandardReviewObligationProjection) => ({
    policy: readyPolicy(currentTarget.headSha, projection), target: currentTarget,
    sourceId: "delegated-agent", lineage: { ...owner, headSha: currentTarget.headSha },
    standardReview: projection, predecessorOperationId: "local-predecessor",
  });

  it("admits complete coverage after a converged Errand look without a choice", async () => {
    const predecessor = completeLocalResult(owner, fullFinal);
    const offered = await resolveWithEvidence(input(fullFinal), dependencies(predecessor));
    expect(offered).toEqual({ state: "ready", coverageSelected: false, coverageAdmission: { requestedCoverage: "complete" } });
    await expect(resolveWithEvidence({ ...input(fullFinal), coverageAdmission: { requestedCoverage: "complete" } },
      dependencies(predecessor))).resolves.toEqual({ state: "ready", coverageSelected: false, coverageAdmission: { requestedCoverage: "complete" } });
  });

  it("rejects an incremental choice that no longer matches full-final routing", async () => {
    const prior = await resolveWithEvidence(input(standardReview), dependencies(fixedLocalResult(owner)));
    if (prior.state !== "coverage-required") throw new Error("Expected a prior coverage offer");
    const incremental = prior.action.choices.find(choice => choice.requestedCoverage === "incremental");
    if (incremental === undefined) throw new Error("Expected the incremental route's choice");
    await expect(resolveWithEvidence({ ...input(fullFinal), coverageAdmission: incremental },
      dependencies(fixedLocalResult(owner, fullFinal)))).rejects.toThrow("current offered choice");
  });

  it("offers the fix check beside the complete pass when the minor fixes were approved for full verification", async () => {
    const offered = await resolveWithEvidence(input(fullFinal), { ...dependencies(fixedLocalResult(owner, fullFinal),
      objectId("c"), "full"), deltaAdmission: { sources: ["delegated-agent"], surface: "open-pr-errand" } });
    if (offered.state !== "coverage-required") throw new Error("Expected a coverage offer");
    expect(offered.action.choices.map(choice => choice.requestedCoverage)).toEqual(["incremental", "complete"]);
  });
});

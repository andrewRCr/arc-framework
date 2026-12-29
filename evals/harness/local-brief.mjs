const [root, base, head] = process.argv.slice(2);
const src = "/run/review-build/packages/arc-framework/src";
const gate = src + "/scripts/review-gate";
const { canonicalDigest } = await import(src + "/lib/kernel/index.ts");
const { createReviewTarget, createReviewRequirement } = await import(gate + "/core/gate-contract-v2.ts");
const { createLocalReviewAdmission } = await import(gate + "/core/local-operation.ts");
const { createLocalReviewSource } = await import(gate + "/core/local-review-source.ts");
const { publishLocalReviewPreparation } = await import(gate + "/core/local-prepare.ts");
const { projectLocalReviewGuidance } = await import(gate + "/policy/local-review-guidance.ts");

const guidance = projectLocalReviewGuidance();
const target = createReviewTarget({
  schemaVersion: 2, semanticsVersion: "review-gate/v2", kind: "change-set", repositoryId: "project",
  baseRef: "main", diffBaseSha: base, headSha: head, diffBaseTree: base, headTree: head,
});
const requirement = createReviewRequirement({
  target, initialAdmission: "checkpoint", acceptableSources: [{ sourceKind: "agent", qualifier: "standard-review/v1" }],
  projection: { obligation: "recommended", reasons: ["routine-code"], rubricVersion: "standard-review/v1",
    rubricDigest: guidance.guidanceDigest, retrigger: "full-final", count: 1 },
});
const admission = createLocalReviewAdmission({
  target, requirement, coverageAdmission: { requestedCoverage: "complete" }, logicalPass: 1, retryGeneration: 0,
  authority: { vehicle: { kind: "work-unit", identity: "review" }, authorIdentity: "author",
    evaluatorIdentity: "reviewer", attestationRuntimeKind: "arc-cli", runtimeIdentity: "arc-cli/0.1.0",
    attestationMechanism: "local-attestation" },
  laneSourceId: "delegated-agent", scopeMode: "whole-target",
  lineage: { kind: "candidate", candidateId: canonicalDigest("candidate") },
  policyBindingDigest: canonicalDigest("policy"), requestMechanism: "local-attestation",
});
const source = createLocalReviewSource({
  schemaVersion: 1, semanticsVersion: "git-object-range/v1", objectFormat: base.length === 40 ? "sha1" : "sha256",
  ...Object.fromEntries(["repositoryId", "targetId", "diffBaseSha", "diffBaseTree", "headSha", "headTree"]
    .map(key => [key, target[key]])),
  reachabilityRef: "refs/arc/review/local/pin", materializationRef: root,
});
const { state } = await publishLocalReviewPreparation(admission, source, {
  sourceStore: { appendSource: async () => ({ sourceRef: "sources/source.json" }) },
  operationStore: { publishOperation: async () => ({ version: 1 }) },
  materialize: async () => ({ reviewRoot: root }), now: () => new Date(0).toISOString(), cleanupTtlMs: 60000, guidance,
});
process.stdout.write(state.reviewerInstructions);

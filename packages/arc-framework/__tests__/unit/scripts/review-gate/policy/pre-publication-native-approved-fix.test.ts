import { createCandidateReviewResponseEvidence, createCandidateSubjectSnapshot } from "../../../../../src/lib/work-unit/candidate-attestation.js";
import { reviewDecisionKey } from "../../../../../src/lib/store/kinds/review/decision/key.js";
import { publishNativeReviewApproval } from "../../../../../src/scripts/review-gate/runtime/native-review-approval.js";
import { publishNativeConditionalPass } from "../../../../../src/scripts/review-gate/runtime/native-conditional-pass.js";
import { createNativeConditionalPassFixture } from "../../../../fixtures/native-conditional-pass.js";
import { performedEvidenceFixture } from "../../../../fixtures/review-evidence.js";
import { publishNativeReviewPerformance } from "../../../../../src/scripts/review-gate/runtime/native-review-performance.js";
import { scriptGitExec } from "../../../../helpers/git-exec-fake.js";
import { resolveWorkUnitSpecExportPath } from "../../../../../src/lib/layout/index.js";
import { confirmCandidateResponseHeadContinuation } from "../../../../../src/scripts/review-gate/runtime/candidate-response-head-continuation.js";
import { expect, it, onTestFinished } from "vitest";
import { admitConditionalLocal, completeConditionalLocal, createNativeConditionalLocalFixture,
  prepareConditionalLocal } from "../../../../fixtures/native-conditional-local.js";
import { canonicalDigest, SlugSchema } from "../../../../../src/lib/kernel/index.js";
import { readNativeApprovedFixPassJudgment } from "../../../../../src/scripts/review-gate/runtime/native-approved-fix-pass.js";

it.each(["unperformed", "withdrawn", "spent", "head", "lineage", "count"] as const)("does not reconstruct %s conditional authority", async fault => {
  const h = await createNativeConditionalLocalFixture(fault !== "unperformed");
  onTestFinished(h.cleanup);
  if (fault === "withdrawn") await h.f.input.decisions.create({ ...h.decision.value,
    choice: { kind: "withdrawal", decisionKey: h.authorizationId } });
  if (fault === "spent") {
    const prepared = await prepareConditionalLocal(h);
    await admitConditionalLocal(h, prepared);
    await completeConditionalLocal(h, prepared.state, "clean");
  }
  expect(await readNativeApprovedFixPassJudgment(h.operations.nativeFacts!, { lane: "standard", repositoryId: h.target.repositoryId,
    lineage: fault === "lineage" ? { kind: "candidate", candidateId: canonicalDigest({ foreign: true }) } : h.f.outcome.lineage,
    passCount: fault === "count" ? 2 : 1, headSha: fault === "head" ? "9".repeat(40) : h.target.headSha })).toBeUndefined();
});

it.each(["export-only", "source-changing"] as const)("recovers the standard fix grant only at an export successor (%s)", async change => {
  const candidateId = canonicalDigest({ candidate: "conditional-review" });
  const lineage = { kind: "candidate" as const, candidateId };
  const f = await createNativeConditionalPassFixture("local", false, lineage);
  const workUnit = SlugSchema.parse("example");
  const record = { ...f.approvalInput.record, candidate: { workUnit, candidateId } };
  await publishNativeReviewApproval({ ...f.approvalInput, record });
  const grant = await publishNativeConditionalPass(f.input);
  const { capture } = f.input;
  const { performance } = performedEvidenceFixture("candidate", f.outcome).value;
  if (performance === undefined) throw new Error("Expected performed fix evidence");
  const successor = "c".repeat(40);
  const from = performance.producedHeadSha;
  const changedPath = change === "export-only" ? resolveWorkUnitSpecExportPath("example") : "src/changed.ts";
  const { exec } = scriptGitExec([
    { match: ["rev-parse", "HEAD"], responses: [{ stdout: successor }] },
    { match: ["status", "--porcelain=v1", "-z"], responses: [{ stdout: "" }] },
    { match: ["rev-list", "--parents", "-n", "1", successor], responses: [{ stdout: `${successor} ${from}` }] },
    { match: ["diff", "--name-only", "--no-renames", "--ignore-submodules=none", "-z", from, successor], responses: [{ stdout: `${changedPath}\0` }] },
  ]);
  const appliedBy = f.approved.dispositionSet.proposedBy;
  const response = createCandidateReviewResponseEvidence({ candidateId,
    oldTarget: { revision: performance.originatingHeadSha, subject: createCandidateSubjectSnapshot([]) },
    newTarget: { revision: from, subject: createCandidateSubjectSnapshot([{ path: "src/fixed.ts",
      mode: "100644", digest: canonicalDigest({ fixed: true }), treatment: "reviewable" }]) },
    dispositionId: capture.dispositionSetId, approvedBy: capture.authorizedBy, appliedBy,
    applicability: "full", approvedVerification: "full", verificationEvidenceRefs: ["test://verified"], implementationChanged: true });
  await publishNativeReviewPerformance({ ...f.approvalInput, record,
    performance: { ...performance, candidateResponseId: response.responseId } });
  const result = await readNativeApprovedFixPassJudgment(f.input, {
    lane: "standard", repositoryId: capture.repositoryId, lineage: capture.lineage,
    headSha: successor, passCount: capture.exhaustedPassCount,
    confirmResponseHeadContinuation: async proof => {
      expect(proof).toEqual({ repositoryId: capture.repositoryId, lineage: capture.lineage,
        producerId: capture.producerId, dispositionSetId: capture.dispositionSetId,
        originatingHeadSha: performance.originatingHeadSha, fromHeadSha: from, toHeadSha: successor });
      return confirmCandidateResponseHeadContinuation({ ...proof, cwd: "/checkout", exec,
        workUnit, candidateId, expectedResponseId: response.responseId,
        verifiedHeadSha: from, approvedBy: capture.authorizedBy, appliedBy,
        stateOffBranch: true });
    },
  });
  expect(result).toEqual(change === "export-only" ? {
    exhaustedPassCount: capture.exhaustedPassCount, nextPass: capture.nextPass,
    conditionalPassAuthorizationId: reviewDecisionKey(grant.value),
  } : undefined);
});

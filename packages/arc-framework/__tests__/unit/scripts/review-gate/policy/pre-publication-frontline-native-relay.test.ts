import { expect, it, onTestFinished } from "vitest";
import { createNativeConditionalFrontlineFixture, completeNativeConditionalFrontline } from "../../../../fixtures/native-conditional-pass.js";
import { canonicalDigest } from "../../../../../src/lib/kernel/index.js";
import { readNativeApprovedFixPassJudgment } from "../../../../../src/scripts/review-gate/runtime/native-approved-fix-pass.js";
import { recordLaneAttempt } from "../../../../../src/scripts/review-gate/lane-progress.js";

it.each(["unperformed", "withdrawn", "spent", "head", "lineage", "count"] as const)("does not reconstruct %s conditional authority", async fault => {
  const h = await createNativeConditionalFrontlineFixture(fault !== "unperformed", 1);
  onTestFinished(h.cleanup);
  if (fault === "withdrawn") await h.f.input.decisions.create({ ...h.decision.value,
    choice: { kind: "withdrawal", decisionKey: h.authorizationId } });
  if (fault === "spent") {
    await recordLaneAttempt(h.operations, h.pendingInput);
    await completeNativeConditionalFrontline(h, "clean");
  }
  expect(await readNativeApprovedFixPassJudgment(h.operations.nativeFacts!, { lane: "frontline", repositoryId: h.target.repositoryId,
    lineage: fault === "lineage" ? { kind: "candidate", candidateId: canonicalDigest({ foreign: true }) } : h.f.outcome.lineage,
    passCount: fault === "count" ? 2 : 1, headSha: fault === "head" ? "9".repeat(40) : h.target.headSha })).toBeUndefined();
});

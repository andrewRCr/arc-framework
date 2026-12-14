import { expect, it, onTestFinished } from "vitest";
import { admitConditionalLocal, completeConditionalLocal, createNativeConditionalLocalFixture,
  prepareConditionalLocal } from "../../../../fixtures/native-conditional-local.js";
import { canonicalDigest } from "../../../../../src/lib/kernel/index.js";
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

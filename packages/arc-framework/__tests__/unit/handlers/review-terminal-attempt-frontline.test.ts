import { expect, it } from "vitest";

import { handleReviewResolve } from "../../../src/handlers/review.js";
import { FrontlineRunStateSchema } from "../../../src/scripts/review-gate/core/operation-state-schema.js";
import { LocalReviewResultReader } from "../../../src/scripts/review-gate/hosts/local/review-result-reader.js";
import { resolveEvidenceBoundReviewPolicy } from "../../../src/scripts/review-gate/policy/review-policy-evidence.js";
import { responsePolicyRequestFixture } from "../../fixtures/review-response-policy.js";
import { pendingFrontlineRun } from "../../fixtures/stored-frontline/operations.js";
import { frontlineCleanOutcome } from "../../fixtures/stored-frontline/outcomes-and-decisions.js";
import { ReviewTargetSchema } from "../../../src/scripts/review-gate/core/gate-contract-v2-schema.js";

it("refuses a stored frontline producer without a replay payload or authority", async () => {
  const target = ReviewTargetSchema.parse(frontlineCleanOutcome.expected.target);
  const state = FrontlineRunStateSchema.parse(pendingFrontlineRun.expected.state);
  const reader = new LocalReviewResultReader({
    operationIndex: { readOperationSnapshot: async () => ({ status: "complete", records: [{ version: 1, state }] }) },
    receiptIndex: { readReceiptEntries: async () => [], readReceiptReference: async () => null },
    sourceStore: { readSource: async () => null, appendSource: async () => { throw new Error("Unexpected write"); } },
  });
  const request = responsePolicyRequestFixture({ headSha: target.headSha,
    sourceId: "codex-pr", reviewOperationId: state.operationId });
  const submitted = { ...request, attempts: request.attempts.map(attempt => ({ ...attempt, outcome: "clean" })),
    ceilingOverride: { target: request.target, lane: "standard", exhaustedPassCount: 0, nextPass: 1 } };
  let output = "";
  const exitCodes: number[] = [];
  await handleReviewResolve("-", {
    resolveRoot: () => "/trusted-repository", readText: async () => JSON.stringify(submitted),
    resolve: parsed => resolveEvidenceBoundReviewPolicy(parsed, {
      sources: ["codex-pr"], maxPasses: 3, resultReader: reader, confirmTarget: async () => target,
      dispositionStore: { readDispositionRecord: async () => null },
    }),
    write: text => { output += text; }, setExitCode: code => exitCodes.push(code),
  });
  const result = JSON.parse(output);
  expect(exitCodes).toEqual([1]);
  expect(result).toMatchObject({ error: { code: "invalid-input", message: "This ARC version has no frontline review lane." },
    remedy: { text: expect.stringContaining("Finish the unit, through its merge") } });
  expect(result).not.toHaveProperty("remedy.stdin");
});

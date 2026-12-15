import { expect, it, onTestFinished } from "vitest";

import { seedNativeFrontlineOutcome } from "../../../../../helpers/store/seed-review-outcome.js";
import { reviewEvidenceFixture } from "../../../../../fixtures/review-evidence.js";
import { composeReviewDispositionRecord } from "../../../../../../src/lib/store/kinds/review/evidence/composed-record.js";
import { StoredReviewResultReader } from "../../../../../../src/scripts/review-gate/hosts/local/stored-result-reader.js";
import { FrontlineReviewWorkError } from "../../../../../../src/lib/store/kinds/review/stored-frontline.js";

it("refuses to produce a live result from a readable historical verdict and approval", async () => {
  const h = await seedNativeFrontlineOutcome();
  onTestFinished(h.cleanup);
  const { outcome, primary: { reference: { owner } }, ports } = h;
  const value = reviewEvidenceFixture(outcome);
  await ports.evidence.create(value);
  const record = composeReviewDispositionRecord(outcome, [value], owner);
  expect(record).toMatchObject({ operationId: outcome.attemptId, source: { kind: "frontline" } });
  expect(await ports.evidence.readDispositionRecord(outcome.attemptId)).toEqual(record);
  const reader = new StoredReviewResultReader({ responses: ports.responses, readProjectId: h.projectId });
  await expect(reader.readResult(outcome.attemptId)).rejects.toBeInstanceOf(FrontlineReviewWorkError);
});

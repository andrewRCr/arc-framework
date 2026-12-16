import { expect, it, onTestFinished, vi } from "vitest";
import { beginReviewRecordCapture } from "../../helpers/review-record-capture.js";

it("skips capture when no output directory is configured", async () => {
  vi.stubEnv("ARC_TEST_REVIEW_CAPTURE_DIR", undefined);
  onTestFinished(() => { vi.unstubAllEnvs(); });
  const capture = await beginReviewRecordCapture("absent-checkout", "disabled", "refs/arc/work/test");
  await capture.markSeeded();
  expect(await capture.finish()).toBeUndefined();
});

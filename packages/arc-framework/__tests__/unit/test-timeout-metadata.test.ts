/** Verify that shared unit setup records the timeout each test actually runs under. */

import { expect, it } from "vitest";

import { TEST_COST_VITEST_TIMEOUT_META } from "../../src/lib/test-cost/metrics.js";
import { UNIT_CASE_TIMEOUT } from "../helpers/project-time-limits.js";
import { unscaledTimeLimit } from "../helpers/time-limit.js";

it("records the project default timeout", ({ task }) => {
  const metadata = task.meta as Readonly<Record<string, unknown>>;
  expect(metadata[TEST_COST_VITEST_TIMEOUT_META]).toBe(UNIT_CASE_TIMEOUT);
});

it(
  "records a positional timeout",
  ({ task }) => {
    const metadata = task.meta as Readonly<Record<string, unknown>>;
    expect(metadata[TEST_COST_VITEST_TIMEOUT_META]).toBe(7_319);
  },
  // eslint-disable-next-line arc/time-limit-class -- the test reads back this exact positional timeout from Vitest metadata
  unscaledTimeLimit(7_319),
);

it("records an options-object timeout", {
  // eslint-disable-next-line arc/time-limit-class -- the test reads back this exact options timeout from Vitest metadata
  timeout: unscaledTimeLimit(8_413),
}, ({ task }) => {
  const metadata = task.meta as Readonly<Record<string, unknown>>;
  expect(metadata[TEST_COST_VITEST_TIMEOUT_META]).toBe(8_413);
});

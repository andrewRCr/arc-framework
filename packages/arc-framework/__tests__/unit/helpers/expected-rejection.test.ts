import { expect, it } from "vitest";

import { expectedRejection, rethrowTestTimeLimit } from "../../helpers/expected-rejection.js";
import { TestTimeLimitError } from "../../helpers/test-time-limit-error.js";

it("returns ordinary rejection reasons unchanged", async () => {
  const error = new Error("refused", { cause: new Error("invalid input") });
  for (const reason of [error, "refused", undefined]) {
    expect(await expectedRejection(Promise.reject(reason))).toBe(reason);
  }
});

it("fails with an assertion when the promise resolves", async () => {
  await expect(expectedRejection(Promise.resolve("success"))).rejects.toHaveProperty("name", "AssertionError");
  await expect(expectedRejection(Promise.resolve(undefined))).rejects.toThrow("Expected the promise to reject, but it resolved");
});

it("rethrows the original time-limit error", async () => {
  const error = new TestTimeLimitError("process timed out");
  await expect(expectedRejection(Promise.reject(error))).rejects.toBe(error);
});

it("preserves the whole cause chain when an inner error has the time-limit name", async () => {
  const limit = { name: "TestTimeLimitError", message: "process timed out" };
  const reason = new Error("fixture failed", { cause: new Error("command failed", { cause: limit }) });
  await expect(expectedRejection(Promise.reject(reason))).rejects.toBe(reason);
});

it("returns normally for an ordinary error with a cyclic cause chain", () => {
  const error = new Error("refused");
  error.cause = error;
  expect(() => rethrowTestTimeLimit(error)).not.toThrow();
});

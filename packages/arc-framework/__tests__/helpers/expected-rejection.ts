import { expect } from "vitest";

/** rethrow the original reason if it or one of its causes is named TestTimeLimitError */
export function rethrowTestTimeLimit(reason: unknown): void {
  const seen = new Set<object>();
  let error = reason;
  while (typeof error === "object" && error !== null && !seen.has(error)) {
    if ("name" in error && error.name === "TestTimeLimitError") throw reason;
    seen.add(error);
    error = "cause" in error ? error.cause : undefined;
  }
}

/** return an ordinary rejection reason for assertions, or fail if the promise resolves */
export async function expectedRejection(promise: PromiseLike<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (reason) {
    rethrowTestTimeLimit(reason);
    return reason;
  }
  expect.fail("Expected the promise to reject, but it resolved");
}

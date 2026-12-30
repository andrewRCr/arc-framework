/** registrations made from a module other than the test file */
import { describe, it } from "vitest";
import { timeLimit } from "../../helpers/time-limit.js";

/** the limit every case these helpers register takes */
export const REGISTERED_LIMIT = timeLimit("derived12975ms");

/** register one case at once, while the test file's call is on the stack */
export function registerNow(name: string): void {
  it(name, () => {}, REGISTERED_LIMIT);
}

/** register a suite whose factory, and so its case, runs after the test file's call has returned */
export function registerSuite(name: string): void {
  describe(name, () => {
    it("case in a helper's suite", () => {}, REGISTERED_LIMIT);
  });
}

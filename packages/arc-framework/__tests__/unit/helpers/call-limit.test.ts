/** a nested test run's limit keeps its Windows allowance and stays under a lifted run's cap */
import { describe, expect, it } from "vitest";
import { nestedRunLimit } from "../../helpers/call-limit.js";
import { unscaledTimeLimit } from "../../helpers/time-limit.js";

// eslint-disable-next-line arc/time-limit-class -- the tests hand nestedRunLimit exact inputs and check its results
const exact = (milliseconds: number) => unscaledTimeLimit(milliseconds);

describe("nested run limits", () => {
  it("allows a nested run three times its limit on Windows and its limit elsewhere", () => {
    expect(nestedRunLimit(exact(20_000), "win32")).toBe(60_000);
    expect(nestedRunLimit(exact(20_000), "linux")).toBe(20_000);
    expect(nestedRunLimit(exact(20_000), "darwin")).toBe(20_000);
  });

  it("never exceeds the lift cap under a lift", () => {
    expect(nestedRunLimit(exact(200_000), "win32", { cap: 450_000 })).toBe(450_000);
    expect(nestedRunLimit(exact(200_000), "linux", { cap: 150_000 })).toBe(150_000);
    expect(nestedRunLimit(exact(100_000), "win32", { cap: 450_000 })).toBe(300_000);
  });
});

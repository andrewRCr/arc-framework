/** suite forms whose limits overlay their cases' */
import { beforeEach, describe, it } from "vitest";
import { timeLimit } from "../../helpers/time-limit.js";

describe("suite with a limit", () => {
  beforeEach(() => {}, timeLimit("derived5767ms"));
  it("inherits the suite limit", () => {});
  it("declares its own", () => {}, timeLimit("derived29193ms"));
  describe("nested without a limit", () => {
    it("inherits through the nested suite", () => {});
  });
  describe("nested override", { timeout: timeLimit("derived43790ms") }, () => {
    it("inherits the override", () => {});
  });
}, timeLimit("derived19462ms"));
describe("suite without a limit", () => {
  it("inherits the project default", () => {});
});
describe.each([1, 2])("suite each %i", () => {
  it("case in each suite", () => {});
});

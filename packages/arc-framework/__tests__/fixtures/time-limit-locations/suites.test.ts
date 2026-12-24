/** suite forms whose limits overlay their cases' */
import { beforeEach, describe, it } from "vitest";
import { timeLimit } from "../../helpers/time-limit.js";

describe("suite with a limit", () => {
  beforeEach(() => {}, timeLimit("interim5s"));
  it("inherits the suite limit", () => {});
  it("declares its own", () => {}, timeLimit("interim20s"));
  describe("nested without a limit", () => {
    it("inherits through the nested suite", () => {});
  });
  describe("nested override", { timeout: timeLimit("interim30s") }, () => {
    it("inherits the override", () => {});
  });
}, timeLimit("interim15s"));
describe("suite without a limit", () => {
  it("inherits the project default", () => {});
});
describe.each([1, 2])("suite each %i", () => {
  it("case in each suite", () => {});
});

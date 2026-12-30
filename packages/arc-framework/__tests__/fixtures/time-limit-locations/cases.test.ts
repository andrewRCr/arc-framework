/** case registration forms whose task locations the runner records */
import { it, test } from "vitest";
import { timeLimit } from "../../helpers/time-limit.js";

const enabled = true;
const localIt = it.runIf(enabled);

it("same-line call", () => {}, timeLimit("derived5767ms"));
it("first on its line", () => {}); it("second on its line", () => {});
test("test call", () => {}, timeLimit("derived5767ms"));
it(
  "multiline call",
  () => {},
  timeLimit("derived12975ms"),
);
it("options first", { timeout: timeLimit("derived12975ms") }, () => {});
it.each([
  ["a"],
  ["b"],
])("array each %s", () => {}, timeLimit("derived12975ms"));
it.each([1, 2])("one-line each %i", () => {});
it.each`
  value
  ${1}
  ${2}
`("template each $value", () => {}, timeLimit("derived12975ms"));
it.for([1, 2])("for %i", { timeout: timeLimit("derived12975ms") }, () => {});
it.runIf(enabled)("run if", () => {}, timeLimit("derived12975ms"));
it.skipIf(!enabled)("skip if", () => {});
it.skip("skipped", () => {}, timeLimit("derived12975ms"));
it.concurrent("concurrent", async () => {}, timeLimit("derived12975ms"));
test.skip.each([1])("chained modifiers %i", () => {});
localIt("local alias", () => {}, timeLimit("derived12975ms"));
localIt.each([1, 2])("local alias each %i", () => {});
function namedBody(): void {}
it("named body", namedBody, timeLimit("derived12975ms"));
function registerLocal(prefix: string): void {
  it(`${prefix} registered in a local function`, () => {});
}
registerLocal("helper");

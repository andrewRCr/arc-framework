/** case registration forms whose task locations the runner records */
import { it, test } from "vitest";
import { timeLimit } from "../../helpers/time-limit.js";

const enabled = true;
const localIt = it.runIf(enabled);

it("same-line call", () => {}, timeLimit("interim5s"));
it("first on its line", () => {}); it("second on its line", () => {});
test("test call", () => {}, timeLimit("interim5s"));
it(
  "multiline call",
  () => {},
  timeLimit("interim10s"),
);
it("options first", { timeout: timeLimit("interim10s") }, () => {});
it.each([
  ["a"],
  ["b"],
])("array each %s", () => {}, timeLimit("interim10s"));
it.each([1, 2])("one-line each %i", () => {});
it.each`
  value
  ${1}
  ${2}
`("template each $value", () => {}, timeLimit("interim10s"));
it.for([1, 2])("for %i", { timeout: timeLimit("interim10s") }, () => {});
it.runIf(enabled)("run if", () => {}, timeLimit("interim10s"));
it.skipIf(!enabled)("skip if", () => {});
it.skip("skipped", () => {}, timeLimit("interim10s"));
it.concurrent("concurrent", async () => {}, timeLimit("interim10s"));
test.skip.each([1])("chained modifiers %i", () => {});
localIt("local alias", () => {}, timeLimit("interim10s"));
localIt.each([1, 2])("local alias each %i", () => {});
function namedBody(): void {}
it("named body", namedBody, timeLimit("interim10s"));
function registerLocal(prefix: string): void {
  it(`${prefix} registered in a local function`, () => {});
}
registerLocal("helper");

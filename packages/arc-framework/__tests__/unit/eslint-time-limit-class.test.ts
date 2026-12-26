/** native lint diagnostics for test time limits that must name a class */
import { resolve } from "node:path";
import { ESLint } from "eslint";
import tseslint from "typescript-eslint";
import { expect, it } from "vitest";
import { timeLimitClassRule, timeLimitDisableReasonRule } from "../../eslint/time-limit-class.js";

const packageRoot = resolve(import.meta.dirname, "../..");
const ruleId = "arc/time-limit-class";
const reasonRuleId = "arc/time-limit-disable-reason";
const engine = new ESLint({
  cwd: packageRoot,
  overrideConfigFile: true,
  overrideConfig: [{
    files: ["**/*.ts"],
    languageOptions: { parser: tseslint.parser },
    linterOptions: { reportUnusedDisableDirectives: "off" },
    plugins: { arc: { rules: { "time-limit-class": timeLimitClassRule, "time-limit-disable-reason": timeLimitDisableReasonRule } } },
    rules: { [ruleId]: "error", [reasonRuleId]: "error" },
  }],
});

async function reported(source: string): Promise<{ ruleId: string | null; messageId?: string; line: number }[]> {
  const [result] = await engine.lintText(source, { filePath: resolve(packageRoot, "__tests__/unit/fixture.test.ts") });
  if (result === undefined) throw new Error("Expected the fixture to be linted");
  expect(result.fatalErrorCount).toBe(0);
  return result.messages.map((message) => ({ ruleId: message.ruleId, messageId: message.messageId, line: message.line }));
}

const bare = (line = 1) => ({ ruleId, messageId: "bareLimit", line });
const unscaled = (line = 1) => ({ ruleId, messageId: "unscaled", line });
const missingReason = (line = 1) => ({ ruleId: reasonRuleId, messageId: "missingReason", line });

const polls = ["vi.waitFor", "vi.waitUntil", "expect.poll"];

it.each(polls)("requires a timeout when %s receives no options", async (poll) => {
  expect(await reported(`${poll}(() => ready());`)).toEqual([{ ruleId, messageId: "missingPollTimeout", line: 1 }]);
});

it.each(polls)("requires a timeout when %s receives options with only an interval", async (poll) => {
  expect(await reported(`${poll}(() => ready(), { interval: 50 });`))
    .toEqual([{ ruleId, messageId: "missingPollTimeout", line: 1 }]);
});

it.each(polls)("accepts explicit classed and opaque options for %s", async (poll) => {
  expect(await reported([
    'const LIMIT = timeLimit("interim1s");',
    `${poll}(() => ready(), { timeout: timeLimit("interim1s") });`,
    `${poll}(() => ready(), { timeout: LIMIT });`,
    `${poll}(() => ready(), options);`,
  ].join("\n"))).toEqual([]);
});

it.each(polls)("rejects a bare numerical timeout for %s", async (poll) => {
  expect(await reported(`${poll}(() => ready(), { timeout: 1_000 });`)).toEqual([bare()]);
});

it.each([
  'it("case", () => {}, LIMIT);',
  'test("case", async () => {}, LIMIT);',
  'describe("suite", () => {}, LIMIT);',
  'it.skip("case", () => {}, LIMIT);',
  'it.concurrent("case", () => {}, LIMIT);',
  'test.each([1, 2])("case %i", (value) => {}, LIMIT);',
  'describe.skipIf(flag)("suite", () => {}, LIMIT);',
  'it("case", { timeout: LIMIT }, () => {});',
  "beforeEach(() => {}, LIMIT);",
  "afterEach(() => {}, LIMIT);",
  "aroundEach(async (run) => { await run(); }, LIMIT);",
  "onTestFinished(() => {}, LIMIT);",
  "onTestFailed(() => {}, LIMIT);",
  "beforeAll(() => {}, LIMIT);",
  "afterAll(() => {}, LIMIT);",
  "aroundAll(async (run) => { await run(); }, LIMIT);",
])("checks the limit of %s", async (template) => {
  expect(await reported(template.replace("LIMIT", "30_000"))).toEqual([bare()]);
  expect(await reported(template.replace("LIMIT", 'timeLimit("interim30s")'))).toEqual([]);
});

it.each([
  "beforeAll(setup, LIMIT);",
  "afterEach(cleanup.bind(null), LIMIT);",
  'it("case", body, LIMIT);',
  'it("case", withRepo(async () => {}), LIMIT);',
  'test("case", async function named() {}, LIMIT);',
  'it.each`a | b`("case", () => {}, LIMIT);',
  'describe.each`a`("suite", () => {}, LIMIT);',
])("checks the limit of a registration whose body is not an inline function: %s", async (template) => {
  expect(await reported(template.replace("LIMIT", "30_000"))).toEqual([bare()]);
  expect(await reported(template.replace("LIMIT", 'timeLimit("interim30s")'))).toEqual([]);
});

it("takes no positional limit from a case given its options first", async () => {
  expect(await reported([
    "const body = async () => { expect(value).toBe(30_000); };",
    'it("case", { timeout: CASE_LIMIT }, body);',
    'it("case", { retry: 2 }, withRepo(async () => { await wait(5_000); }));',
  ].join("\n"))).toEqual([]);
});

it.each([
  "const options = { timeout: LIMIT };",
  "const options = { timeoutMs: LIMIT };",
  "function wait(timeout = LIMIT) { return timeout; }",
  "function wait(timeoutMs = LIMIT) { return timeoutMs; }",
  "const wait = ({ timeoutMs = LIMIT } = {}) => timeoutMs;",
  "class Waiter { timeout = LIMIT; }",
  "const signal = AbortSignal.timeout(LIMIT);",
  'execFileSync("git", [], { timeout: LIMIT });',
  "await vi.waitFor(() => ready(), { timeout: LIMIT });",
])("checks the limit in %s", async (template) => {
  expect(await reported(template.replace("LIMIT", "5_000"))).toEqual([bare()]);
  expect(await reported(template.replace("LIMIT", 'timeLimit("interim5s")'))).toEqual([]);
});

it("leaves numbers outside a limit alone", async () => {
  expect(await reported([
    "setTimeout(() => {}, 500);",
    "expect(value).toBe(30_000);",
    'run("case", () => {}, 30_000);',
    "const options = { retries: 3, delayMs: 20 };",
    "function wait(delay = 50) { return delay; }",
    "const CASE_LIMIT_MS = 30_000;",
    'const { timeout } = { timeout: "2000" };',
  ].join("\n"))).toEqual([]);
});

it.each([
  ["an imported name", 'it("case", () => {}, CASE_LIMIT);'],
  ["a member", 'it("case", () => {}, limits.case);'],
  ["a name bound to the class function", 'const CASE_LIMIT = timeLimit("interim30s");\nit("case", () => {}, CASE_LIMIT);'],
  ["a name bound through another name", 'const BASE = timeLimit("interim30s");\nconst CASE_LIMIT = BASE;\nit("case", () => {}, CASE_LIMIT);'],
  ["a parameter", "function run(limit: TimeLimit) { it(\"case\", () => {}, limit); }"],
])("accepts %s", async (_label, source) => {
  expect(await reported(source)).toEqual([]);
});

it.each([
  ["a negative literal", 'it("case", () => {}, -1);', 1],
  ["arithmetic on literals", 'it("case", () => {}, 2 * 60_000);', 1],
  ["arithmetic on a name and a literal", 'it("case", () => {}, CALL_LIMIT * 3);', 1],
  ["arithmetic on the class function", 'it("case", () => {}, timeLimit("interim30s") * 2);', 1],
  ["a literal passed through another call", 'it("case", () => {}, nestedRunLimit(60_000));', 1],
  ["a literal in one branch", 'it("case", () => {}, flag ? 10_000 : CASE_LIMIT);', 1],
  ["a name bound to a literal in the file", 'const LIMIT = 45_000;\nit("case", () => {}, LIMIT);', 2],
  ["a name bound to arithmetic through another name", "const BASE = 30_000;\nconst LIMIT = BASE * 2;\nbeforeAll(() => {}, LIMIT);", 3],
  ["a let bound to a literal", "let limit = 10_000;\nconst options = { timeout: limit };", 2],
])("rejects %s", async (_label, source, line) => {
  expect(await reported(source)).toEqual([bare(line)]);
});

it("follows a name bound to itself without looping", async () => {
  expect(await reported("const LIMIT = LIMIT;\nit(\"case\", () => {}, LIMIT);")).toEqual([]);
});

it.each([
  ["as a case's limit", 'it("case", () => {}, unscaledTimeLimit(2_000));'],
  ["outside any limit", "const checked = unscaledTimeLimit(7_319);"],
  ["as a helper's argument", "await runWithin(task, unscaledTimeLimit(9_000));"],
])("rejects the unscaled constructor %s", async (_label, source) => {
  expect(await reported(source)).toEqual([unscaled()]);
});

it.each([
  ["next-line", '// eslint-disable-next-line arc/time-limit-class -- REASON\nit("case", () => {}, unscaledTimeLimit(2_000));'],
  ["same-line", 'it("case", () => {}, unscaledTimeLimit(2_000)); // eslint-disable-line arc/time-limit-class -- REASON'],
  ["block", '/* eslint-disable arc/time-limit-class -- REASON */\nit("case", () => {}, unscaledTimeLimit(2_000));\n/* eslint-enable arc/time-limit-class */'],
  ["next-line, naming another rule too", '// eslint-disable-next-line no-console, arc/time-limit-class -- REASON\nit("case", () => {}, unscaledTimeLimit(2_000));'],
])("admits the unscaled constructor under a %s disable comment only with its reason", async (_label, template) => {
  expect(await reported(template.replace(" -- REASON", " -- the case checks this exact limit"))).toEqual([]);
  expect(await reported(template.replace(" -- REASON", ""))).toEqual([missingReason()]);
  // ESLint reads a separator only when whitespace follows it, so an empty reason keeps its trailing space
  expect(await reported(template.replace(" -- REASON", " -- "))).toEqual([missingReason()]);
});

it("leaves a disable comment for another rule alone", async () => {
  expect(await reported("// eslint-disable-next-line no-console\nconsole.log(1);")).toEqual([]);
});

// one file from each group that has joined the rules' scope
it.each([
  "__tests__/helpers/call-limit.ts", "__tests__/helpers/store/suite-tools.ts", "__tests__/e2e/true-race.ts",
  "__tests__/benchmarks/ref-host-transport.ts",
  "__tests__/unit/version.test.ts",
  "__tests__/e2e/anchored-sequence.e2e.test.ts",
  "__tests__/integration/store-ref-bursts.test.ts",
  "__tests__/integration/store-ref-fetch.test.ts",
  "__tests__/integration/store-ref-host-lease-races.test.ts",
  "__tests__/integration/store-ref-push-backoff.test.ts",
  "__tests__/integration/store-ref-write-locks.test.ts",
  "__tests__/integration/store/projection/removal-archive.test.ts",
  "__tests__/integration/check-process.test.ts",
  "__tests__/integration/gate-qualification.test.ts",
  "__tests__/integration/local-vitest-related.test.ts",
  "__tests__/integration/review-fan-out-lifecycle.test.ts",
  "__tests__/integration/harness-hooks/claude-code.test.ts",
])(
  "holds %s to both rules in the package's lint configuration", async (file) => {
    const config = await new ESLint({ cwd: packageRoot }).calculateConfigForFile(resolve(packageRoot, file)) as
      { rules?: Record<string, unknown> };
    expect(config.rules?.[ruleId]).toEqual([2]);
    expect(config.rules?.[reasonRuleId]).toEqual([2]);
  });

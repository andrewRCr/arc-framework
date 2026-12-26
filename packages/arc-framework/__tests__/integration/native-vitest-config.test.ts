/** The native configuration preserves empty groups alongside completed cases. */
import { mkdir, rm, writeFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { stripVTControlCharacters } from "node:util";
import { afterEach, expect, it } from "vitest";
import { TEST_COST_VITEST_TIMEOUT_META } from "../../src/lib/test-cost/metrics.js";
import { copyLiveDependencies } from "../helpers/copy-live-dependencies.js";
import { makeVitestControllerFixture, runVitestControllerFixture } from "../helpers/vitest-controller-fixture.js";
import { nestedRunLimit } from "../helpers/call-limit.js";
import { INTEGRATION_CASE_TIMEOUT } from "../helpers/project-time-limits.js";
import { timeLimit, unscaledTimeLimit } from "../helpers/time-limit.js";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })));
});

it("records the project default timeout", ({ task }) => {
  expect(task.meta).toHaveProperty(TEST_COST_VITEST_TIMEOUT_META, INTEGRATION_CASE_TIMEOUT);
});

it("records an explicit case timeout", {
  // eslint-disable-next-line arc/time-limit-class -- the test reads back this exact options timeout from Vitest metadata
  timeout: unscaledTimeLimit(7_319),
}, ({ task }) => {
  expect(task.meta).toHaveProperty(TEST_COST_VITEST_TIMEOUT_META, 7_319);
});

it("accepts an empty group beside an executed case under the actual native config", async () => {
  const fixture = await makeVitestControllerFixture();
  roots.push(fixture.root);
  await copyLiveDependencies(resolve(import.meta.dirname, "../.."), fixture.packageRoot, [
    "vitest.config.ts",
    "__tests__/helpers/test-timeout-metadata.ts",
    "__tests__/helpers/unit-process-runner.ts",
    "__tests__/helpers/unit-setup.ts",
    "__tests__/fixtures/git/global.gitconfig",
  ]);
  await rm(join(fixture.packageRoot, "vitest.config.mjs"));
  await mkdir(join(fixture.packageRoot, "__tests__/unit"), { recursive: true });
  await writeFile(join(fixture.packageRoot, "__tests__/unit/empty-group.test.ts"),
    'import { describe, it } from "vitest";\n'
    + 'describe("partition without cases", () => {});\n'
    + 'it("completed case", () => {});\n');

  // Exercise colored native summaries independently of the runner's defaults.
  const result = await runVitestControllerFixture(fixture.packageRoot, ["unit"], {
    FORCE_COLOR: "1", NO_COLOR: undefined,
  });
  expect(result.code, result.stdout + result.stderr).toBe(0);
  expect(stripVTControlCharacters(result.stdout)).toMatch(/Tests\s+1 passed/);
}, nestedRunLimit(timeLimit("interim60s")));

/** six located inheriting cases read against the package config and named defaults */

import { fileURLToPath } from "node:url";
import { configDefaults } from "vitest/config";
import { mapRows, type RowMapping } from "../../src/lib/time-limit-derivation/row-mapping.js";
import { indexTestSources } from "../../src/lib/time-limit-derivation/source-index.js";
import { toTimeLimitFitSettings, type DerivationTableFile } from "../../src/lib/time-limit-derivation/table-file.js";
import { packageSourcePort, type TestSourcePort } from "../../src/lib/time-limit-derivation/test-sources.js";
import { PROJECT_DEFAULTS_PATH, PROJECT_DEFAULTS_SOURCE } from "../helpers/time-limit-fixture-helpers.js";
import { LINUX_REPORT, readNamedRun, runReport } from "../helpers/time-limit-runs.js";

const disk = packageSourcePort(fileURLToPath(new URL("../../", import.meta.url)));
const locatingRunId = "300";
const readAt = locatingRunId.padStart(40, "0");
const settings = { linuxFloorMs: 100, percentile: 1, classRatio: 2, margin: 1.75, ceilingShare: 0.01, nights: 1,
  nearLimitShare: 0.9, rederivationDays: 30, successNights: 3 };
const table: DerivationTableFile = {
  classes: { interim5s: 5_000, interim10s: 10_000, interim30s: 30_000, interim60s: 60_000 },
  factors: { linux: 1, win32: 1, darwin: 1 },
  hookClass: null, settings, wrappers: [], floors: [], reviewedInputs: [],
  derivation: { sourceRevision: null, locatingRunId: null, runs: [], outputDigest: null },
};

const metadataCheck = "records the project default timeout";
const configCheck = "declares each project's case and hook limits as its named classes";
const bareCase = "inherits the project default";
const metadataImport = 'import { TEST_COST_VITEST_TIMEOUT_META } from "../../src/lib/test-cost/metrics.js";';

// the checks retain their assertion expressions, with the surrounding source reduced to the declarations they read
const files: Readonly<Record<string, string>> = {
  "__tests__/unit/test-timeout-metadata.test.ts": [
    'import { expect, it } from "vitest";',
    metadataImport,
    'import { UNIT_CASE_TIMEOUT } from "../helpers/project-time-limits.js";',
    `it("${metadataCheck}", ({ task }) => {`,
    "  const metadata = task.meta as Readonly<Record<string, unknown>>;",
    "  expect(metadata[TEST_COST_VITEST_TIMEOUT_META]).toBe(UNIT_CASE_TIMEOUT);",
    "});",
  ].join("\n"),
  "__tests__/unit/vitest-project-time-limits.test.ts": [
    'import { expect, it } from "vitest";',
    "import { E2E_CASE_TIMEOUT, E2E_HOOK_TIMEOUT, INTEGRATION_CASE_TIMEOUT, INTEGRATION_HOOK_TIMEOUT, UNIT_CASE_TIMEOUT,",
    '  UNIT_HOOK_TIMEOUT } from "../helpers/project-time-limits.js";',
    "interface ProjectLimits { name?: string; testTimeout?: number; hookTimeout?: number }",
    `it("${configCheck}", async () => {`,
    '  const { default: config } = await import("../../vitest.config.js");',
    "  const projects = (config.test?.projects ?? []) as { test?: ProjectLimits }[];",
    "  const limits = Object.fromEntries(projects.map(({ test }) =>",
    "    [test?.name, { testTimeout: test?.testTimeout, hookTimeout: test?.hookTimeout }]));",
    "  const unit = { testTimeout: UNIT_CASE_TIMEOUT, hookTimeout: UNIT_HOOK_TIMEOUT };",
    "  const integration = { testTimeout: INTEGRATION_CASE_TIMEOUT, hookTimeout: INTEGRATION_HOOK_TIMEOUT };",
    "  expect(limits).toEqual({",
    '    unit, "unit-mocks": unit,',
    '    integration, "integration-timing": integration, "integration-bursts": integration,',
    "    e2e: { testTimeout: E2E_CASE_TIMEOUT, hookTimeout: E2E_HOOK_TIMEOUT },",
    "  });",
    "});",
  ].join("\n"),
  "__tests__/integration/native-vitest-config.test.ts": propertyCheck("INTEGRATION_CASE_TIMEOUT"),
  "__tests__/integration/store-ref-timing.test.ts": bareCheck(),
  "__tests__/integration/store-ref-bursts.test.ts": bareCheck(),
  "__tests__/e2e/cli-help-examples.e2e.test.ts": propertyCheck("E2E_CASE_TIMEOUT"),
};

function propertyCheck(binding: string): string {
  return [
    'import { expect, it } from "vitest";',
    metadataImport,
    `import { ${binding} } from "../helpers/project-time-limits.js";`,
    `it("${metadataCheck}", ({ task }) => {`,
    `  expect(task.meta).toHaveProperty(TEST_COST_VITEST_TIMEOUT_META, ${binding});`,
    "});",
  ].join("\n");
}

function bareCheck(): string {
  return `import { it } from "vitest";\nit("${bareCase}", () => {});\n`;
}

/** the rows, their expected owners, and the classes the two planners need to fit them */
export const defaultCases = [
  { project: "e2e", binding: "E2E_CASE_TIMEOUT", file: "__tests__/e2e/cli-help-examples.e2e.test.ts",
    fullName: metadataCheck, duration: 29_000, firstMs: 80_000, laterMs: 60_000 },
  { project: "integration", binding: "INTEGRATION_CASE_TIMEOUT", file: "__tests__/integration/native-vitest-config.test.ts",
    fullName: metadataCheck, duration: 29_000, firstMs: 80_000, laterMs: 60_000 },
  { project: "integration-bursts", binding: "INTEGRATION_CASE_TIMEOUT", file: "__tests__/integration/store-ref-bursts.test.ts",
    fullName: bareCase, duration: 29_000, firstMs: 80_000, laterMs: 60_000 },
  { project: "integration-timing", binding: "INTEGRATION_CASE_TIMEOUT", file: "__tests__/integration/store-ref-timing.test.ts",
    fullName: bareCase, duration: 29_000, firstMs: 80_000, laterMs: 60_000 },
  { project: "unit", binding: "UNIT_CASE_TIMEOUT", file: "__tests__/unit/test-timeout-metadata.test.ts",
    fullName: metadataCheck, duration: 4_900, firstMs: 10_000, laterMs: 10_000 },
  { project: "unit-mocks", binding: "UNIT_CASE_TIMEOUT", file: "__tests__/unit/vitest-project-time-limits.test.ts",
    fullName: configCheck, duration: 4_900, firstMs: 10_000, laterMs: 10_000 },
] as const;

/** the owning default and required class expected for each measured case */
export function defaultCaseNeeds(mapping: RowMapping, phase: "firstMs" | "laterMs") {
  return defaultCases.map(({ binding, file, fullName, [phase]: linuxMs }) => {
    const declaration = mapping.declarations.find(site => site.binding?.name === binding);
    if (declaration === undefined) throw new Error(`Missing case default ${binding}`);
    return { kind: "default-case", id: declaration.id, case: { file, fullName }, outcome: "fits", needs: { linuxMs } };
  });
}

/** a locating run over the assertion fixtures, with the real project membership and default declarations */
export function projectDefaultFixture() {
  const helpers = [PROJECT_DEFAULTS_PATH, "__tests__/helpers/isolated-unit-mock-files.ts", "__tests__/helpers/time-limit.ts"];
  const source: TestSourcePort = {
    list: directory => [...Object.keys(files), ...helpers].filter(file => file.startsWith(`${directory}/`)),
    read: file => file === PROJECT_DEFAULTS_PATH ? PROJECT_DEFAULTS_SOURCE
      : files[file] ?? (file === "vitest.config.ts" || helpers.includes(file) ? disk.read(file) : undefined),
  };
  const report = runReport(Object.fromEntries(defaultCases.map(({ file, fullName, duration }) => {
    const line = (files[file] ?? "").split("\n").findIndex(text => text.startsWith(`it("${fullName}"`)) + 1;
    return [file, [{ fullName, duration, location: { line, column: 1 } }]];
  })));
  const reading = readNamedRun({ [LINUX_REPORT]: report }, locatingRunId);
  const changes = { changed: () => new Set<string>() };
  const defaultExclude = configDefaults.exclude;
  const index = indexTestSources({ port: source, table, defaultExclude });
  const mapping = mapRows({ reading, index, changes, locatingRunId });
  return { input: { table, reading, readAt, locatingRunId }, ports: { source, changes, defaultExclude }, index, mapping,
    settings: toTimeLimitFitSettings(settings) };
}

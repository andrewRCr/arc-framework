/** each project's globs and defaults read from the Vitest config's source, and the one project that collects a file */
import { fileURLToPath } from "node:url";
import { expect, it } from "vitest";
import type { LimitSource } from "../../../../src/lib/time-limit-derivation/limit-sources.js";
import { indexTestSources, type SourceIndexInput } from "../../../../src/lib/time-limit-derivation/source-index.js";
import { packageSourcePort, type TestSourcePort } from "../../../../src/lib/time-limit-derivation/test-sources.js";

const packageRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const disk = packageSourcePort(packageRoot);
const table: SourceIndexInput["table"] = {
  classes: { interim5s: 5000, interim10s: 10_000, interim30s: 30_000, interim60s: 60_000 },
  factors: { linux: 1, win32: 1, darwin: 1 },
  wrappers: [],
};
const defaultExclude = ["**/node_modules/**", "**/.git/**"];
const imports = [
  'import { configDefaults, defineConfig } from "vitest/config";',
  'import { timeLimit } from "./__tests__/helpers/time-limit.js";',
  'import { MOCK_FILES } from "./__tests__/helpers/mock-files.js";',
  'const timing = ["__tests__/integration/timing.test.ts"];',
  'const shared = { testTimeout: timeLimit("interim30s"), hookTimeout: timeLimit("interim10s") };',
  'const unitLimits = { testTimeout: timeLimit("interim5s"), hookTimeout: timeLimit("interim10s") };',
];
const unit = '{ test: { name: "unit", include: ["__tests__/unit/**/*.test.ts"], exclude: [...configDefaults.exclude, ...MOCK_FILES], ...unitLimits } }';
const projects = [
  unit,
  '{ test: { name: "unit-mocks", include: [...MOCK_FILES], ...unitLimits } }',
  '{ test: { ...shared, name: "integration", include: ["__tests__/integration/**/*.test.ts"], exclude: [...configDefaults.exclude, ...timing] } }',
  '{ test: { ...shared, name: "timing", include: timing } }',
  '{ test: { name: "e2e", include: ["__tests__/e2e/**/*.test.ts"], testTimeout: timeLimit("interim30s"), ...(flag ? { hookTimeout: timeLimit("interim60s") } : {}) } }',
];
const tests = {
  "__tests__/unit/plain.test.ts": 'import { it } from "vitest";\nit("unit case", () => {});\n',
  "__tests__/unit/mocked.test.ts": 'import { it } from "vitest";\nit("mocked case", () => {});\n',
  "__tests__/integration/timing.test.ts": 'import { it } from "vitest";\nit("timing case", () => {});\n',
  "__tests__/integration/plain.test.ts": 'import { it } from "vitest";\nit("integration case", () => {});\n',
  "__tests__/e2e/plain.e2e.test.ts": 'import { afterAll, it } from "vitest";\nit("e2e case", () => {});\nafterAll(() => {});\n',
};

function config(entries: readonly string[], list = `[\n  ${entries.join(",\n  ")},\n]`): string {
  return [...imports, `export default defineConfig({ test: { ...(workers === undefined ? {} : { maxWorkers: workers }), projects: ${list} } });`].join("\n");
}

function port(configText: string): TestSourcePort {
  const files: Record<string, string> = {
    "__tests__/helpers/time-limit.ts": disk.read("__tests__/helpers/time-limit.ts") ?? "",
    "__tests__/helpers/mock-files.ts": 'export const MOCK_FILES = ["__tests__/unit/mocked.test.ts"] as const;\n',
    "vitest.config.ts": configText,
    ...tests,
  };
  return { list: directory => Object.keys(files).filter(path => path.startsWith(`${directory}/`)), read: path => files[path] };
}

function site(source: LimitSource): string {
  return source.kind === "class" ? `${source.call.className} ${source.call.line}:${source.call.column}`
    : source.kind === "unresolved" ? source.reason : source.kind;
}

function inheritedBy(configText: string): string[] {
  const index = indexTestSources({ port: port(configText), table, defaultExclude });
  return index.registrations.map(({ file, title, inherits }) => `${file.split("/").pop() ?? ""} ${title ?? "hook"}: ${
    inherits?.from === "default" ? `${inherits.project} ${inherits.option} ${site(inherits.source)}`
      : inherits?.from === "unresolved" ? `${inherits.reason} ${(inherits.projects ?? []).join(", ")}`.trim() : ""}`);
}

// the 1-based line and column where a needle first appears in a source after another, as `line:column`
function where(source: string, needle: string, after: string): string {
  const offset = source.indexOf(needle, source.indexOf(after) + after.length);
  const lines = source.slice(0, offset).split("\n");
  return `${lines.length}:${(lines.at(-1)?.length ?? 0) + 1}`;
}

const text = config(projects);
const unitCase = `interim5s ${where(text, "timeLimit(", "const unitLimits")}`;
const unitHook = `interim10s ${where(text, "timeLimit(", "const unitLimits = { testTimeout: timeLimit(")}`;
const sharedCase = `interim30s ${where(text, "timeLimit(", "const shared")}`;
const sharedHook = `interim10s ${where(text, "timeLimit(", "const shared = { testTimeout: timeLimit(")}`;
const e2eCase = `interim30s ${where(text, "timeLimit(", 'name: "e2e"')}`;

it("reads each project's globs through spreads, constants, imports and Vitest's default excludes", () => {
  const index = indexTestSources({ port: port(text), table, defaultExclude });

  expect(index.projects?.map(({ name, include, exclude, testTimeout, hookTimeout }) =>
    [name, include, exclude, site(testTimeout), site(hookTimeout)])).toEqual([
    ["unit", ["__tests__/unit/**/*.test.ts"], [...defaultExclude, "__tests__/unit/mocked.test.ts"], unitCase, unitHook],
    ["unit-mocks", ["__tests__/unit/mocked.test.ts"], defaultExclude, unitCase, unitHook],
    ["integration", ["__tests__/integration/**/*.test.ts"], [...defaultExclude, "__tests__/integration/timing.test.ts"],
      sharedCase, sharedHook],
    ["timing", ["__tests__/integration/timing.test.ts"], defaultExclude, sharedCase, sharedHook],
    // a conditional spread may or may not set the hook limit
    ["e2e", ["__tests__/e2e/**/*.test.ts"], defaultExclude, e2eCase, "unsettled"],
  ]);
});

it("takes a file's default from the one project that collects it, and a hook's from that project's hook limit", () => {
  expect(inheritedBy(text)).toEqual([
    `plain.e2e.test.ts e2e case: e2e testTimeout ${e2eCase}`,
    "plain.e2e.test.ts hook: e2e hookTimeout unsettled",
    `plain.test.ts integration case: integration testTimeout ${sharedCase}`,
    `timing.test.ts timing case: timing testTimeout ${sharedCase}`,
    `mocked.test.ts mocked case: unit-mocks testTimeout ${unitCase}`,
    `plain.test.ts unit case: unit testTimeout ${unitCase}`,
  ]);
});

it("leaves a file two projects collect, or every file under a config it cannot settle, unresolved", () => {
  const overlapping = config([unit, '{ test: { ...shared, name: "integration", include: ["__tests__/integration/**/*.test.ts"] } }',
    '{ test: { ...shared, name: "timing", include: timing } }']);
  const unknownInclude = config([unit, '{ test: { ...shared, ...elsewhere, name: "integration" } }']);

  expect(inheritedBy(overlapping)).toContain("timing.test.ts timing case: several-projects integration, timing");
  expect(inheritedBy(overlapping)).toContain("plain.e2e.test.ts e2e case: no-project");
  expect(inheritedBy(unknownInclude)).toContain("plain.test.ts unit case: config integration");
  expect(inheritedBy(config([], "projectList()"))).toContain("plain.test.ts unit case: config");
});

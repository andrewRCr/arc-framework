import { describe, expect, it } from "vitest";
import { TIME_LIMIT_LIFT_MULTIPLIER } from "../../../../src/lib/test-cost/time-limit.js";
import { finishedSetupBound, type FinishedSetupInput } from "../../../../src/lib/time-limit-derivation/finished-setups.js";
import type { PlatformLimits } from "../../../../src/lib/time-limit-derivation/limits.js";
import { indexTestSources } from "../../../../src/lib/time-limit-derivation/source-index.js";

const file = "__tests__/integration/setup.test.ts";
const otherFile = "__tests__/integration/other.test.ts";
const sources: Readonly<Record<string, string>> = {
  [file]: [
    'import { afterAll, aroundAll, beforeAll, beforeEach, describe, it } from "vitest";',
    'import { timeLimit } from "../helpers/time-limit.js";',
    "beforeAll(() => {});",
    'afterAll(() => {}, timeLimit("interim300s"));',
    'beforeEach(() => {}, timeLimit("interim300s"));',
    'describe("outer", () => {',
    '  beforeAll(() => {}, timeLimit("interim75s"));',
    '  describe("inner", () => {',
    '    aroundAll(async run => { await run(); }, timeLimit("interim120s"));',
    '    it.each([1])("deep %i", () => {});',
    "  });",
    "});",
    'describe("sibling", () => {',
    '  beforeAll(() => {}, timeLimit("interim30s"));',
    '  it("outside", () => {});',
    "});",
  ].join("\n"),
  [otherFile]: 'import { it } from "vitest";\nit("other file", () => {});',
  "__tests__/helpers/time-limit.ts": "export function timeLimit(name: string): number { return Number(name); }",
  "vitest.config.ts": [
    'import { defineConfig } from "vitest/config";',
    'import { timeLimit } from "./__tests__/helpers/time-limit.js";',
    'export default defineConfig({ test: { projects: [{ test: { name: "integration",',
    '  include: ["__tests__/integration/*.test.ts"], testTimeout: timeLimit("interim10s"),',
    '  hookTimeout: timeLimit("interim60s"),',
    "} }] } });",
  ].join("\n"),
};
const registrations = indexTestSources({
  port: { list: directory => Object.keys(sources).filter(path => path.startsWith(`${directory}/`)), read: path => sources[path] },
  defaultExclude: [],
  table: { classes: { interim10s: 10_000, interim60s: 60_000, interim75s: 75_000, interim120s: 120_000,
    interim30s: 30_000, interim300s: 300_000 }, factors: { linux: 1, win32: 1, darwin: 1 }, wrappers: [] },
}).registrations;

const deep = { file, fullName: "outer inner deep 1" };
const outside = { file, fullName: "sibling outside" };
const other = { file: otherFile, fullName: "other file" };
const caseCalls = [
  { registration: `${file}:10:17`, cases: [deep] },
  { registration: `${file}:15:3`, cases: [outside] },
  { registration: `${otherFile}:2:1`, cases: [other] },
];

function limits(ms: number): PlatformLimits {
  return { linux: ms, win32: ms, darwin: ms };
}

function bound(passing: FinishedSetupInput["passing"], overrides: Partial<FinishedSetupInput> = {}):
  ReturnType<typeof finishedSetupBound> {
  return finishedSetupBound({
    registrations, caseCalls, passing, hookLimits: new Map([
      [`${file}:3:1`, limits(60_000)],
      [`${file}:4:1`, limits(300_000)],
      [`${file}:5:1`, limits(300_000)],
      [`${file}:7:3`, limits(75_000)],
      [`${file}:9:5`, limits(120_000)],
      [`${file}:14:3`, limits(30_000)],
    ]),
    multiplier: TIME_LIMIT_LIFT_MULTIPLIER, liftCapMs: 900_000, ...overrides,
  });
}

describe("finished suite setups", () => {
  it("counts a file-level inherited setup on the passing platform, excluding teardowns and per-case hooks", () => {
    expect(bound({ linux: [outside], win32: [other] })).toEqual({ bound: { linux: 600_000 }, listed: [] });
  });

  it("counts enclosing suites and caps an aroundAll's lifted limit", () => {
    expect(bound({ win32: [deep], darwin: [outside] })).toEqual({
      bound: { win32: 900_000, darwin: 600_000 }, listed: [],
    });
  });

  it("lists each finished setup whose limit reaches no one site and omits it from the bound", () => {
    expect(bound({ win32: [deep] }, { hookLimits: new Map([[`${file}:3:1`, limits(60_000)]]) })).toEqual({
      bound: { win32: 600_000 },
      listed: [
        { kind: "finished-setup-unresolved", id: `${file}:7:3`, platform: "win32" },
        { kind: "finished-setup-unresolved", id: `${file}:9:5`, platform: "win32" },
      ],
    });
  });
});

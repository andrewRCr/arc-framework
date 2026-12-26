import { expect, it } from "vitest";
import { scanClassCalls } from "../../../../src/lib/time-limit-derivation/class-calls.js";
import { declarationSites } from "../../../../src/lib/time-limit-derivation/declarations.js";
import { indexTestSources, type SourceIndexInput } from "../../../../src/lib/time-limit-derivation/source-index.js";
import type { TestSourcePort } from "../../../../src/lib/time-limit-derivation/test-sources.js";

const table: SourceIndexInput["table"] = {
  classes: { interim2s: 2_000, interim5s: 5_000, interim10s: 10_000 },
  factors: { linux: 1, win32: 1, darwin: 1 },
  wrappers: [],
};

it("finds every unindexed class call by its declaration and lists a dynamic argument", () => {
  const file = "__tests__/unit/example.test.ts";
  const config = "vitest.config.ts";
  const files: Readonly<Record<string, string>> = {
    "__tests__/helpers/time-limit.ts": "export function timeLimit(name: string): number { return Number(name); }",
    "__tests__/helpers/call-limit.ts": [
      "const WINDOWS_NESTED_RUN_FACTOR = 3;",
      "export function nestedRunLimit(ms: number): number { return ms; }",
    ].join("\n"),
    [file]: [
      'import { it } from "vitest";',
      'import { timeLimit as budget } from "../helpers/time-limit.js";',
      'import { nestedRunLimit as nested } from "../helpers/call-limit.js";',
      'setTimeout(() => {}, budget("interim2s"));',
      'consume(`setTimeout(work, ${budget("interim5s")});`);',
      'function wait(ms = budget("interim10s")) {}',
      'it("covered", () => {}, budget("interim5s"));',
      'setTimeout(() => {}, nested((budget("interim5s"))));',
      'consume(budget(selectedClass));',
      'function shadow(budget: (name: string) => number) { budget("interim2s"); }',
    ].join("\n"),
    [config]: [
      'import { timeLimit } from "./__tests__/helpers/time-limit.js";',
      'consume(timeLimit("interim2s"));',
    ].join("\n"),
  };
  const port: TestSourcePort = { list: dir => Object.keys(files).filter(path => path.startsWith(`${dir}/`)),
    read: path => files[path] };
  const declarations = declarationSites(indexTestSources({ port, table, defaultExclude: [] })).sites;
  const { sites, listed } = scanClassCalls({ port, table, covered: declarations });

  expect([...declarations.keys()]).toEqual([`${file}:7:25`]);
  expect.soft(sites.map(({ id, className, kind, cases, calls, today }) => [id, className, kind, cases, calls, today]))
    .toEqual([
      [`${file}:4:22`, "interim2s", "helper", [], [], { linux: 2_000, win32: 2_000, darwin: 2_000 }],
      [`${file}:5:29`, "interim5s", "helper", [], [], { linux: 5_000, win32: 5_000, darwin: 5_000 }],
      [`${file}:6:20`, "interim10s", "helper", [], [], { linux: 10_000, win32: 10_000, darwin: 10_000 }],
      [`${file}:8:30`, "interim5s", "helper", [], [], { linux: 5_000, win32: 15_000, darwin: 5_000 }],
      [`${config}:2:9`, "interim2s", "helper", [], [], { linux: 2_000, win32: 2_000, darwin: 2_000 }],
    ]);
  expect.soft(sites.find(site => site.id === `${file}:8:30`)?.nested).toEqual({
    outer: { file, line: 8, column: 22 }, effectiveMs: { linux: 5_000, win32: 15_000, darwin: 5_000 },
  });
  expect.soft(listed).toEqual([{ id: `${file}:9:9`, reason: "class-argument", at: { file, line: 9, column: 9 } }]);
});

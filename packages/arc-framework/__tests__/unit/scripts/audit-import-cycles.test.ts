/** coverage for the import-cycle audit: what counts as an import, and how each refusal clears */

import { describe, expect, it } from "vitest";

import {
  auditImportCycles,
  cycleGroups,
  importGraph,
  loadedSpecifiers,
  loopingImports,
  parseImportCycleRecord,
  type ImportGraph,
} from "../../../src/scripts/audit-import-cycles.js";

const PRUNE = "npm run -s lint:import-cycles -- --prune";

/** build a graph from modules written as `name: names it imports` */
function graph(modules: Record<string, string[]>): ImportGraph {
  return importGraph(new Map(Object.entries(modules)
    .map(([name, imports]) => [`${name}.ts`, imports.map((target) => `import { x } from "./${target}.js";`).join("\n")])));
}

describe("the imports that load code", () => {
  it.each([
    ['import { a } from "./a.js";', ["./a.js"]],
    ['import a from "./a.js";', ["./a.js"]],
    ['import * as a from "./a.js";', ["./a.js"]],
    ['import "./a.js";', ["./a.js"]],
    ['import { type A, b } from "./a.js";', ["./a.js"]],
    ['import a, { type A } from "./a.js";', ["./a.js"]],
    ['export { a } from "./a.js";', ["./a.js"]],
    ['export * from "../a.js";', ["../a.js"]],
    ['import type { A } from "./a.js";', []],
    ['import { type A, type B } from "./a.js";', []],
    ['export type { A } from "./a.js";', []],
    ['export { type A } from "./a.js";', []],
    ['const a = await import("./a.js");', []],
    ['import { z } from "zod";', []],
    ['export const a = 1;', []],
  ])("reads %s", (text, specifiers) => {
    expect(loadedSpecifiers("module.ts", text)).toEqual(specifiers);
  });

  it("follows a specifier to the source file it names, and ignores one that names no module", () => {
    const sources = new Map([
      ["src/one/a.ts", 'import "../two/b.js"; import "./c.mjs"; import "./data.json"; import "./c.mjs";'],
      ["src/two/b.ts", ""],
      ["src/one/c.mjs", ""],
    ]);
    expect(importGraph(sources).get("src/one/a.ts")).toEqual(["src/two/b.ts", "src/one/c.mjs"]);
  });
});

describe("the imports in a loop", () => {
  const modules = { entry: ["d", "a"], a: ["b"], b: ["c"], c: ["a", "leaf"], leaf: [], d: ["e"], e: ["d", "b"] };

  it("groups the modules that all reach each other, and keeps only the imports inside a group", () => {
    expect(cycleGroups(graph(modules))).toEqual([["a.ts", "b.ts", "c.ts"], ["d.ts", "e.ts"]]);
    expect(loopingImports(graph(modules))).toEqual(graph({ a: ["b"], b: ["c"], c: ["a"], d: ["e"], e: ["d"] }));
  });

  it("finds none where modules only share a dependency or import themselves", () => {
    expect(loopingImports(graph({ top: ["left", "right"], left: ["base"], right: ["base", "right"], base: [] }))).toEqual(new Map());
  });
});

describe("the audit against its record", () => {
  const none: ImportGraph = new Map();

  it("refuses a new cycle with the loop it found, until an import is gone", () => {
    const refused = auditImportCycles(graph({ a: ["b"], b: ["c"], c: ["a"] }), none);
    expect(refused.pass).toBe(false);
    expect(refused.diagnostics).toHaveLength(1);
    expect(refused.diagnostics[0]).toContain("New import cycle, with 3 imports the record does not hold:\n"
      + "  a.ts\n  -> b.ts\n  -> c.ts\n  -> a.ts\n");
    expect(refused.pruned).toEqual(none);
    expect(auditImportCycles(graph({ a: ["b"], b: ["c"], c: [] }), none)).toEqual({ pass: true, diagnostics: [], pruned: none });
  });

  it("holds a recorded cycle and refuses a file that joins it, without recording its imports", () => {
    const recorded = graph({ a: ["b"], b: ["a"] });
    expect(auditImportCycles(graph({ a: ["b"], b: ["a"] }), recorded)).toEqual({ pass: true, diagnostics: [], pruned: recorded });

    const grown = auditImportCycles(graph({ a: ["b"], b: ["a", "c"], c: ["d"], d: ["a"] }), recorded);
    expect(grown.diagnostics).toHaveLength(1);
    expect(grown.diagnostics[0]).toContain("New import cycle, with 3 imports the record does not hold:\n"
      + "  b.ts\n  -> c.ts\n  -> d.ts\n  -> a.ts\n  -> b.ts\n");
    expect(grown.diagnostics[0]).not.toContain("renamed");
    expect(grown.pruned).toEqual(recorded);
  });

  it("refuses a new import between two files of one recorded cycle, with the loop it makes", () => {
    const recorded = graph({ a: ["b"], b: ["c"], c: ["a"] });
    const added = auditImportCycles(graph({ a: ["b"], b: ["c", "a"], c: ["a"] }), recorded);
    expect(added.diagnostics).toHaveLength(1);
    expect(added.diagnostics[0]).toContain("New import cycle:\n  b.ts\n  -> a.ts\n  -> b.ts\n");
    expect(added.pruned).toEqual(recorded);
  });

  it("refuses an import that joins two recorded cycles, with a loop that crosses both", () => {
    const joined = auditImportCycles(graph({ a: ["b"], b: ["a", "c"], c: ["d"], d: ["c", "b"] }),
      graph({ a: ["b"], b: ["a"], c: ["d"], d: ["c"] }));
    expect(joined.diagnostics).toHaveLength(1);
    expect(joined.diagnostics[0]).toContain("New import cycle, with 2 imports the record does not hold:\n"
      + "  b.ts\n  -> c.ts\n  -> d.ts\n  -> b.ts\n");
  });

  it("asks to lower the record when an import stops looping, and then refuses its return", () => {
    const recorded = graph({ a: ["b", "c"], b: ["a"], c: ["a"], d: ["e"], e: ["d"] });
    const broken = graph({ a: ["b"], b: ["a"], c: ["a"], d: ["e"], e: [] });
    const shrunk = auditImportCycles(broken, recorded);
    expect(shrunk.diagnostics).toEqual(["Recorded imports that no longer loop:\n  a.ts -> c.ts\n  c.ts -> a.ts\n  d.ts -> e.ts\n"
      + `  e.ts -> d.ts\n  Lower the record so they cannot return: ${PRUNE}`]);
    expect(shrunk.pruned).toEqual(graph({ a: ["b"], b: ["a"] }));
    expect(auditImportCycles(broken, shrunk.pruned).pass).toBe(true);
    expect(auditImportCycles(recorded, shrunk.pruned).pass).toBe(false);
  });

  it("asks to lower the record when a file drops one of its looping imports and keeps another", () => {
    const shrunk = auditImportCycles(graph({ a: ["b"], b: ["c"], c: ["a"] }), graph({ a: ["b"], b: ["a", "c"], c: ["a"] }));
    expect(shrunk.diagnostics).toEqual([`Recorded imports that no longer loop:\n  b.ts -> a.ts\n  Lower the record so they cannot return: ${PRUNE}`]);
    expect(shrunk.pruned).toEqual(graph({ a: ["b"], b: ["c"], c: ["a"] }));
  });

  it.each([
    ["one file", { a: ["b"], b: ["new"], new: ["a"] }, { a: ["b"], b: ["old"], old: ["a"] }, "old.ts"],
    ["a whole cycle", { c: ["d"], d: ["c"] }, { a: ["b"], b: ["a"] }, "a.ts, b.ts"],
  ])("names what a rename of %s left behind, and passes once the record has the new paths", (_, modules, before, missing) => {
    const renamed = graph(modules);
    expect(auditImportCycles(renamed, graph(before)).diagnostics[0]).toContain("If files were only renamed, give their new paths in"
      + ` packages/arc-framework/import-cycles.json before any --prune. Recorded but missing: ${missing}`);
    expect(auditImportCycles(renamed, graph(modules)).pass).toBe(true);
  });
});

describe("the record", () => {
  it("accepts files with the files they import, and says why anything else cannot be used", () => {
    expect(parseImportCycleRecord('{"a.ts":["b.ts"]}')).toEqual(new Map([["a.ts", ["b.ts"]]]));
    expect(parseImportCycleRecord("{")).toMatch(/^not JSON/u);
    expect(["[]", "null", '{"a.ts":"b.ts"}', '{"a.ts":[1]}'].map(parseImportCycleRecord))
      .toEqual(Array(4).fill("not a map of files to the files they import"));
  });
});

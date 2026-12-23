/** coverage for the import-cycle audit: what counts as an import, and how each refusal clears */

import { describe, expect, it } from "vitest";

import {
  auditImportCycles,
  cycleGroups,
  importGraph,
  loadedSpecifiers,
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

describe("cycle groups", () => {
  it("finds each set of modules that all reach each other", () => {
    expect(cycleGroups(graph({
      entry: ["d", "a"], a: ["b"], b: ["c"], c: ["a", "leaf"], leaf: [], d: ["e"], e: ["d", "b"],
    }))).toEqual([["a.ts", "b.ts", "c.ts"], ["d.ts", "e.ts"]]);
  });

  it("finds none where modules only share a dependency or import themselves", () => {
    expect(cycleGroups(graph({ top: ["left", "right"], left: ["base"], right: ["base", "right"], base: [] }))).toEqual([]);
  });
});

describe("the audit against its record", () => {
  it("refuses a new cycle with the loop it found, until an import is gone", () => {
    const refused = auditImportCycles(graph({ a: ["b"], b: ["c"], c: ["a"] }), []);
    expect(refused.pass).toBe(false);
    expect(refused.diagnostics).toHaveLength(1);
    expect(refused.diagnostics[0]).toContain("New import cycle of 3 files:\n  a.ts\n  -> b.ts\n  -> c.ts\n  -> a.ts\n");
    expect(refused.pruned).toEqual([]);
    expect(auditImportCycles(graph({ a: ["b"], b: ["c"], c: [] }), [])).toEqual({ pass: true, diagnostics: [], pruned: [] });
  });

  it("holds a recorded cycle and refuses a file that joins it, without recording that file", () => {
    const recorded = [["a.ts", "b.ts"]];
    expect(auditImportCycles(graph({ a: ["b"], b: ["a"] }), recorded)).toEqual({ pass: true, diagnostics: [], pruned: recorded });

    const grown = auditImportCycles(graph({ a: ["b"], b: ["a", "c"], c: ["d"], d: ["a"] }), recorded);
    expect(grown.diagnostics).toHaveLength(1);
    expect(grown.diagnostics[0]).toContain("c.ts and 1 more joined a recorded import cycle:\n"
      + "  c.ts\n  -> d.ts\n  -> a.ts\n  -> b.ts\n  -> c.ts\n");
    expect(grown.diagnostics[0]).not.toContain("renamed");
    expect(grown.pruned).toEqual(recorded);
  });

  it("refuses an import that joins two recorded cycles, with a loop that crosses both", () => {
    const joined = auditImportCycles(graph({ a: ["b"], b: ["a", "c"], c: ["d"], d: ["c", "b"] }), [["a.ts", "b.ts"], ["c.ts", "d.ts"]]);
    expect(joined.diagnostics).toHaveLength(1);
    expect(joined.diagnostics[0]).toContain("  c.ts\n  -> d.ts\n  -> b.ts\n  -> c.ts\n");
  });

  it("asks to lower the record when a cycle shrinks, and then refuses its return", () => {
    const recorded = [["a.ts", "b.ts", "c.ts"], ["d.ts", "e.ts"]];
    const shrunk = auditImportCycles(graph({ a: ["b"], b: ["a"], c: ["a"], d: ["e"], e: [] }), recorded);
    expect(shrunk.diagnostics).toEqual([
      `The recorded import cycle of 3 files from a.ts is smaller now, without c.ts. Lower the record so it cannot grow back: ${PRUNE}`,
      `The recorded import cycle of 2 files from d.ts is smaller now, without d.ts, e.ts. Lower the record so it cannot grow back: ${PRUNE}`,
    ]);
    expect(shrunk.pruned).toEqual([["a.ts", "b.ts"]]);
    expect(auditImportCycles(graph({ a: ["b"], b: ["a"], c: ["a"], d: ["e"], e: [] }), shrunk.pruned).pass).toBe(true);
    expect(auditImportCycles(graph({ a: ["b", "c"], b: ["a"], c: ["a"], d: ["e"], e: [] }), shrunk.pruned).pass).toBe(false);
  });

  it("asks to lower the record when a cycle splits into smaller ones", () => {
    const split = auditImportCycles(graph({ a: ["b"], b: ["a"], c: ["d"], d: ["c"] }), [["a.ts", "b.ts", "c.ts", "d.ts"]]);
    expect(split.diagnostics).toEqual([
      `The recorded import cycle of 4 files from a.ts is smaller now. Lower the record so it cannot grow back: ${PRUNE}`,
    ]);
    expect(split.pruned).toEqual([["a.ts", "b.ts"], ["c.ts", "d.ts"]]);
  });

  it.each([
    ["one file", { a: ["b"], b: ["new"], new: ["a"] }, ["a.ts", "b.ts", "old.ts"], ["a.ts", "b.ts", "new.ts"], "old.ts"],
    ["a whole group", { c: ["d"], d: ["c"] }, ["a.ts", "b.ts"], ["c.ts", "d.ts"], "a.ts, b.ts"],
  ])("names what a rename of %s left behind, and passes once the record has the new paths", (_, modules, before, after, missing) => {
    const renamed = graph(modules);
    expect(auditImportCycles(renamed, [before]).diagnostics[0]).toContain("If files were only renamed, give their new paths in"
      + ` packages/arc-framework/import-cycles.json before any --prune. Recorded but missing: ${missing}`);
    expect(auditImportCycles(renamed, [after]).pass).toBe(true);
  });
});

describe("the record", () => {
  it("accepts groups of paths, and says why anything else cannot be used", () => {
    expect(parseImportCycleRecord('[["a.ts","b.ts"]]')).toEqual([["a.ts", "b.ts"]]);
    expect(parseImportCycleRecord("[")).toMatch(/^not JSON/u);
    expect(parseImportCycleRecord('[["a.ts"]]')).toBe("not a list of groups of two or more file paths");
    expect(parseImportCycleRecord('{"a.ts":["b.ts"]}')).toBe("not a list of groups of two or more file paths");
    expect(parseImportCycleRecord('[["a.ts","b.ts"],["b.ts","c.ts"]]')).toBe("a file is listed twice");
  });
});

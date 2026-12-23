/**
 * import-cycle audit: fails when source modules start importing each other in a loop.
 *
 * modules in a loop load in an order none of them chose, so a value one reads while it loads can still be unset. the
 * audit follows the imports that load code. it leaves out an import or re-export marked `type`, and an `import()`,
 * which loads only when it is called. the record holds the imports that make up the loops that predate the audit. any
 * other import in a loop fails, even one between two files that already loop, and `--prune` only drops imports that no
 * longer loop, so it never admits one.
 *
 * @module
 */

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, posix } from "node:path";

import ts from "typescript";

import { isMainModule } from "../lib/main-module.mjs";
import { resolveRepoRoot } from "./repo-root.js";

/** repository-relative location of the recorded imports */
export const IMPORT_CYCLE_RECORD = "packages/arc-framework/import-cycles.json";

const SOURCE_ROOT = "packages/arc-framework/src";
const PRUNE_COMMAND = "npm run -s lint:import-cycles -- --prune";

/** each module's repository-relative path with the modules it loads */
export type ImportGraph = ReadonlyMap<string, readonly string[]>;

/** audit outcome: what fails, and the record `--prune` would write */
export interface ImportCycleResult {
  pass: boolean;
  diagnostics: string[];
  pruned: ImportGraph;
}

function loadsCode(statement: ts.ImportDeclaration | ts.ExportDeclaration): boolean {
  if (ts.isExportDeclaration(statement)) {
    const names = statement.exportClause;
    return !statement.isTypeOnly && (names === undefined || !ts.isNamedExports(names) || names.elements.length === 0
      || names.elements.some((name) => !name.isTypeOnly));
  }
  const clause = statement.importClause;
  if (clause === undefined) return true;
  if (clause.phaseModifier === ts.SyntaxKind.TypeKeyword) return false;
  const names = clause.namedBindings;
  return clause.name !== undefined || names === undefined || !ts.isNamedImports(names) || names.elements.length === 0
    || names.elements.some((name) => !name.isTypeOnly);
}

/** list the relative specifiers a module loads while it is itself loading */
export function loadedSpecifiers(path: string, text: string): string[] {
  return ts.createSourceFile(path, text, ts.ScriptTarget.Latest).statements.flatMap((statement) =>
    (ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) && statement.moduleSpecifier !== undefined
      && ts.isStringLiteral(statement.moduleSpecifier) && statement.moduleSpecifier.text.startsWith(".") && loadsCode(statement)
      ? [statement.moduleSpecifier.text] : []);
}

/** build the graph of the given modules; a specifier that names none of them, such as a JSON file, adds nothing */
export function importGraph(sources: ReadonlyMap<string, string>): ImportGraph {
  return new Map([...sources].map(([path, text]) => {
    const loaded = loadedSpecifiers(path, text).flatMap((specifier) => {
      const target = posix.join(posix.dirname(path), specifier);
      return [target, target.replace(/\.js$/u, ".ts")].find((candidate) => sources.has(candidate)) ?? [];
    });
    return [path, [...new Set(loaded)]];
  }));
}

/** find the groups of two or more modules that all reach each other, each sorted, in order of their first file */
export function cycleGroups(graph: ImportGraph): string[][] {
  const order = new Map<string, number>();
  const open: string[] = [];
  const groups: string[][] = [];
  const visit = (path: string): number => {
    const own = order.size;
    order.set(path, own);
    let low = own;
    open.push(path);
    for (const next of graph.get(path) ?? []) {
      if (!order.has(next)) low = Math.min(low, visit(next));
      else if (open.includes(next)) low = Math.min(low, order.get(next) ?? low);
    }
    if (low === own) {
      const group = open.splice(open.indexOf(path));
      if (group.length > 1) groups.push(group.sort());
    }
    return low;
  };
  for (const path of graph.keys()) if (!order.has(path)) visit(path);
  return groups.sort(([left = ""], [right = ""]) => (left < right ? -1 : 1));
}

/** keep only the imports between modules of one cycle, so every import kept is part of a loop */
export function loopingImports(graph: ImportGraph): ImportGraph {
  return new Map(cycleGroups(graph).flatMap((group) => group.map((path): [string, string[]] =>
    [path, (graph.get(path) ?? []).filter((next) => group.includes(next)).sort()])).sort(([left], [right]) => (left < right ? -1 : 1)));
}

/** the shortest walk of imports from one module to another, both included */
function walk(graph: ImportGraph, start: string, end: string): string[] {
  const walks = [[start]];
  const seen = new Set([start]);
  for (const taken of walks) {
    if (taken.at(-1) === end) return taken;
    for (const next of graph.get(taken.at(-1) ?? end) ?? []) {
      if (seen.has(next)) continue;
      seen.add(next);
      walks.push([...taken, next]);
    }
  }
  return [];
}

/** list the imports one graph holds and the other lacks */
function importsMissingFrom(other: ImportGraph, graph: ImportGraph): [string, string][] {
  return [...graph].flatMap(([path, targets]) => targets.filter((next) => !other.get(path)?.includes(next))
    .map((next): [string, string] => [path, next]));
}

/** compare the graph's looping imports with the recorded ones */
export function auditImportCycles(graph: ImportGraph, recorded: ImportGraph): ImportCycleResult {
  const looping = loopingImports(graph);
  const moved = [...recorded.keys()].filter((path) => !graph.has(path));
  const diagnostics = cycleGroups(graph).flatMap((group) => {
    const added = importsMissingFrom(recorded, looping).filter(([path]) => group.includes(path));
    const [first] = added;
    return first === undefined ? [] : [[
      `New import cycle${added.length === 1 ? "" : `, with ${added.length} imports the record does not hold`}:`,
      `  ${[first[0], ...walk(looping, first[1], first[0])].join("\n  -> ")}`,
      "  Break it: move what the files share into a module that imports none of them, or mark an import that only brings in"
        + " types `type`.",
      ...moved.length === 0 ? [] : [`  If files were only renamed, give their new paths in ${IMPORT_CYCLE_RECORD} before any`
        + ` --prune. Recorded but missing: ${moved.join(", ")}`],
    ].join("\n")];
  });
  const gone = importsMissingFrom(looping, recorded);
  if (gone.length > 0) diagnostics.push(["Recorded imports that no longer loop:", ...gone.map((pair) => `  ${pair.join(" -> ")}`),
    `  Lower the record so they cannot return: ${PRUNE_COMMAND}`].join("\n"));
  const pruned = new Map([...recorded].map(([path, targets]): [string, string[]] =>
    [path, targets.filter((next) => looping.get(path)?.includes(next))]).filter(([, targets]) => targets.length > 0));
  return { pass: diagnostics.length === 0, diagnostics, pruned };
}

/** parse the recorded imports, or explain why they cannot be used */
export function parseImportCycleRecord(text: string): ImportGraph | string {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return `not JSON (${(error as Error).message})`;
  }
  const isPaths = (paths: unknown): paths is string[] => Array.isArray(paths) && paths.every((path) => typeof path === "string");
  if (typeof value !== "object" || value === null || Array.isArray(value)) return "not a map of files to the files they import";
  const entries = Object.entries(value);
  return entries.every((entry): entry is [string, string[]] => isPaths(entry[1])) ? new Map(entries)
    : "not a map of files to the files they import";
}

/** read every source module under the repository root, keyed by repository-relative path */
export function readSources(root: string): Map<string, string> {
  const listed = readdirSync(join(root, SOURCE_ROOT), { recursive: true, encoding: "utf8" });
  return new Map(listed.map((path) => posix.join(SOURCE_ROOT, path.replaceAll("\\", "/")))
    .filter((path) => /\.(?:ts|mjs)$/u.test(path) && !/\.d\.m?ts$/u.test(path)).sort()
    .map((path) => [path, readFileSync(join(root, path), "utf8")]));
}

function main(): void {
  const root = resolveRepoRoot();
  const parsed = parseImportCycleRecord(readFileSync(join(root, IMPORT_CYCLE_RECORD), "utf8"));
  if (typeof parsed === "string") {
    process.stderr.write(`audit-import-cycles: ${IMPORT_CYCLE_RECORD} is unusable: ${parsed}. Restore it from the base`
      + " branch and rerun.\n");
    process.exit(1);
  }
  const graph = importGraph(readSources(root));
  let recorded = parsed;
  if (process.argv.includes("--prune")) {
    recorded = auditImportCycles(graph, parsed).pruned;
    writeFileSync(join(root, IMPORT_CYCLE_RECORD), `${JSON.stringify(Object.fromEntries(recorded), null, 2)}\n`);
    process.stdout.write(`audit-import-cycles: wrote the pruned record; stage ${IMPORT_CYCLE_RECORD}.\n`);
  }
  const result = auditImportCycles(graph, recorded);
  if (!result.pass) {
    for (const diagnostic of result.diagnostics) process.stderr.write(`${diagnostic}\n`);
    process.exit(1);
  }
  process.stdout.write(`audit-import-cycles: ${graph.size} modules checked; the record holds`
    + ` ${[...recorded.values()].flat().length} looping imports\n`);
}

if (await isMainModule(import.meta, process.argv[1])) {
  main();
}

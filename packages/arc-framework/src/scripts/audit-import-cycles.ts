/**
 * import-cycle audit: fails when source modules start importing each other in a loop.
 *
 * modules in a loop load in an order none of them chose, so a value one reads while it loads can still be unset. the
 * audit follows the imports that load code. it leaves out an import or re-export marked `type`, and an `import()`,
 * which loads only when it is called. the record holds the loops that predate the audit, as groups of files that all
 * reach each other. a group may lose files and never gain one, and `--prune` only drops what no longer loops, so the
 * record never admits a file. an import added between two files of one recorded group goes unreported.
 *
 * @module
 */

import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, posix } from "node:path";

import ts from "typescript";

import { isMainModule } from "../lib/main-module.mjs";
import { resolveRepoRoot } from "./repo-root.js";

/** repository-relative location of the recorded groups */
export const IMPORT_CYCLE_RECORD = "packages/arc-framework/import-cycles.json";

const SOURCE_ROOT = "packages/arc-framework/src";
const PRUNE_COMMAND = "npm run -s lint:import-cycles -- --prune";

/** each module's repository-relative path with the modules it loads */
export type ImportGraph = ReadonlyMap<string, readonly string[]>;

/** audit outcome: what fails, and the groups `--prune` would write */
export interface ImportCycleResult {
  pass: boolean;
  diagnostics: string[];
  pruned: string[][];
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

/** the shortest walk of one or more imports from a module to any target, leaving out the start */
function walkTo(graph: ImportGraph, start: string, targets: readonly string[]): string[] {
  const walks: string[][] = [[]];
  const seen = new Set<string>();
  for (const walk of walks) {
    for (const next of graph.get(walk.at(-1) ?? start) ?? []) {
      if (targets.includes(next)) return [...walk, next];
      if (seen.has(next)) continue;
      seen.add(next);
      walks.push([...walk, next]);
    }
  }
  return [];
}

function describeGrowth(graph: ImportGraph, joined: readonly string[], home: readonly string[], renamed: readonly string[]): string {
  const [first = ""] = joined;
  const out = walkTo(graph, first, home.length === 0 ? [first] : home);
  const loop = out.at(-1) === first ? out : [...out, ...walkTo(graph, out.at(-1) ?? first, [first])];
  const others = joined.length === 1 ? "" : ` and ${joined.length - 1} more`;
  return [
    home.length === 0 ? `New import cycle of ${joined.length} files:` : `${first}${others} joined a recorded import cycle:`,
    `  ${[first, ...loop].join("\n  -> ")}`,
    "  Break it: move what the files share into a module that imports none of them, or mark an import that only brings in"
      + " types `type`.",
    ...renamed.length === 0 ? [] : [`  If a file was only renamed, give its new path in ${IMPORT_CYCLE_RECORD}. Recorded but`
      + ` missing: ${renamed.join(", ")}`],
  ].join("\n");
}

/** compare the graph's cycles with the recorded groups */
export function auditImportCycles(graph: ImportGraph, recorded: readonly (readonly string[])[]): ImportCycleResult {
  const diagnostics: string[] = [];
  const groups = cycleGroups(graph);
  for (const group of groups) {
    const homes = recorded.map((held) => held.filter((path) => group.includes(path)));
    const home = homes.reduce((largest, held) => (held.length > largest.length ? held : largest), []);
    const joined = group.filter((path) => !home.includes(path));
    const missing = recorded[homes.indexOf(home)]?.filter((path) => !graph.has(path)) ?? [];
    if (joined.length > 0) diagnostics.push(describeGrowth(graph, joined, home, missing));
  }
  const pruned = recorded.flatMap((held) => {
    const kept = groups.map((group) => held.filter((path) => group.includes(path))).filter((paths) => paths.length > 1);
    if (kept.length !== 1 || kept[0]?.length !== held.length) {
      const gone = held.filter((path) => !kept.flat().includes(path));
      diagnostics.push(`The recorded import cycle of ${held.length} files from ${held[0]} is smaller now`
        + `${gone.length === 0 ? "" : `, without ${gone.join(", ")}`}. Lower the record so it cannot grow back: ${PRUNE_COMMAND}`);
    }
    return kept;
  });
  return { pass: diagnostics.length === 0, diagnostics, pruned };
}

/** parse the recorded groups, or explain why they cannot be used */
export function parseImportCycleRecord(text: string): string[][] | string {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return `not JSON (${(error as Error).message})`;
  }
  const isGroup = (group: unknown): group is string[] =>
    Array.isArray(group) && group.length > 1 && group.every((path) => typeof path === "string");
  if (!Array.isArray(value) || !value.every(isGroup)) return "not a list of groups of two or more file paths";
  const paths = value.flat();
  return new Set(paths).size === paths.length ? value : "a file is listed twice";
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
    writeFileSync(join(root, IMPORT_CYCLE_RECORD), `${JSON.stringify(recorded, null, 2)}\n`);
    process.stdout.write(`audit-import-cycles: wrote the pruned record; stage ${IMPORT_CYCLE_RECORD}.\n`);
  }
  const result = auditImportCycles(graph, recorded);
  if (!result.pass) {
    for (const diagnostic of result.diagnostics) process.stderr.write(`${diagnostic}\n`);
    process.exit(1);
  }
  process.stdout.write(`audit-import-cycles: ${graph.size} modules checked; ${recorded.length} recorded cycles hold`
    + ` ${recorded.flat().length} files\n`);
}

if (await isMainModule(import.meta, process.argv[1])) {
  main();
}

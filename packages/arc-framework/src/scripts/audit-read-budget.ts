/**
 * Read-budget audit: fails when a file a session must read whole grows past what one harness read returns.
 *
 * It measures the fixed session-start files read whole and every tracked workflow and method. The record holds the
 * budget, a setting because harness read limits differ, and each file already over it with the size it may not
 * exceed. The default of 39,000 bytes follows Codex, which returns about 10,000 tokens of one command's output, at
 * the 3.9 bytes a token the rule files measure. The record, paths and sizes all come from the index Git is pointed at,
 * which the check runner sets to the exact tree it checks. The audit reports and never trims; `--prune` only lowers or drops
 * recorded entries, so the record never admits a file or a growth.
 *
 * @module
 */

import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { join, posix } from "node:path";

import { resolveArcPath } from "../lib/layout/index.js";
import { arcContextEntries } from "../lib/load-set/projection.js";
import { isMainModule } from "../lib/main-module.mjs";
import { resolveRepoRoot } from "./repo-root.js";

/** Repository-relative location of the budget record. */
export const READ_BUDGET_RECORD = "packages/arc-framework/read-budget.json";

const PRUNE_COMMAND = "npm run -s lint:arc:read-budget -- --prune";

/** The budget setting and each file already over it, with the size that file may not exceed. */
export interface ReadBudgetRecord {
  budgetBytes: number;
  overBudget: Record<string, number>;
}

/** Audit outcome: what fails, and the record `--prune` would write. */
export interface ReadBudgetResult {
  pass: boolean;
  diagnostics: string[];
  pruned: ReadBudgetRecord;
}

/** The measured paths: the session-start files read whole, then the tracked workflows and methods. */
export function readBudgetPaths(trackedProcedures: readonly string[]): string[] {
  const fixed = arcContextEntries().filter((entry) => entry.readMode.kind === "full").map((entry) => entry.path);
  return [...new Set([...fixed, ...trackedProcedures])];
}

/** Compare measured sizes, keyed by repository-relative path, with the record. */
export function auditReadBudget(sizes: ReadonlyMap<string, number>, record: ReadBudgetRecord): ReadBudgetResult {
  const budget = record.budgetBytes;
  const diagnostics: string[] = [];
  const kept: Record<string, number> = {};
  for (const [path, bytes] of [...sizes].sort(([left], [right]) => left.localeCompare(right))) {
    if (bytes <= budget) continue;
    const recorded = record.overBudget[path];
    if (recorded === undefined) {
      diagnostics.push(`${path}: ${bytes} bytes, ${bytes - budget} over the ${budget}-byte read budget, so a session`
        + ` reading it whole gets it cut. Split or trim it to ${budget} bytes or less.`);
      continue;
    }
    if (bytes > recorded) {
      diagnostics.push(`${path}: ${bytes} bytes, ${bytes - recorded} more than its recorded ${recorded}; a file over`
        + ` the ${budget}-byte read budget may not grow. Trim it back to ${recorded} bytes or less.`);
    }
    kept[path] = Math.min(recorded, bytes);
  }
  for (const [path, recorded] of Object.entries(record.overBudget).sort(([left], [right]) => left.localeCompare(right))) {
    const bytes = sizes.get(path);
    if (bytes === undefined) {
      diagnostics.push(`${path}: recorded at ${recorded} bytes but no longer measured. Drop it: ${PRUNE_COMMAND}`);
    } else if (bytes <= budget) {
      diagnostics.push(`${path}: ${bytes} bytes, now within the ${budget}-byte read budget. Drop it from the record so`
        + ` it cannot grow back: ${PRUNE_COMMAND}`);
    }
  }
  return { pass: diagnostics.length === 0, diagnostics, pruned: { budgetBytes: budget, overBudget: kept } };
}

/** Parse the record, or explain why it cannot be used. */
export function parseReadBudgetRecord(text: string): ReadBudgetRecord | string {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return `not JSON (${(error as Error).message})`;
  }
  if (typeof value !== "object" || value === null) return "not an object";
  const { budgetBytes, overBudget } = value as Partial<Record<keyof ReadBudgetRecord, unknown>>;
  if (typeof budgetBytes !== "number" || !Number.isInteger(budgetBytes) || budgetBytes <= 0) {
    return "budgetBytes must be a positive integer";
  }
  if (typeof overBudget !== "object" || overBudget === null) return "overBudget must map paths to byte counts";
  const held: Record<string, number> = {};
  for (const [path, bytes] of Object.entries(overBudget)) {
    if (typeof bytes !== "number" || !Number.isInteger(bytes) || bytes <= 0) {
      return "each overBudget size must be a positive integer";
    }
    held[path] = bytes;
  }
  return { budgetBytes, overBudget: held };
}

/**
 * Measure the indexed content the audit covers: each path's blob size in the index `env` points Git at, so a check
 * run measures exactly the tree it checks rather than the worktree or the repository's own index.
 */
export function measureIndexedSizes(root: string, env: NodeJS.ProcessEnv = process.env): Map<string, number> {
  const roots = (["workflows", "methods"] as const).map((family) => resolveArcPath({ kind: "procedure-root", family }));
  const fixed = readBudgetPaths([]);
  const listed = execFileSync("git", ["ls-files", "-s", "-z", "--", ...fixed, ...roots], { cwd: root, env, encoding: "utf8" });
  const objects = new Map<string, string>();
  for (const line of listed.split("\0")) {
    const tab = line.indexOf("\t");
    if (tab < 0) continue;
    objects.set(line.slice(tab + 1), line.slice(0, tab).split(" ")[1] ?? "");
  }
  const procedures = [...objects.keys()].filter((path) => !fixed.includes(path) && path.endsWith(".md")
    && posix.basename(path) !== "README.md");
  const paths = readBudgetPaths(procedures).filter((path) => objects.has(path));
  if (paths.length === 0) return new Map();
  const input = `${paths.map((path) => objects.get(path)).join("\n")}\n`;
  const sizes = execFileSync("git", ["cat-file", "--batch-check=%(objectsize)"], { cwd: root, env, encoding: "utf8", input })
    .trim().split("\n");
  return new Map(paths.map((path, index) => [path, Number(sizes[index])]));
}

/** Read the record from the index `env` points Git at, or explain why it cannot be used. */
export function readIndexedRecord(root: string, env: NodeJS.ProcessEnv = process.env): ReadBudgetRecord | string {
  const listed = execFileSync("git", ["ls-files", "-s", "-z", "--", READ_BUDGET_RECORD], { cwd: root, env, encoding: "utf8" });
  const object = listed.split("\0")[0]?.split(" ")[1];
  if (object === undefined) return "not in the index";
  return parseReadBudgetRecord(execFileSync("git", ["cat-file", "blob", object], { cwd: root, env, encoding: "utf8" }));
}

/** Audit the checked tree: the record and every measured file read from the same index. */
export function auditCheckedTree(root: string, env: NodeJS.ProcessEnv = process.env): ReadBudgetResult | string {
  const record = readIndexedRecord(root, env);
  return typeof record === "string" ? record : auditReadBudget(measureIndexedSizes(root, env), record);
}

function serialize(record: ReadBudgetRecord): string {
  const overBudget = Object.fromEntries(Object.entries(record.overBudget).sort(([left], [right]) => left.localeCompare(right)));
  return `${JSON.stringify({ budgetBytes: record.budgetBytes, overBudget }, null, 2)}\n`;
}

function main(): void {
  const root = resolveRepoRoot();
  const parsed = readIndexedRecord(root);
  if (typeof parsed === "string") {
    process.stderr.write(`audit-read-budget: ${READ_BUDGET_RECORD} is unusable: ${parsed}. Restore it from the base`
      + " branch, stage it and rerun.\n");
    process.exit(1);
  }
  const sizes = measureIndexedSizes(root);
  let record = parsed;
  if (process.argv.includes("--prune")) {
    record = auditReadBudget(sizes, parsed).pruned;
    writeFileSync(join(root, READ_BUDGET_RECORD), serialize(record));
    process.stdout.write(`audit-read-budget: wrote the pruned record; stage ${READ_BUDGET_RECORD}.\n`);
  }
  const result = auditReadBudget(sizes, record);
  if (!result.pass) {
    for (const diagnostic of result.diagnostics) process.stderr.write(`${diagnostic}\n`);
    process.exit(1);
  }
  const held = Object.entries(record.overBudget).map(([path, bytes]) => `${posix.basename(path)} (${bytes})`);
  process.stdout.write(`audit-read-budget: ${sizes.size} files checked against the ${record.budgetBytes}-byte read`
    + ` budget${held.length === 0 ? "" : `; ${held.length} over it, held at their recorded size: ${held.join(", ")}`}\n`);
}

if (await isMainModule(import.meta, process.argv[1])) {
  main();
}

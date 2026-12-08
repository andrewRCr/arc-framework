/**
 * Read-budget audit: fails when a file a session must read whole grows past what one harness read returns.
 *
 * It measures the fixed session-start files read whole and every tracked workflow and method. The record holds the
 * budget, a setting because harness read limits differ, and each file already over it with the size it may not
 * exceed. The default of 39,000 bytes follows Codex, which returns about 10,000 tokens of one command's output, at
 * the 3.9 bytes a token the rule files measure. The audit reports and never trims; `--prune` only lowers or drops
 * recorded entries, so the record never admits a file or a growth.
 *
 * @module
 */

import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, statSync, writeFileSync } from "node:fs";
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
    if (typeof bytes !== "number" || !Number.isInteger(bytes) || bytes <= budgetBytes) {
      return `each overBudget size must be an integer above budgetBytes (${budgetBytes})`;
    }
    held[path] = bytes;
  }
  return { budgetBytes, overBudget: held };
}

function trackedProcedures(root: string): string[] {
  const roots = (["workflows", "methods"] as const).map((family) => resolveArcPath({ kind: "procedure-root", family }));
  const listed = execFileSync("git", ["ls-files", "-z", "--", ...roots], { cwd: root, encoding: "utf8" });
  return listed.split("\0").filter((path) => path.endsWith(".md") && posix.basename(path) !== "README.md");
}

function measure(root: string, paths: readonly string[]): Map<string, number> {
  const sizes = new Map<string, number>();
  for (const path of paths) {
    const absolute = join(root, path);
    if (existsSync(absolute)) sizes.set(path, statSync(absolute).size);
  }
  return sizes;
}

function serialize(record: ReadBudgetRecord): string {
  const overBudget = Object.fromEntries(Object.entries(record.overBudget).sort(([left], [right]) => left.localeCompare(right)));
  return `${JSON.stringify({ budgetBytes: record.budgetBytes, overBudget }, null, 2)}\n`;
}

function main(): void {
  const root = resolveRepoRoot();
  const recordPath = join(root, READ_BUDGET_RECORD);
  const parsed = existsSync(recordPath) ? parseReadBudgetRecord(readFileSync(recordPath, "utf8")) : "missing";
  if (typeof parsed === "string") {
    process.stderr.write(`audit-read-budget: ${READ_BUDGET_RECORD} is unusable: ${parsed}. Restore it from the base`
      + " branch and rerun.\n");
    process.exit(1);
  }
  const sizes = measure(root, readBudgetPaths(trackedProcedures(root)));
  let record = parsed;
  if (process.argv.includes("--prune")) {
    record = auditReadBudget(sizes, parsed).pruned;
    writeFileSync(recordPath, serialize(record));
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

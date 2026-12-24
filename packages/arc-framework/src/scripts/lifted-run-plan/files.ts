/** build each planned file's cases and suite hooks from a lift-off collection and the file's own source */

import { z } from "zod";
import { effectiveTimeLimit, type TimeLimitLift, type TimeLimitTable } from "../../lib/test-cost/time-limit.js";
import type { DerivationPlatform } from "../../lib/time-limit-derivation/artifacts.js";
import { liftedMs, type CaseOccurrence, type HookBudget, type PlanFile } from "./packing.js";
import type { SelectedCase } from "./selection.js";
import { PROJECT_HOOKS, readFileSource, type SuiteHookSource } from "./sources.js";

const collectionSchema = z.object({
  rows: z.array(z.object({
    project: z.string(), file: z.string(), name: z.string(), timeout: z.number().int().positive().nullable(),
  })),
  moduleErrors: z.array(z.object({ project: z.string(), file: z.string(), errors: z.array(z.string()) })),
});
const tableSchema = z.object({ classes: z.record(z.string(), z.number()), factors: z.record(z.string(), z.number()) });
const processPlatforms = { Windows: "win32", macOS: "darwin", Linux: "linux" } as const;
// Windows gives a nested run three times its limit, as `nestedRunLimit` does
const windowsNestedFactor = 3;

/** a case collected with the lift off, named as a report row names it, with its own limit */
export interface CollectedCase {
  readonly project: string;
  readonly file: string;
  readonly fullName: string;
  readonly timeoutMs: number | null;
}

/** the cases a Vitest collection holds, and the files it could not collect */
export interface Collection {
  readonly cases: readonly CollectedCase[];
  readonly failedFiles: ReadonlyMap<string, readonly string[]>;
}

/** a selected case with the limit its budget lifts and where that limit was read */
export type BudgetedCase = SelectedCase & {
  readonly limitMs: number;
  readonly budgetMs: number;
  readonly estimated: boolean;
  /** the collected limit on the platform, for a case whose budget comes from its stop's error */
  readonly collectedMs?: number;
};

/** what every planned file of one platform is read against */
export interface PlanInputs {
  readonly packageRoot: string;
  readonly platform: DerivationPlatform;
  readonly table: TimeLimitTable;
  readonly lift: TimeLimitLift;
  readonly collection: Collection;
}

/** read a collection as the case-limit collector writes it */
export function readCollection(text: string): Collection {
  const { rows, moduleErrors } = collectionSchema.parse(JSON.parse(text) as unknown);
  // the collector joins a case's titles with " > " as Vitest's reported full name does; a report row joins them with a space
  const cases = rows.map(row => ({ project: row.project, file: row.file, fullName: row.name.split(" > ").join(" "),
    timeoutMs: row.timeout }));
  return { cases, failedFiles: new Map(moduleErrors.map(({ file, errors }) => [file, errors])) };
}

/** read the class table the class function reads */
export function readTable(text: string): TimeLimitTable {
  return tableSchema.parse(JSON.parse(text) as unknown);
}

function hookBudget(hook: SuiteHookSource, hookClass: string, inputs: PlanInputs): HookBudget {
  const where = `${hook.kind} at ${hook.file}:${hook.line}`;
  if (hook.unreadLimit !== undefined) {
    throw new Error(`Cannot read the limit class of ${where} from its last argument (${hook.unreadLimit}). Name the hook's class through timeLimit and plan again.`);
  }
  if (hook.nested) throw new Error(`${where} goes through a nested-run limit, which the hook rule does not budget. Settle its budget and plan again.`);
  const limitClass = hook.limitClass ?? hookClass;
  const budgetMs = effectiveTimeLimit(inputs.table, limitClass, processPlatforms[inputs.platform], inputs.lift);
  return { kind: hook.kind, source: hook.file, line: hook.line, limitClass, budgetMs };
}

function collectedLimit(row: CollectedCase, factor: number): number {
  if (row.timeoutMs === null) throw new Error(`The collection holds no limit for "${row.fullName}" in ${row.file}. Collect the file again and plan again.`);
  return row.timeoutMs * factor;
}

function budgeted(selected: SelectedCase, rows: readonly CollectedCase[], factor: number, capMs: number): BudgetedCase {
  const collected = rows.find(row => row.fullName === selected.fullName);
  const collectedMs = collected === undefined ? undefined : collectedLimit(collected, factor);
  if (selected.namedLimitMs !== undefined) {
    return { ...selected, limitMs: selected.namedLimitMs, budgetMs: liftedMs(selected.namedLimitMs, capMs), estimated: false,
      ...collectedMs === undefined ? {} : { collectedMs } };
  }
  if (collectedMs === undefined) {
    throw new Error(`Cannot read the limit of ${selected.platform} "${selected.fullName}" in ${selected.file}: no stop names it and the collection holds no case of that name.`);
  }
  return { ...selected, limitMs: collectedMs, budgetMs: liftedMs(collectedMs, capMs), estimated: true };
}

/**
 * read one file's selected cases' limits, every case its job's pattern could match and its suite hooks: those its own
 * source registers and those its project's setup files register
 * @param selected - the file's selected cases on the input's platform
 */
export function planFile(file: string, selected: readonly SelectedCase[], inputs: PlanInputs):
{ file: PlanFile; cases: BudgetedCase[] } {
  const rows = inputs.collection.cases.filter(row => row.file === file);
  const project = rows[0]?.project;
  const projectHooks = project === undefined ? undefined : PROJECT_HOOKS[project];
  if (project === undefined || projectHooks === undefined) {
    throw new Error(`The collection holds no case of ${file} in a known project. Collect the file and plan again.`);
  }
  const source = readFileSource(inputs.packageRoot, file);
  const factor = inputs.platform === "Windows" && source.usesNestedRunLimit ? windowsNestedFactor : 1;
  const cases = selected.map(item => budgeted(item, rows, factor, inputs.lift.cap));
  const named = new Map(cases.flatMap(item => item.estimated ? [] : [[item.fullName, item.limitMs] as const]));
  const occurrences: CaseOccurrence[] = rows.map(row => {
    const limitMs = named.get(row.fullName);
    return limitMs === undefined ? { fullName: row.fullName, limitMs: collectedLimit(row, factor), estimated: true }
      : { fullName: row.fullName, limitMs, estimated: false };
  });
  // a stop can name a case the Linux collection does not define, and it still runs
  for (const [fullName, limitMs] of named) {
    if (!rows.some(row => row.fullName === fullName)) occurrences.push({ fullName, limitMs, estimated: false });
  }
  const setupHooks = projectHooks.setupFiles.flatMap(setup => readFileSource(inputs.packageRoot, setup).hooks);
  const hooks = [...source.hooks, ...setupHooks].map(hook => hookBudget(hook, projectHooks.hookClass, inputs));
  const order = [...new Set(occurrences.map(item => item.fullName))];
  const names = new Set(cases.map(item => item.fullName));
  return { file: { file, project, selected: order.filter(name => names.has(name)), occurrences, hooks }, cases };
}

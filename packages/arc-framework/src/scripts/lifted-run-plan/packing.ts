/** pack one platform's lifted cases and suite hooks into jobs that each fit the planned share */

import { TIME_LIMIT_LIFT_MULTIPLIER } from "../../lib/test-cost/time-limit.js";
import type { DerivationPlatform } from "../../lib/time-limit-derivation/artifacts.js";

/** one case of a file with the limit its budget lifts */
export interface CaseOccurrence {
  readonly fullName: string;
  readonly limitMs: number;
  /** whether the limit was read from a collection rather than from the limit a stop's first error names */
  readonly estimated: boolean;
}

/** a suite hook a job runs for one of its files, at its capped lifted limit */
export interface HookBudget {
  readonly kind: string;
  /** the package-relative file whose source registers it: the test file or one of its project's setup files */
  readonly source: string;
  readonly line: number;
  readonly limitClass: string;
  readonly budgetMs: number;
}

/** a file the plan runs: its selected names in definition order, every case it holds and its suite hooks */
export interface PlanFile {
  readonly file: string;
  readonly project: string;
  readonly selected: readonly string[];
  readonly occurrences: readonly CaseOccurrence[];
  readonly hooks: readonly HookBudget[];
}

/** a case a job's name pattern matches, with its budget and whether its file selected it */
export type JobCase = CaseOccurrence & { readonly budgetMs: number; readonly selected: boolean };

/** a file's part of a job */
export interface JobFile {
  readonly file: string;
  readonly project: string;
  readonly names: readonly string[];
  readonly cases: readonly JobCase[];
  readonly hooks: readonly HookBudget[];
  readonly casesMs: number;
  readonly hooksMs: number;
}

/** a planned job: its files, the full names its one pattern selects, and its budget */
export interface PlannedJob {
  readonly platform: DerivationPlatform;
  readonly job: number;
  readonly files: readonly JobFile[];
  readonly names: readonly string[];
  readonly namePattern: string;
  readonly setupMs: number;
  readonly casesMs: number;
  readonly hooksMs: number;
  readonly totalMs: number;
}

/** the setup a platform's jobs allow, the planned share of each job and the lift cap */
export interface PackingLimits {
  readonly setupMs: number;
  readonly shareMs: number;
  readonly capMs: number;
}

interface Piece {
  readonly file: PlanFile;
  readonly names: readonly string[];
}

type JobBudget = Omit<PlannedJob, "platform" | "job">;

/** a limit's capped lifted value, as the class function gives it under the lift */
export function liftedMs(limitMs: number, capMs: number): number {
  return Math.min(limitMs * TIME_LIMIT_LIFT_MULTIPLIER, capMs);
}

// Vitest compiles the pattern without flags, so escape every character special outside a character class
function escapeName(name: string): string {
  return name.replace(/[.*+?^${}()|[\]\\/]/gu, "\\$&");
}

/** one name pattern that matches exactly the given full names and nothing longer or shorter */
export function namePattern(names: readonly string[]): string {
  return `^(?:${names.map(escapeName).join("|")})$`;
}

function sum<T>(items: readonly T[], value: (item: T) => number): number {
  return items.reduce((total, item) => total + value(item), 0);
}

function budgetOf(pieces: readonly Piece[], limits: PackingLimits): JobBudget {
  const names = [...new Set(pieces.flatMap(piece => piece.names))];
  const source = namePattern(names);
  const pattern = new RegExp(source);
  const files = pieces.map(({ file, names: own }): JobFile => {
    const selected = new Set(own);
    // the pattern applies to every file of the job, so a case another file's name matches runs here too
    const cases = file.occurrences.filter(occurrence => pattern.test(occurrence.fullName)).map(occurrence => ({
      ...occurrence, budgetMs: liftedMs(occurrence.limitMs, limits.capMs), selected: selected.has(occurrence.fullName),
    }));
    return { file: file.file, project: file.project, names: own, cases, hooks: file.hooks,
      casesMs: sum(cases, item => item.budgetMs), hooksMs: sum(file.hooks, hook => hook.budgetMs) };
  });
  const casesMs = sum(files, file => file.casesMs);
  const hooksMs = sum(files, file => file.hooksMs);
  return { files, names, namePattern: source, setupMs: limits.setupMs, casesMs, hooksMs,
    totalMs: limits.setupMs + casesMs + hooksMs };
}

function fits(pieces: readonly Piece[], limits: PackingLimits): boolean {
  return budgetOf(pieces, limits).totalMs <= limits.shareMs;
}

function inOrder(file: PlanFile, names: ReadonlySet<string>): string[] {
  return file.selected.filter(name => names.has(name));
}

// a file too large for one job splits by case, largest first, into the fewest pieces that each fit a job alone
function split(file: PlanFile, limits: PackingLimits): Piece[] {
  const own = (name: string): number => budgetOf([{ file, names: [name] }], limits).casesMs;
  const groups: Set<string>[] = [];
  for (const name of [...file.selected].sort((left, right) => own(right) - own(left))) {
    const group = groups.find(names => fits([{ file, names: inOrder(file, new Set([...names, name])) }], limits));
    if (group !== undefined) {
      group.add(name);
      continue;
    }
    if (!fits([{ file, names: [name] }], limits)) {
      throw new Error(`Case "${name}" in ${file.file} does not fit one job with its setup and the file's suite hooks. Raise the planned share or lower the lift cap and plan again.`);
    }
    groups.push(new Set([name]));
  }
  return groups.map(names => ({ file, names: inOrder(file, names) }));
}

/**
 * place a platform's files into jobs, largest first, each job's setup, case and hook budgets within the planned share;
 * a file that fits no job alone is split by case, and each part counts the file's hooks
 */
export function packPlatform(platform: DerivationPlatform, files: readonly PlanFile[], limits: PackingLimits): PlannedJob[] {
  const size = (piece: Piece): number => budgetOf([piece], limits).totalMs;
  const pieces = files.flatMap(file => {
    const whole = { file, names: file.selected };
    return fits([whole], limits) ? [whole] : split(file, limits);
  }).sort((left, right) => size(right) - size(left) || left.file.file.localeCompare(right.file.file));
  const jobs: Piece[][] = [];
  for (const piece of pieces) {
    // two parts of one file never share a job, since its hooks would then count twice
    const job = jobs.find(placed => placed.every(other => other.file.file !== piece.file.file)
      && fits([...placed, piece], limits));
    if (job === undefined) jobs.push([piece]);
    else job.push(piece);
  }
  return jobs.map((pieces, index) => ({ platform, job: index + 1, ...budgetOf(pieces, limits) }));
}

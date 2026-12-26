/** print what the time-limit derivation reads from the nights and named full-portability runs, writing nothing */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isMainModule } from "../lib/main-module.mjs";
import { KNOWN_FAILURES_FILE, readKnownFailures } from "../lib/portability-known-failures.js";
import type { NamedDerivationRun, RunWindow } from "../lib/time-limit-derivation/runs.js";
import { describeReading, readDerivation } from "../lib/time-limit-derivation/reading.js";

const usage = "Usage: npm run -s time-limits:derive -- [--nights <n>] [--run <run-id>]... [--lifted <run-id>] [--locating-run <run-id>]\n"
  + "Pass --nights, --run, or --lifted. --locating-run must name a run read.";
const knownFailuresPath = fileURLToPath(new URL(`../../${KNOWN_FAILURES_FILE}`, import.meta.url));

const runId = /^[1-9]\d*$/u;

function validSingleOption(option: string, value: string): boolean {
  if (option === "--nights") return /^\d+$/u.test(value);
  return (option === "--lifted" || option === "--locating-run") && runId.test(value);
}

/** parse the run window requested by the command line */
export function parseWindow(args: readonly string[]): RunWindow | undefined {
  const single = new Map<string, string>();
  const namedRuns: NamedDerivationRun[] = [];
  for (let index = 0; index < args.length; index += 2) {
    const option = args[index];
    const value = args[index + 1] ?? "";
    if (option === "--run") {
      if (!runId.test(value)) return undefined;
      namedRuns.push({ id: value, kind: "dispatch" });
      continue;
    }
    if (option === undefined || single.has(option) || !validSingleOption(option, value)) return undefined;
    single.set(option, value);
    if (option === "--lifted") namedRuns.push({ id: value, kind: "lifted" });
  }
  const nights = single.get("--nights");
  if (nights === undefined && namedRuns.length === 0) return undefined;
  const locatingRunId = single.get("--locating-run");
  return { nights: Number(nights ?? 0), namedRuns, ...(locatingRunId === undefined ? {} : { locatingRunId }) };
}

function main(args: readonly string[]): number {
  const window = parseWindow(args);
  if (window === undefined) {
    process.stderr.write(`${usage}\n`);
    return 1;
  }
  try {
    const list = readKnownFailures(readFileSync(knownFailuresPath, "utf8"));
    if (!list.ok) throw new Error(`Cannot read ${KNOWN_FAILURES_FILE}: ${list.problems.join("; ")}. Repair the list and retry.`);
    process.stdout.write(`${describeReading(readDerivation(window, list.entries))}\n`);
    return 0;
  } catch (error) {
    process.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
}

if (await isMainModule(import.meta, process.argv[1])) process.exitCode = main(process.argv.slice(2));

/** print what the time-limit derivation reads from the nights and named full-portability runs, writing nothing */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { isMainModule } from "../lib/main-module.mjs";
import { KNOWN_FAILURES_FILE, readKnownFailures } from "../lib/portability-known-failures.js";
import type { RunWindow } from "../lib/time-limit-derivation/runs.js";
import { describeReading, readDerivation } from "../lib/time-limit-derivation/reading.js";

const usage = "Usage: npm run -s time-limits:derive -- [--nights <n>] [--run <run-id>]...\n"
  + "Pass --nights, one or more --run, or both.";
const knownFailuresPath = fileURLToPath(new URL(`../../${KNOWN_FAILURES_FILE}`, import.meta.url));

function parseWindow(args: readonly string[]): RunWindow | undefined {
  let nights: number | undefined;
  const namedRunIds: string[] = [];
  for (let index = 0; index < args.length; index += 2) {
    const option = args[index];
    const value = args[index + 1] ?? "";
    if (option === "--nights" && nights === undefined && /^\d+$/u.test(value)) nights = Number(value);
    else if (option === "--run" && /^[1-9]\d*$/u.test(value)) namedRunIds.push(value);
    else return undefined;
  }
  return nights === undefined && namedRunIds.length === 0 ? undefined : { nights: nights ?? 0, namedRunIds };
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

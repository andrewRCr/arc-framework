/** read, apply or replay a time-limit derivation from full-portability runs */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { configDefaults } from "vitest/config";
import { isMainModule } from "../lib/main-module.mjs";
import { deriveAndWrite, deriveLists, readCheckoutKnownFailures, type DerivationPorts, type WriteOptions } from "../lib/time-limit-derivation/derive.js";
import { githubDerivationPort } from "../lib/time-limit-derivation/github.js";
import { canonicalJson, listingLines, type DerivationLists } from "../lib/time-limit-derivation/output-lists.js";
import type { NamedDerivationRun, RunWindow } from "../lib/time-limit-derivation/runs.js";
import { describeReading, readDerivation } from "../lib/time-limit-derivation/reading.js";
import { replayDerivation, type ReplayResult } from "../lib/time-limit-derivation/replay.js";
import { gitSourceChanges } from "../lib/time-limit-derivation/source-changes.js";
import { gitSourceTree, packageSourceFiles } from "../lib/time-limit-derivation/source-tree.js";
import { readTableFile } from "../lib/time-limit-derivation/table-file.js";
import { packageSourcePort } from "../lib/time-limit-derivation/test-sources.js";

const usage = "Usage: npm run -s time-limits:derive -- [--nights <n> | --write [--first] | --lists] [--run <run-id>]... [--lifted <run-id> [--lift-cap <ms>]] [--locating-run <run-id>]\n"
  + "       npm run -s time-limits:derive -- --replay <table file>\n"
  + "Without --write or --lists, pass --nights, --run, or --lifted. --lists prints --write's lists and writes nothing.\n"
  + "--locating-run must name a run read.";

const runId = /^[1-9]\d*$/u;

function validSingleOption(option: string, value: string): boolean {
  if (option === "--nights") return /^\d+$/u.test(value);
  if (option === "--lift-cap") return runId.test(value) && Number.isSafeInteger(Number(value));
  return (option === "--lifted" || option === "--locating-run") && runId.test(value);
}

type ParseMode = "read" | "write" | "lists";

const modeSwitches: Readonly<Record<ParseMode, readonly string[]>> = {
  read: [], write: ["--write", "--first"], lists: ["--lists"],
};

function parseOptions(args: readonly string[], mode: ParseMode = "read"): WriteOptions | undefined {
  const single = new Map<string, string>();
  const namedRuns: NamedDerivationRun[] = [];
  const switches = new Set<string>();
  for (let index = 0; index < args.length;) {
    const option = args[index++];
    if (option === "--write" || option === "--first" || option === "--lists") {
      if (!modeSwitches[mode].includes(option) || switches.has(option)) return undefined;
      switches.add(option);
      continue;
    }
    const value = args[index++] ?? "";
    if (option === "--run") {
      if (!runId.test(value)) return undefined;
      namedRuns.push({ id: value, kind: "dispatch" });
      continue;
    }
    if (option === undefined || single.has(option) || !validSingleOption(option, value)) return undefined;
    single.set(option, value);
    if (option === "--lifted") namedRuns.push({ id: value, kind: "lifted" });
  }
  return runOptions(single, namedRuns, switches.has("--first"));
}

function runOptions(single: ReadonlyMap<string, string>, namedRuns: readonly NamedDerivationRun[], first: boolean):
  WriteOptions | undefined {
  const liftCap = single.get("--lift-cap");
  if (liftCap !== undefined && !single.has("--lifted")) return undefined;
  const nights = single.get("--nights");
  const locatingRunId = single.get("--locating-run");
  return { namedRuns, ...first ? { first: true } : {},
    ...liftCap === undefined ? {} : { liftCapMs: Number(liftCap) },
    ...nights === undefined ? {} : { nights: Number(nights) },
    ...locatingRunId === undefined ? {} : { locatingRunId } };
}

/** parse the run window requested in reading mode */
export function parseWindow(args: readonly string[]): RunWindow | undefined {
  const options = parseOptions(args);
  if (options === undefined || (options.nights === undefined && options.namedRuns?.length === 0)) return undefined;
  return { ...options, nights: options.nights ?? 0 };
}

/** the reading, write and replay operations and the command's two output streams */
export interface DerivationCommand {
  read(window: RunWindow): ReturnType<typeof readDerivation>;
  write(options: WriteOptions): ReturnType<typeof deriveAndWrite>;
  lists(options: WriteOptions): ReturnType<typeof deriveLists>;
  replay(file: string): ReplayResult;
  stdout(text: string): void;
  stderr(text: string): void;
}

function usageError(command: DerivationCommand): number {
  command.stderr(`${usage}\n`);
  return 1;
}

function listOutcome<T extends { readonly lists: Readonly<DerivationLists> }>(
  perform: () => T, command: DerivationCommand,
): T {
  let result: T;
  try {
    result = perform();
  } catch (error) {
    command.stdout(`${listingLines({}).join("\n")}\n`);
    throw error;
  }
  command.stdout(`${listingLines(result.lists).join("\n")}\n`);
  return result;
}

function runWrite(args: readonly string[], command: DerivationCommand): number {
  const options = parseOptions(args, "write");
  if (options === undefined) return usageError(command);
  const result = listOutcome(() => command.write(options), command);
  if (result.status === "unchanged") {
    command.stdout(`${canonicalJson({ category: "runs and attempts read", runs: result.runsRead })}\n`);
  }
  if (result.status !== "stopped") return 0;
  command.stderr(`${result.reason}\n`);
  return 1;
}

function runLists(args: readonly string[], command: DerivationCommand): number {
  const options = parseOptions(args, "lists");
  if (options === undefined) return usageError(command);
  const result = listOutcome(() => command.lists(options), command);
  if (result.status === "stopped") {
    command.stderr(`${result.reason}\n`);
    return 1;
  }
  command.stdout(`${canonicalJson({ category: "runs and attempts read", runs: result.runsRead })}\n`);
  if (result.status === "listed") command.stderr(`Listed only; --write would change ${String(result.wouldWrite.length)} files.\n`);
  return 0;
}

function runReplay(args: readonly string[], command: DerivationCommand): number {
  const [flag, file] = args;
  if (args.length !== 2 || flag !== "--replay" || !file || file.startsWith("--")) return usageError(command);
  const result = listOutcome(() => command.replay(file), command);
  if (result.status === "matched") {
    command.stderr(`Replay matches ${result.digest}.\n`);
    return 0;
  }
  if (result.status === "stopped") {
    command.stderr(`${result.reason}\n`);
    return 1;
  }
  const reproduced = result.actual === null ? "but no output would be written" : `reproduced ${result.actual}`;
  command.stderr(`Replay differs. Expected ${result.expected}, ${reproduced}.\n`);
  return 1;
}

/** run the time-limit command with its I/O supplied by the caller */
export function runTimeLimitDerivation(args: readonly string[], command: DerivationCommand): number {
  try {
    if (args.includes("--replay")) return runReplay(args, command);
    if (args.includes("--lists")) return runLists(args, command);
    if (args.includes("--write")) return runWrite(args, command);
    const window = parseWindow(args);
    if (window === undefined) return usageError(command);
    command.stdout(`${describeReading(command.read(window))}\n`);
    return 0;
  } catch (error) {
    command.stderr(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
}

function main(args: readonly string[]): number {
  const packageRoot = fileURLToPath(new URL("../../", import.meta.url));
  const files = packageSourceFiles(packageRoot);
  const ports: DerivationPorts = {
    files, runs: githubDerivationPort, source: packageSourcePort(packageRoot), changes: gitSourceChanges(packageRoot),
    tree: gitSourceTree(packageRoot), defaultExclude: configDefaults.exclude,
  };
  return runTimeLimitDerivation(args, {
    read: window => readDerivation(window, readCheckoutKnownFailures(files)),
    write: options => deriveAndWrite(options, ports),
    lists: options => deriveLists(options, ports),
    replay: file => replayDerivation(readTableFile(readFileSync(file, "utf8"), file), ports),
    stdout: text => { process.stdout.write(text); },
    stderr: text => { process.stderr.write(text); },
  });
}

if (await isMainModule(import.meta, process.argv[1])) process.exitCode = main(process.argv.slice(2));

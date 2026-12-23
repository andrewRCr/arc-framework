/** resolve native invocation plans without running declared checks */
import { relative, resolve, sep } from "node:path";
import { checkShardArguments, checkShardBatches } from "./shards.js";
import type { CheckDeclaration } from "./declaration.js";
import type { EnvironmentInputDeclarations } from "./environment-declaration.js";
import { checkArgumentBatches, checkFileArguments } from "./batching.js";
import type { CheckFileCoordinates } from "./file-coordinates.js";

/** complete invocation metadata for one declared check */
export interface CheckForecast {
  cwd: string;
  mode: CheckDeclaration["checks"][string]["mode"];
  shell: boolean;
  fixes: boolean;
  ciOnly: boolean;
  environmentInputs: EnvironmentInputDeclarations;
  batches: string[][];
  shards?: Array<{ index: number; batches: string[][] }>;
}

/**
 * compose the same arguments as execution, plus independently runnable shard invocations
 * @param check - validated declaration
 * @param root - repository root
 * @param paths - received repository-relative file inputs
 * @param platform - native argument-budget and path policy
 * @param coordinates - resolved directories for file arguments, independent of the portable authored cwd
 * @returns relative working directory, capabilities, literal argument batches, and shard expansions
 */
export function resolveCheckForecast(check: CheckDeclaration["checks"][string], root: string, paths: string[],
  platform: NodeJS.Platform, coordinates?: CheckFileCoordinates): CheckForecast {
  const command = typeof check.command === "string" ? [check.command] : check.command;
  const cwd = resolve(root, check.root);
  const received = checkFileArguments(coordinates?.root ?? root, coordinates?.cwd ?? cwd, paths, platform);
  const batches = checkArgumentBatches(check, command, received, platform).map(batch => [...command, ...batch]);
  const shards = check.shards;
  const suffixes = shards ? checkShardArguments(shards) : [];
  const shardBatches = shards ? checkShardBatches(check, command, received, suffixes, platform) : [];
  return { cwd: relative(root, cwd).split(sep).join("/") || ".", mode: check.mode, shell: check.shell,
    fixes: check.fixes, ciOnly: check.ci_only, environmentInputs: { ...check.environment_inputs }, batches,
    ...(shards ? { shards: suffixes.map((argument, offset) => {
      const index = offset + 1;
      return { index, batches: shardBatches.map(batch => [...command, ...batch, argument]) };
    }) } : {}),
  };
}

/** check the shard evidence for a whole-suite portability run */

import { appendFileSync } from "node:fs";
import { isMainModule } from "../lib/main-module.mjs";
import { gatherPortability, type CheckPort } from "../lib/portability-check/gather.js";
import { readNightlyHistory } from "../lib/portability-check/history.js";
import { applyNightlyHistory, decidePortability, type PortabilityCheckResult } from "../lib/portability-check/rule.js";
import { formatSummary } from "../lib/portability-check/summary.js";
import { checkout } from "./portability-verdict.js";

const usage = "Usage: npm run -s portability:check -- <run-id>";
const summaryLimit = 1_048_576;
const cutNotice = "Summary cut to fit the 1 MiB job summary limit. The full text is in the job log.\n";

interface JobSummaryPort {
  readonly env: Readonly<NodeJS.ProcessEnv>;
  readonly append: (path: string, content: string) => void;
}

interface CheckOutput {
  readonly exitCode: 0 | 1 | 2;
  readonly output: string;
  readonly summaryWarning?: string;
}

function jobSummaryContent(output: string): string {
  if (Buffer.byteLength(output, "utf8") + 1 <= summaryLimit) return `${output}\n`;
  const prefix: string[] = [];
  let bytes = Buffer.byteLength(cutNotice, "utf8");
  for (const line of output.split("\n")) {
    bytes += Buffer.byteLength(line, "utf8") + 1;
    if (bytes > summaryLimit) break;
    prefix.push(line);
  }
  return [...prefix, cutNotice].join("\n");
}

function appendJobSummary(output: string, { env, append }: JobSummaryPort): string | undefined {
  const path = env.GITHUB_STEP_SUMMARY;
  if (!path) return undefined;
  try {
    append(path, jobSummaryContent(output));
    return undefined;
  } catch (error) {
    return `Could not append the job summary: ${error instanceof Error ? error.message : String(error)}`;
  }
}

/** check a whole-suite run and apply cleanup from its scheduled history */
export function portabilityCheck(id: string, port: CheckPort, now: () => number = () => performance.now()): PortabilityCheckResult {
  const input = gatherPortability(id, port);
  const current = decidePortability(input);
  return applyNightlyHistory(input, current, readNightlyHistory(input, port, now));
}

/** read a whole-suite run and render the check's result */
export function runPortabilityCheck(args: readonly string[], port: CheckPort = checkout,
  jobSummary?: JobSummaryPort): CheckOutput {
  const [id] = args;
  if (args.length !== 1 || id === undefined || !/^[1-9]\d*$/u.test(id)) return { exitCode: 2, output: usage };
  try {
    const result = portabilityCheck(id, port);
    const output = formatSummary(result);
    const summaryWarning = jobSummary === undefined ? undefined : appendJobSummary(output, jobSummary);
    return { exitCode: result.verdict === "green" ? 0 : 1, output,
      ...(summaryWarning === undefined ? {} : { summaryWarning }) };
  } catch (error) {
    return { exitCode: 2, output: error instanceof Error ? error.message : String(error) };
  }
}

if (await isMainModule(import.meta, process.argv[1])) {
  const result = runPortabilityCheck(process.argv.slice(2), checkout, { env: process.env, append: appendFileSync });
  process.stdout.write(`${result.output}\n`);
  if (result.summaryWarning !== undefined) process.stderr.write(`${result.summaryWarning}\n`);
  process.exitCode = result.exitCode;
}

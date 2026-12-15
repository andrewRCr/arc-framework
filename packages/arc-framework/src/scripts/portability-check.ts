/** check the shard evidence for a whole-suite portability run */

import { isMainModule } from "../lib/main-module.mjs";
import { gatherPortability, type CheckPort } from "../lib/portability-check/gather.js";
import { decidePortability, type PortabilityResult } from "../lib/portability-check/rule.js";
import { checkout } from "./portability-verdict.js";

const usage = "Usage: npm run -s portability:check -- <run-id>";

function formatResult(result: PortabilityResult): string {
  const { id, head, checkoutHead, latestAttempt, coverage, problems, verdict } = result;
  const attempts = Array.from({ length: latestAttempt }, (_, index) => index + 1);
  const lines = [`Run ${id} at ${head} — ${verdict}`,
    `Attempts read: ${attempts.join(", ")}`];
  for (const [os, { recorded, counts }] of Object.entries(coverage)) {
    lines.push(`${os}: ${recorded}/${counts.join(" or ") || "?"} shards`);
  }
  if (checkoutHead !== head) lines.push(`Replay of run head ${head} from checkout HEAD ${checkoutHead}`);
  return [...lines, ...problems].join("\n");
}

/** read a whole-suite run and render the check's result */
export function runPortabilityCheck(args: readonly string[], port: CheckPort = checkout): { exitCode: 0 | 1 | 2; output: string } {
  const [id] = args;
  if (args.length !== 1 || id === undefined || !/^[1-9]\d*$/u.test(id)) return { exitCode: 2, output: usage };
  try {
    const result = decidePortability(gatherPortability(id, port));
    return { exitCode: result.verdict === "green" ? 0 : 1, output: formatResult(result) };
  } catch (error) {
    return { exitCode: 2, output: error instanceof Error ? error.message : String(error) };
  }
}

if (await isMainModule(import.meta, process.argv[1])) {
  const result = runPortabilityCheck(process.argv.slice(2));
  process.stdout.write(`${result.output}\n`);
  process.exitCode = result.exitCode;
}

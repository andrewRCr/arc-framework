/** read duration samples and failed rows from Vitest JSON reports */

import { z } from "zod";
import { filePath } from "../portability-verdict/reports.js";
import { TEST_COST_VITEST_TIMEOUT_META } from "../test-cost/metrics.js";
import type { DerivationArtifact, DerivationPlatform } from "./artifacts.js";
import type { RunReports } from "./runs.js";

const packagePrefix = "packages/arc-framework/";
const location = z.object({ line: z.number().int(), column: z.number().int() });
const assertion = z.object({
  fullName: z.string(),
  status: z.enum(["passed", "failed", "skipped", "pending", "todo"]),
  duration: z.number().optional().catch(undefined),
  failureMessages: z.array(z.string()).nullable(),
  location: location.nullish(),
  meta: z.object({ [TEST_COST_VITEST_TIMEOUT_META]: z.number().optional() }).nullish(),
});
const report = z.object({
  testResults: z.array(z.object({
    name: z.string(),
    assertionResults: z.array(assertion),
  })),
});

type Assertion = z.infer<typeof assertion>;
type ReportOrigin = Pick<ReportRowSource, "runId" | "platform" | "artifactName">;

/** the report, declaration location and effective test limit recorded for a row */
export interface ReportRowSource {
  readonly runId: string;
  readonly platform: DerivationPlatform;
  readonly artifactName: string;
  readonly location?: { readonly line: number; readonly column: number };
  readonly limitMs?: number;
}

/** one measured duration from a passing test row */
export interface DurationSample extends ReportRowSource {
  readonly durationMs: number;
}

/** a failed test row and its original Vitest failure messages */
export interface FailedRow extends ReportRowSource {
  readonly failureMessages: readonly string[];
}

/** the observations for one full test name in one package-relative file on one platform */
export interface CaseSamples {
  readonly platform: DerivationPlatform;
  readonly file: string;
  readonly fullName: string;
  readonly samples: DurationSample[];
  readonly failures: FailedRow[];
}

function parseReport(content: string, origin: ReportOrigin): z.infer<typeof report> {
  try {
    const value: unknown = JSON.parse(content);
    return report.parse(value);
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Invalid Vitest JSON report in ${origin.artifactName} for run ${origin.runId}. ${reason}`, { cause: error });
  }
}

function addRow(cases: Map<string, CaseSamples>, origin: ReportOrigin, file: string, row: Assertion): void {
  const failed = row.status === "failed";
  const durationMs = row.status === "passed" ? row.duration : undefined;
  if (!failed && durationMs === undefined) return;

  const { platform } = origin;
  const { fullName } = row;
  const key = JSON.stringify([platform, file, fullName]);
  const group = cases.get(key) ?? { platform, file, fullName, samples: [], failures: [] };
  const limitMs = row.meta?.[TEST_COST_VITEST_TIMEOUT_META];
  const source: ReportRowSource = {
    ...origin,
    ...(row.location == null ? {} : { location: row.location }),
    ...(limitMs === undefined ? {} : { limitMs }),
  };
  if (failed) group.failures.push({ ...source, failureMessages: row.failureMessages ?? [] });
  if (durationMs !== undefined) group.samples.push({ ...source, durationMs });
  cases.set(key, group);
}

function collectReport(cases: Map<string, CaseSamples>, run: RunReports, artifact: DerivationArtifact): void {
  const content = run.reports.get(artifact.name);
  if (content === undefined) throw new Error(`Missing downloaded report ${artifact.name} for run ${run.id}.`);
  const origin = { runId: run.id, platform: artifact.platform, artifactName: artifact.name };
  for (const { name, assertionResults } of parseReport(content, origin).testResults) {
    if (assertionResults.length === 0) continue;
    const file = filePath(name).file.slice(packagePrefix.length);
    for (const row of assertionResults) addRow(cases, origin, file, row);
  }
}

/** collect passing durations and failed rows by platform, package-relative file and full name */
export function collectCaseSamples(runs: readonly RunReports[]): CaseSamples[] {
  const cases = new Map<string, CaseSamples>();
  for (const run of runs) {
    for (const artifact of run.artifacts) collectReport(cases, run, artifact);
  }
  return [...cases.values()];
}

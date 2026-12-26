/** report archives read through the derivation's own reader, as one named run of the nightly workflow */
import type { DerivationPort } from "../../src/lib/time-limit-derivation/github.js";
import { readDerivation, type DerivationReading } from "../../src/lib/time-limit-derivation/reading.js";

/** a GitHub archive digest for report fixtures that do not distinguish archives by digest */
export const REPORT_ARCHIVE_DIGEST = `sha256:${"d".repeat(64)}`;

/** the Linux report archive of a run's first attempt */
export const LINUX_REPORT = "full-portability-report-Linux-1-1";

/** a report row as a test gives it: its full name, and the status, duration and location the runner would record */
export interface RunRow {
  readonly fullName: string;
  readonly status?: "passed" | "failed" | "skipped";
  readonly duration?: number;
  readonly location?: { readonly line: number; readonly column: number };
}

/** a JSON report holding each package-relative file's rows, under the path a runner's checkout gives it */
export function runReport(files: Readonly<Record<string, readonly RunRow[]>>): string {
  return JSON.stringify({ testResults: Object.entries(files).map(([file, rows]) => ({
    name: `packages/arc-framework/${file}`,
    assertionResults: rows.map(({ status = "passed", ...row }) => ({ ...row, status, failureMessages: [] })),
  })) });
}

/** read report archives, by archive name, as the one named run `id` */
export function readNamedRun(archives: Readonly<Record<string, string>>, id = "300"): DerivationReading {
  const run = (): ReturnType<DerivationPort["run"]> => ({ path: ".github/workflows/full-portability.yml",
    head_branch: "main", head_sha: id.padStart(40, "0"), event: "workflow_dispatch", status: "completed", run_attempt: 1 });
  const port: DerivationPort = {
    nightlies: () => [],
    run,
    artifacts: () => Object.keys(archives).map(name => ({ name, expired: false, digest: REPORT_ARCHIVE_DIGEST })),
    download: (_, artifacts) => new Map(artifacts.map(({ name }) => [name, { report: archives[name] ?? "" }])),
  };
  return readDerivation({ nights: 0, namedRuns: [{ id, kind: "dispatch" }] }, [], port);
}

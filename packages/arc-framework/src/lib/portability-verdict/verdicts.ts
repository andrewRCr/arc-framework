/** Attribute reported branch failures against the selected baseline. */

import { caseKey, type Platform, type ReportArtifact, type ReportCase, type ReportIndex } from "./reports.js";

export type Verdict = "branch's" | "pre-existing" | "unattributed";
type Candidate = Exclude<Verdict, "unattributed">;

export interface VerdictRow {
  verdict: Verdict;
  os: Platform;
  file: string;
  fullName: string | null;
  reason: string;
  branchRunId: string;
  nightlyRunId?: string;
  open?: true;
  candidate?: Candidate;
  failures?: { branch: string[]; nightly: string[] };
  changedFiles?: readonly string[];
}

/** a job that stopped before all its files ran, with GitHub's reason and the files left, when they are known */
export interface StoppedJob extends Pick<ReportArtifact, "os" | "shard" | "attempt"> {
  readonly cause: string;
  readonly unfinishedFiles?: readonly string[];
}

export interface Comparison {
  branchRunId: string;
  branch: ReportIndex;
  branchArtifacts: readonly ReportArtifact[];
  /** The report artifacts of the branch run's failed jobs. */
  failedJobs: readonly ReportArtifact[];
  /** the branch run's jobs that stopped before all their files ran */
  stoppedJobs: readonly StoppedJob[];
  addedFiles: ReadonlySet<string>;
  nightly?: {
    id: string;
    conclusion: string;
    reports: ReportIndex;
    missingShardReports: ReadonlyMap<Platform, string>;
    changesSinceNightly?: readonly string[];
  };
}

/** the timing suites, whose files run one at a time after a run's other files */
export const timingFiles: ReadonlySet<string> = new Set([
  "packages/arc-framework/__tests__/integration/store-ref-timing.test.ts",
  "packages/arc-framework/__tests__/integration/store-ref-projection-timing.test.ts",
]);

type Finding = Pick<VerdictRow, "verdict" | "reason" | "open" | "candidate" | "failures" | "changedFiles">;

function unattributed(reason: string): Finding {
  return { verdict: "unattributed", reason };
}

/** tell a result from a case that was only listed, as by a run whose worker died before reaching it */
function ran({ status }: ReportCase["occurrences"][number]): boolean { return status === "passed" || status === "failed"; }

function firstAttemptTimeout(test: ReportCase): boolean {
  // a rerun that stopped early leaves a report too, so only the case's own later result shows that it ran again
  return test.occurrences.some(({ artifact, status, timeout }) =>
    status === "failed" && timeout && artifact.attempt === 1
    && !test.occurrences.some(later => later.artifact.shard === artifact.shard && later.artifact.attempt > 1
      && ran(later)));
}

/** Identify cases with at least one failure in the reports. */
export function failingCases(index: ReportIndex): ReportCase[] {
  return [...index.cases.values()].filter(test => test.occurrences.some(item => item.status === "failed"));
}

function outcomes(test: ReportCase): Set<string> {
  return new Set(test.occurrences.filter(ran).map(item => item.status));
}

function failureTexts(test: ReportCase): string[] {
  return [...new Set(test.occurrences.flatMap(item => item.status === "failed" ? item.failures : []))].sort();
}

function candidate(branch: ReportCase, nightly: ReportCase, nightlyId: string): Finding {
  if (outcomes(nightly).has("passed")) return { verdict: "branch's", reason: "The case passed on main." };
  const failures = { branch: failureTexts(branch), nightly: failureTexts(nightly) };
  const hasText = (messages: readonly string[]): boolean => messages.some(message => message.trim() !== "");
  const comparable = hasText(failures.branch) && hasText(failures.nightly);
  if (comparable && JSON.stringify(failures.branch) === JSON.stringify(failures.nightly)) {
    return { verdict: "pre-existing", reason: `The failure text matches main run ${nightlyId}.` };
  }
  const reason = comparable ? "The failure texts differ." : "The reports lack comparable failure text.";
  return { ...unattributed(reason), open: true, failures };
}

function compareWithNightly(test: ReportCase, nightly: NonNullable<Comparison["nightly"]>): Finding {
  if (nightly.conclusion === "cancelled") return unattributed("The nightly run was cancelled.");
  const other = nightly.reports.cases.get(caseKey(test));
  if (other === undefined) return unattributed("The case is absent from the nightly reports on this platform.");
  if (!other.occurrences.some(ran)) {
    return unattributed("The nightly did not complete the case on this platform.");
  }
  if (outcomes(test).size > 1 || outcomes(other).size > 1) {
    return unattributed("Flaky case with multiple outcomes across attempts or occurrences.");
  }
  const finding = candidate(test, other, nightly.id);
  if (nightly.changesSinceNightly === undefined) return finding;
  return {
    ...finding,
    verdict: "unattributed",
    open: true,
    ...(finding.verdict === "unattributed" ? {} : { candidate: finding.verdict }),
    reason: `${finding.reason} The nightly head differs from the merge base. Review the changed files on the case's path.`,
    changedFiles: nightly.changesSinceNightly,
  };
}

function compareCase(test: ReportCase, comparison: Comparison): Finding {
  const missingShard = comparison.nightly?.missingShardReports.get(test.os);
  if (missingShard !== undefined) return unattributed(`The nightly shard archive ${missingShard} is missing its report.`);
  if (comparison.addedFiles.has(test.file)) return { verdict: "branch's", reason: "The branch added the test file." };
  if (timingFiles.has(test.file)) return unattributed("The named-files dispatch runs the timing suites after its other files.");
  if (firstAttemptTimeout(test)) return unattributed("Rerun the failed job once before attributing this timeout.");
  if (comparison.nightly === undefined) return unattributed("No completed nightly on main has a head ancestral to this dispatch.");
  return compareWithNightly(test, comparison.nightly);
}

function stoppedReason({ cause, unfinishedFiles }: StoppedJob): string {
  if (unfinishedFiles === undefined) return `${cause} It left no report, so none of its files has a result. Dispatch them again.`;
  if (unfinishedFiles.length === 0) return `${cause} Every file it was given has a result.`;
  return `${cause} Files without a result (${unfinishedFiles.length}): ${unfinishedFiles.join(", ")}. Dispatch those again, in a smaller run.`;
}

function jobRow({ os, shard, attempt }: Pick<ReportArtifact, "os" | "shard" | "attempt">): Pick<VerdictRow, "os" | "file" | "fullName"> {
  return { os, file: "(job)", fullName: `Portability targeted, shard ${shard}, attempt ${attempt}` };
}

/** return a row per failing case or file and per job without full results, with the run IDs used for comparison */
export function compareReports(comparison: Comparison): VerdictRow[] {
  const runIds = {
    branchRunId: comparison.branchRunId,
    ...(comparison.nightly === undefined ? {} : { nightlyRunId: comparison.nightly.id }),
  };
  const cases = failingCases(comparison.branch).map(test => ({
    ...compareCase(test, comparison),
    os: test.os, file: test.file, fullName: test.fullName, ...runIds,
  }));
  const files = [...comparison.branch.fileFailures.values()].map(({ os, file, messages }) => ({
    ...unattributed(`File-level failure. ${[...messages].join("\n")}`.trimEnd()), os, file, fullName: null, ...runIds,
  }));
  const jobs = comparison.failedJobs.filter(job => !comparison.branch.failedReports.has(job.name)).map(job => ({
    ...unattributed("The job failed, but its report records no failing case or file. Read the job's log for the run-level error."),
    ...jobRow(job), ...runIds,
  }));
  const stopped = comparison.stoppedJobs.map(job => ({ ...unattributed(stoppedReason(job)), ...jobRow(job), ...runIds }));
  return [...cases, ...files, ...jobs, ...stopped];
}

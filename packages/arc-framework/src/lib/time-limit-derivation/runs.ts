/** read full-portability runs and select their first-attempt reports */

import { derivationArtifact, SHA256_DIGEST_PATTERN, type DerivationArtifact, type DerivationPlatform } from "./artifacts.js";
import { githubDerivationPort, type DerivationPort } from "./github.js";
import type { DerivationRecord } from "./table-file.js";

const workflowPath = ".github/workflows/full-portability.yml";
const commit = /^[0-9a-f]{40}$/u;

/** the run and attempt read for the derivation record */
export interface DerivationRun {
  readonly id: string;
  readonly kind: "night" | "dispatch" | "lifted";
  readonly attempt: 1;
  /** the commit the run tested */
  readonly headSha: string;
}

/** a selected archive with the digest of its complete contents */
export type ReportArchive = DerivationArtifact & { readonly digest: string };

/** the run record, selected archives, and report JSON and any shard record JSON keyed by archive name */
export interface RunReports extends DerivationRun {
  readonly platforms: readonly DerivationPlatform[];
  readonly artifacts: readonly ReportArchive[];
  readonly reports: ReadonlyMap<string, string>;
  readonly records: ReadonlyMap<string, string>;
}

/** an explicitly named dispatch or lifted run */
export type NamedDerivationRun = Pick<DerivationRun, "id"> & { readonly kind: Exclude<DerivationRun["kind"], "night"> };

/** the number of scheduled runs and any runs explicitly requested */
export interface RunWindow {
  readonly nights: number;
  readonly namedRuns?: readonly NamedDerivationRun[];
  readonly locatingRunId?: string;
}

// the source the mapping compares against is read at a run's head, so a run without a valid one is never read
function headOf(id: string, head: string | null | undefined): string {
  if (head != null && commit.test(head)) return head;
  throw new Error(`Run ${id} has no valid head commit (GitHub gave ${JSON.stringify(head ?? null)}). Read run ${id} `
    + "again once GitHub reports its head, or drop it, and retry.");
}

function selectNights(count: number, port: DerivationPort): DerivationRun[] {
  if (!Number.isSafeInteger(count) || count < 0) throw new Error("Pass a non-negative integer for the number of nights.");
  if (count === 0) return [];
  return port.nightlies().filter(run =>
    run.path === workflowPath && run.head_branch === "main" && run.event === "schedule" && run.status === "completed",
  ).slice(0, count).map(({ id, head_sha }) => ({ id, kind: "night", attempt: 1, headSha: headOf(id, head_sha) }));
}

function namedRun({ id, kind }: NamedDerivationRun, port: DerivationPort): DerivationRun {
  const run = port.run(id);
  if (run.path !== workflowPath) throw new Error(`Run ${id} is not a full-portability.yml run. Pass the run ID of a full-portability.yml run.`);
  if (run.status !== "completed") throw new Error(`Run ${id} is ${run.status}. Wait for it to complete and retry.`);
  return { id, kind, attempt: 1, headSha: headOf(id, run.head_sha) };
}

function selectRuns(window: RunWindow, port: DerivationPort): DerivationRun[] {
  const runs = selectNights(window.nights, port);
  const seen = new Set(runs.map(({ id }) => id));
  for (const named of window.namedRuns ?? []) {
    if (seen.has(named.id)) continue;
    runs.push(namedRun(named, port));
    seen.add(named.id);
  }
  return runs;
}

function readReports(run: DerivationRun, port: DerivationPort): RunReports {
  const artifacts = port.artifacts(run.id).flatMap(({ name, expired, digest }) => {
    const artifact = derivationArtifact(name);
    if (artifact?.attempt !== run.attempt) return [];
    if (expired) {
      throw new Error(`Run ${run.id} has an expired report (${name}). Reports are kept for 90 days. Read newer runs or drop run ${run.id}.`);
    }
    if (typeof digest !== "string" || !SHA256_DIGEST_PATTERN.test(digest)) {
      throw new Error(`Run ${run.id} report archive ${name} has no valid digest. Read it again once GitHub supplies its SHA-256 digest, or drop run ${run.id}.`);
    }
    return [{ ...artifact, digest }];
  });
  if (artifacts.length === 0 && run.kind !== "night") {
    throw new Error(`Run ${run.id} has no report archive at attempt 1. Read a run with attempt 1 reports or drop run ${run.id}.`);
  }
  const platforms = [...new Set(artifacts.map(artifact => artifact.platform))];
  return downloadReports({ ...run, platforms }, artifacts, port);
}

function downloadReports(run: DerivationRun & Pick<RunReports, "platforms">,
  artifacts: readonly ReportArchive[], port: DerivationPort): RunReports {
  const downloaded = [...artifacts.length === 0 ? [] : port.download(run.id, artifacts)];
  const reports = new Map(downloaded.map(([name, { report }]) => [name, report]));
  const records = new Map(downloaded.flatMap(([name, { record }]) => record === undefined ? [] : [[name, record]]));
  return { ...run, artifacts, reports, records };
}

type RecordedRun = DerivationRecord["runs"][number];

function recordedArchive(run: DerivationRun, { name, digest }: RecordedRun["archives"][number],
  listing: ReadonlyMap<string, ReturnType<DerivationPort["artifacts"]>[number]>): ReportArchive {
  const prefix = `Run ${run.id} report archive ${name}`;
  const artifact = derivationArtifact(name);
  if (artifact?.attempt !== run.attempt) throw new Error(`${prefix} is not a report for attempt ${run.attempt}.`);
  const listed = listing.get(name);
  if (listed === undefined) throw new Error(`${prefix} is missing. Replay needs every recorded archive.`);
  if (listed.expired) throw new Error(`${prefix} is expired. Replay needs every recorded archive.`);
  const observed = typeof listed.digest === "string" ? listed.digest : "(no SHA-256 digest)";
  if (observed !== digest) throw new Error(`${prefix} has a different digest. Expected ${digest}, listed ${observed}.`);
  return { ...artifact, digest };
}

function readRecordedRun({ archives, ...run }: RecordedRun, port: DerivationPort): RunReports {
  if (archives.length === 0) return downloadReports(run, [], port);
  let listed: ReturnType<DerivationPort["artifacts"]>;
  try {
    listed = port.artifacts(run.id);
  } catch (error) {
    const names = archives.map(({ name }) => name).join(", ");
    const reason = error instanceof Error ? error.message : String(error);
    throw new Error(`Cannot list run ${run.id} to check its recorded report archives (${names}). ${reason}`, { cause: error });
  }
  const listing = new Map(listed.map(item => [item.name, item]));
  return downloadReports(run, archives.map(archive => recordedArchive(run, archive, listing)), port);
}

/** read only the report archives recorded for replay, checking the listed evidence before downloading it */
export function readRecordedRunReports(runs: DerivationRecord["runs"], port: DerivationPort): RunReports[] {
  return runs.map(run => readRecordedRun(run, port));
}

/** read attempt 1 reports from the completed scheduled window and any named runs */
export function readRunReports(window: RunWindow, port: DerivationPort = githubDerivationPort): RunReports[] {
  const runs = selectRuns(window, port);
  const { locatingRunId } = window;
  if (locatingRunId !== undefined && !runs.some(({ id }) => id === locatingRunId)) {
    throw new Error(`Locating run ${locatingRunId} is not among the runs read. Read it as well, or name a run read, and retry.`);
  }
  return runs.map(run => readReports(run, port));
}

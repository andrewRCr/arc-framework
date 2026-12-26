/** read a derivation window into its runs, duration samples and classified time limits */

import type { TimeLimitTimer } from "../portability-check/rule.js";
import type { KnownFailureEntry } from "../portability-known-failures.js";
import type { DerivationPlatform } from "./artifacts.js";
import { githubDerivationPort, type DerivationPort } from "./github.js";
import { readRunReports, type DerivationRun, type ReportArchive, type RunReports, type RunWindow } from "./runs.js";
import { readReportRows, type CaseSamples, type ReportRow } from "./samples.js";
import { classifyTimeLimits, type CaseTimeLimits, type LimitLines, type TimeLimitReading, type TimeLimitStop,
  type UnclassifiedReason } from "./timeouts.js";

const platforms: readonly DerivationPlatform[] = ["Windows", "macOS", "Linux"];
const timers: readonly TimeLimitTimer[] = ["case", "hook", "helper"];
const reasons: readonly UnclassifiedReason[] = ["no-record", "no-test", "not-failed", "no-error", "outnumbered"];

/** a run read, with its observed platforms and the identity of each selected archive */
export type RunRead = DerivationRun & Pick<RunReports, "platforms"> & {
  readonly archives: readonly Pick<ReportArchive, "name" | "digest">[];
};

/** everything the lifted run's planner and the derivation read from a window */
export interface DerivationReading extends TimeLimitReading {
  readonly runs: readonly RunRead[];
  readonly cases: readonly CaseSamples[];
  /** every report row of every run, whatever its status, with the location the runner recorded for it */
  readonly rows: readonly ReportRow[];
}

/**
 * read the window's runs, their samples and their classified time limits
 * @param knownFailures - the checkout's known-failures entries, which mark a stop listed
 */
export function readDerivation(window: RunWindow, knownFailures: readonly KnownFailureEntry[],
  port: DerivationPort = githubDerivationPort): DerivationReading {
  return readDerivationReports(readRunReports(window, port), knownFailures);
}

/** read samples and classify stops from already selected and downloaded reports */
export function readDerivationReports(reports: readonly RunReports[], knownFailures: readonly KnownFailureEntry[]): DerivationReading {
  const { cases, rows } = readReportRows(reports);
  const runs = reports.map(({ id, kind, attempt, headSha, platforms, artifacts }) => ({
    id, kind, attempt, headSha, platforms, archives: artifacts.map(({ name, digest }) => ({ name, digest })),
  }));
  return { runs, cases, rows, ...classifyTimeLimits(reports, cases, knownFailures) };
}

interface ShownStop {
  readonly group: CaseTimeLimits;
  readonly stop: TimeLimitStop;
}

function line(fields: readonly string[]): string {
  return `  ${fields.map(field => field.replaceAll("\r", "\\r").replaceAll("\n", "\\n").replaceAll("\t", "\\t")).join("\t")}`;
}

function total<T>(items: readonly T[], count: (item: T) => number): number {
  return items.reduce((sum, item) => sum + count(item), 0);
}

function describeRuns(runs: readonly RunRead[]): string[] {
  return [`Runs read: ${runs.length}`,
    ...runs.map(({ id, kind, attempt, platforms: read }) => line([id, kind, `attempt ${attempt}`, read.join(", ")]))];
}

function describeSamples(cases: readonly CaseSamples[]): string[] {
  return ["Samples by platform", ...platforms.map(platform => {
    const own = cases.filter(group => group.platform === platform);
    const sampled = own.filter(group => group.samples.length > 0).length;
    return line([platform, `samples ${total(own, group => group.samples.length)}`, `cases with samples ${sampled}`,
      `failed rows ${total(own, group => group.failures.length)}`]);
  })];
}

function stopsOf(timeLimits: readonly CaseTimeLimits[], platform: DerivationPlatform, timer: TimeLimitTimer): ShownStop[] {
  return timeLimits.filter(group => group.platform === platform)
    .flatMap(group => group.stops.filter(stop => stop.timer === timer).map(stop => ({ group, stop })));
}

// the time-limit error's own line, then the line of the error that carries it, if another
function limitFields({ firstLine, outerLine }: LimitLines): string[] {
  return outerLine === undefined ? [firstLine] : [firstLine, `wrapped in: ${outerLine}`];
}

function stopLine({ group, stop }: ShownStop): string {
  const fields = [stop.kind, group.file, group.fullName === "" ? "(file)" : group.fullName, `run ${stop.runId}`,
    stop.listed ? "listed" : "unlisted"];
  if (stop.kind === "test" && stop.followedCut !== undefined) fields.push(`after cut ${JSON.stringify(stop.followedCut)}`);
  if (stop.kind !== "test") fields.push(`blocks ${stop.blocked.length} ${stop.blocked.length === 1 ? "case" : "cases"}`);
  return line([...fields, ...limitFields(stop)]);
}

function describeStops(timeLimits: readonly CaseTimeLimits[]): string[] {
  const counts = platforms.map(platform =>
    line([platform, ...timers.map(timer => `${timer} ${stopsOf(timeLimits, platform, timer).length}`)]));
  const sections = platforms.flatMap(platform => timers.flatMap(timer => {
    const shown = stopsOf(timeLimits, platform, timer);
    return shown.length === 0 ? [] : [`${platform} ${timer} stops: ${shown.length}`, ...shown.map(stopLine)];
  }));
  return ["Time-limit stops by platform and timer", ...counts, ...sections];
}

// a row its archive's record does not explain is listed for a session to reread the report and the record
function describeUnread({ timeLimits }: TimeLimitReading): string[] {
  const rows = timeLimits.flatMap(group => group.unclassified.map(row => ({ ...group, ...row })));
  const counted = (reason: UnclassifiedReason, platform: DerivationPlatform): number =>
    rows.filter(row => row.reason === reason && row.platform === platform).length;
  const unexplained = rows.filter(row => row.reason !== "no-record");
  return [
    `Unclassified failed rows by reason and platform: ${rows.length}`,
    ...reasons.map(reason => line([reason, ...platforms.map(platform => `${platform} ${counted(reason, platform)}`)])),
    `Failed rows their shard record does not explain: ${unexplained.length}`,
    ...unexplained.map(row => line([row.platform, row.file, row.fullName, `run ${row.runId}`, row.artifactName, row.reason])),
  ];
}

function describeRunErrors({ runErrorLimits }: TimeLimitReading): string[] {
  return [`Time limits among run errors: ${runErrorLimits.length}`, ...runErrorLimits.map(limit =>
    line([limit.platform, `run ${limit.runId}`, limit.artifactName, limit.source, limit.timer, ...limitFields(limit)]))];
}

/**
 * describe a reading's runs, samples by platform, stops by platform and timer, the rows no record classifies by reason
 * and platform with those a record does not explain, and the time limits among run errors
 */
export function describeReading(reading: DerivationReading): string {
  return [...describeRuns(reading.runs), ...describeSamples(reading.cases), ...describeStops(reading.timeLimits),
    ...describeUnread(reading), ...describeRunErrors(reading)].join("\n");
}

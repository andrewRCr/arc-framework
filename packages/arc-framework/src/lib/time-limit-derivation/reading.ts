/** read a derivation window into its runs, duration samples and classified time limits */

import type { TimeLimitTimer } from "../portability-check/rule.js";
import type { KnownFailureEntry } from "../portability-known-failures.js";
import type { DerivationPlatform } from "./artifacts.js";
import { githubDerivationPort, type DerivationPort } from "./github.js";
import { readRunReports, type DerivationRun, type RunReports, type RunWindow } from "./runs.js";
import { collectCaseSamples, type CaseSamples } from "./samples.js";
import { classifyTimeLimits, type CaseTimeLimits, type TimeLimitReading, type TimeLimitStop } from "./timeouts.js";

const platforms: readonly DerivationPlatform[] = ["Windows", "macOS", "Linux"];
const timers: readonly TimeLimitTimer[] = ["case", "hook", "helper"];

/** a run read, with the platforms its first-attempt reports came from */
export type RunRead = DerivationRun & Pick<RunReports, "platforms">;

/** everything the lifted run's planner and the derivation read from a window */
export interface DerivationReading extends TimeLimitReading {
  readonly runs: readonly RunRead[];
  readonly cases: readonly CaseSamples[];
}

/**
 * read the window's runs, their samples and their classified time limits
 * @param knownFailures - the checkout's known-failures entries, which mark a stop listed
 */
export function readDerivation(window: RunWindow, knownFailures: readonly KnownFailureEntry[],
  port: DerivationPort = githubDerivationPort): DerivationReading {
  const reports = readRunReports(window, port);
  const cases = collectCaseSamples(reports);
  const runs = reports.map(({ id, kind, attempt, platforms }) => ({ id, kind, attempt, platforms }));
  return { runs, cases, ...classifyTimeLimits(reports, cases, knownFailures) };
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

function stopLine({ group, stop }: ShownStop): string {
  const fields = [stop.kind, group.file, group.fullName === "" ? "(file)" : group.fullName, `run ${stop.runId}`,
    stop.listed ? "listed" : "unlisted"];
  if (stop.kind === "test" && stop.followedCut !== undefined) fields.push(`after cut ${JSON.stringify(stop.followedCut)}`);
  if (stop.kind !== "test") fields.push(`blocks ${stop.blocked.length} ${stop.blocked.length === 1 ? "case" : "cases"}`);
  return line([...fields, stop.firstLine]);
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

function describeUnread({ timeLimits, unjoined }: TimeLimitReading): string[] {
  const unclassified = (platform?: DerivationPlatform) => total(timeLimits,
    group => platform === undefined || group.platform === platform ? group.unclassified.length : 0);
  return [
    [`Unclassified failed rows (no shard record): ${unclassified()}`,
      ...platforms.map(platform => `${platform} ${unclassified(platform)}`)].join("\t"),
    `Failed rows their shard record does not hold: ${unjoined.length}`,
    ...unjoined.map(row => line([row.platform, row.file, row.fullName, `run ${row.runId}`, row.artifactName])),
  ];
}

/** describe a reading's runs, samples by platform, stops by platform and timer, and the rows no record classifies */
export function describeReading(reading: DerivationReading): string {
  return [...describeRuns(reading.runs), ...describeSamples(reading.cases), ...describeStops(reading.timeLimits),
    ...describeUnread(reading)].join("\n");
}

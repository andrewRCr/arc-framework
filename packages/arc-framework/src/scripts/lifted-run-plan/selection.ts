/** select the cases and suite-level hooks a lifted-limit run lifts, reading one run's reports at a time */

import type { KnownFailureEntry } from "../../lib/portability-known-failures.js";
import type { DerivationPlatform } from "../../lib/time-limit-derivation/artifacts.js";
import { githubDerivationPort, type DerivationPort } from "../../lib/time-limit-derivation/github.js";
import { readRunReports } from "../../lib/time-limit-derivation/runs.js";
import { collectCaseSamples } from "../../lib/time-limit-derivation/samples.js";
import { classifyTimeLimits, type CaseTimeLimits, type TimeLimitStop } from "../../lib/time-limit-derivation/timeouts.js";

const caseLimitMessage = /^Test timed out in (\d+)ms\./u;

/** the runs whose shard records give the stops, and the further runs whose reports give only passes */
export interface PlanRuns {
  readonly stopRunIds: readonly string[];
  readonly passRunIds: readonly string[];
}

/** a run read and the platforms its first-attempt reports came from */
export interface PlanRunRead {
  readonly id: string;
  readonly role: "stops and passes" | "passes";
  readonly platforms: readonly DerivationPlatform[];
}

/** why a case is lifted: a test stop by the timer that ended it, or a suite's or file's own stop that blocked it */
export type SelectionReason = "case limit" | "per-case hook limit" | "helper limit" | "blocked by suite hook";

/** a case the plan lifts on one platform */
export interface SelectedCase {
  readonly platform: DerivationPlatform;
  readonly file: string;
  readonly fullName: string;
  readonly reasons: readonly SelectionReason[];
  /** the largest limit a stop's first error names, already the platform's value; absent when no stop names one */
  readonly namedLimitMs?: number;
  readonly stops: readonly { readonly runId: string; readonly firstLine: string }[];
}

/** a suite's or file's own stop the plan lifts with the cases it blocks */
export interface SelectedHookStop {
  readonly platform: DerivationPlatform;
  readonly file: string;
  readonly kind: "suite" | "file";
  /** the suite's full name, or empty for the file itself */
  readonly suite: string;
  readonly runId: string;
  readonly firstLine: string;
  readonly blocked: readonly string[];
  /** how many blocked cases passed on the platform in some report read, which the rule still selects */
  readonly blockedPassed: number;
}

/** stops the rules leave out, by platform */
export interface LeftOut {
  readonly platform: DerivationPlatform;
  readonly listed: number;
  readonly passed: number;
}

/** the runs read and what the plan lifts from them */
export interface Selection {
  readonly runs: readonly PlanRunRead[];
  readonly cases: readonly SelectedCase[];
  readonly hookStops: readonly SelectedHookStop[];
  readonly leftOut: readonly LeftOut[];
}

type TestStop = TimeLimitStop & { readonly kind: "test" };
type HookStop = TimeLimitStop & { readonly kind: "suite" | "file" };

const testReasons = { case: "case limit", hook: "per-case hook limit", helper: "helper limit" } as const;

function caseKey(platform: DerivationPlatform, file: string, fullName: string): string {
  return JSON.stringify([platform, file, fullName]);
}

function namedLimit(stop: TimeLimitStop): number | undefined {
  const match = stop.timer === "case" ? caseLimitMessage.exec(stop.firstLine) : null;
  return match?.[1] === undefined ? undefined : Number(match[1]);
}

function largest(values: readonly (number | undefined)[]): number | undefined {
  const known = values.filter((value): value is number => value !== undefined);
  return known.length === 0 ? undefined : Math.max(...known);
}

function readRuns(runs: PlanRuns, entries: readonly KnownFailureEntry[], port: DerivationPort):
{ read: PlanRunRead[]; stops: CaseTimeLimits[]; passed: Set<string> } {
  const read: PlanRunRead[] = [];
  const stops: CaseTimeLimits[] = [];
  const passed = new Set<string>();
  const stopRuns = new Set(runs.stopRunIds);
  for (const id of new Set([...runs.stopRunIds, ...runs.passRunIds])) {
    // a run's reports are about 40 MB, so only its passes and, for a stop run, its stops outlive this iteration
    const reports = readRunReports({ nights: 0, namedRunIds: [id] }, port);
    const cases = collectCaseSamples(reports);
    for (const group of cases) if (group.samples.length > 0) passed.add(caseKey(group.platform, group.file, group.fullName));
    if (stopRuns.has(id)) {
      if (reports.every(run => run.records.size === 0)) {
        throw new Error(`Run ${id} carries no shard record, so it has no stops to read. Pass it with --pass-run instead.`);
      }
      stops.push(...classifyTimeLimits(reports, cases, entries).timeLimits.filter(group => group.stops.length > 0));
    }
    read.push({ id, role: stopRuns.has(id) ? "stops and passes" : "passes", platforms: reports.flatMap(run => run.platforms) });
  }
  return { read, stops, passed };
}

type LeftCount = Omit<LeftOut, "platform">;

function counter(): { counts: Map<DerivationPlatform, LeftCount>; add: (platform: DerivationPlatform, more: LeftCount) => void } {
  const counts = new Map<DerivationPlatform, LeftCount>();
  return {
    counts,
    add: (platform, more) => {
      const count = counts.get(platform) ?? { listed: 0, passed: 0 };
      counts.set(platform, { listed: count.listed + more.listed, passed: count.passed + more.passed });
    },
  };
}

function mergeCase(selected: Map<string, SelectedCase>, group: CaseTimeLimits, stops: readonly TestStop[]): void {
  const key = caseKey(group.platform, group.file, group.fullName);
  const earlier = selected.get(key);
  const reasons = new Set([...earlier?.reasons ?? [], ...stops.map(stop => testReasons[stop.timer])]);
  const namedLimitMs = largest([earlier?.namedLimitMs, ...stops.map(namedLimit)]);
  selected.set(key, {
    platform: group.platform, file: group.file, fullName: group.fullName, reasons: [...reasons],
    ...namedLimitMs === undefined ? {} : { namedLimitMs },
    stops: [...earlier?.stops ?? [], ...stops.map(({ runId, firstLine }) => ({ runId, firstLine }))],
  });
}

function blockCase(selected: Map<string, SelectedCase>, hook: SelectedHookStop, fullName: string): void {
  const key = caseKey(hook.platform, hook.file, fullName);
  const earlier = selected.get(key);
  const reasons = new Set<SelectionReason>([...earlier?.reasons ?? [], "blocked by suite hook"]);
  selected.set(key, { ...earlier ?? { platform: hook.platform, file: hook.file, fullName, stops: [] }, reasons: [...reasons] });
}

function hookStopsOf(group: CaseTimeLimits, passed: ReadonlySet<string>): SelectedHookStop[] {
  return group.stops.filter((stop): stop is HookStop => stop.kind !== "test" && !stop.listed).map(stop => ({
    platform: group.platform, file: group.file, kind: stop.kind, suite: group.fullName, runId: stop.runId,
    firstLine: stop.firstLine, blocked: stop.blocked,
    blockedPassed: stop.blocked.filter(name => passed.has(caseKey(group.platform, group.file, name))).length,
  }));
}

function selectFrom(stops: readonly CaseTimeLimits[], passed: ReadonlySet<string>):
Pick<Selection, "cases" | "hookStops" | "leftOut"> {
  const selected = new Map<string, SelectedCase>();
  const hookStops: SelectedHookStop[] = [];
  const left = counter();
  for (const group of stops) {
    const listed = group.stops.filter(stop => stop.listed).length;
    const unlisted = group.stops.filter((stop): stop is TestStop => stop.kind === "test" && !stop.listed);
    const hasPassed = passed.has(caseKey(group.platform, group.file, group.fullName));
    left.add(group.platform, { listed, passed: hasPassed ? unlisted.length : 0 });
    if (unlisted.length > 0 && !hasPassed) mergeCase(selected, group, unlisted);
    hookStops.push(...hookStopsOf(group, passed));
  }
  for (const hook of hookStops) for (const name of hook.blocked) blockCase(selected, hook, name);
  const leftOut = [...left.counts].map(([platform, count]) => ({ platform, ...count }));
  return { cases: [...selected.values()], hookStops, leftOut };
}

/**
 * read every run once, keeping each platform's passed cases and the stop runs' stops, then select every unlisted test
 * stop whose case passed on its platform in no report read, and every unlisted suite or file stop with the cases it
 * blocks
 * @param entries - the checkout's known-failures entries, which mark a stop listed
 */
export function readSelection(runs: PlanRuns, entries: readonly KnownFailureEntry[],
  port: DerivationPort = githubDerivationPort): Selection {
  const { read, stops, passed } = readRuns(runs, entries, port);
  return { runs: read, ...selectFrom(stops, passed) };
}

/** read each recorded time limit by the timer that ended it into flags and lists for a session, raising nothing */

import type { TimeLimitTimer } from "../portability-check/rule.js";
import { checkFitSetting, compareText, coversSample, FACTOR_PLATFORM } from "./arithmetic.js";
import type { DerivationPlatform } from "./artifacts.js";
import type { LimitDeclaration } from "./classes.js";
import { wholeLimit } from "./limits.js";
import type { RaisePlan } from "./plan.js";
import type { CaseSamples, DurationSample } from "./samples.js";
import { caseKey, slowestPasses, type CaseKey, type SlowestPasses } from "./slowest.js";
import type { RowOrigin, RunErrorLimit, TimeLimitReading, TimeLimitStop, UnclassifiedReason } from "./timeouts.js";

/** what the stops are read against */
export interface StopReadingInput extends TimeLimitReading {
  /** the cases' passing samples among the runs read */
  readonly cases: readonly CaseSamples[];
  /** the multiplier above 1 a limit must reach over a sample to cover it */
  readonly margin: number;
  readonly declarations: readonly LimitDeclaration[];
  /** the raise plan, whose too-slow items name the declarations and cases too slow for the ceiling */
  readonly plan: Pick<RaisePlan, "listed">;
}

/** a stop on its platform, with the case, suite or file it ended */
export interface PlacedStop {
  readonly platform: DerivationPlatform;
  readonly file: string;
  /** a test's or suite's full name, "" for a file */
  readonly fullName: string;
  readonly stop: TimeLimitStop;
}

/** a case stop flagged as a suspected hang, its stop naming any cut case it came right after */
export type SuspectedHang = PlacedStop & (
  /** the case's slowest pass on the stop's platform, times the margin, fits the limit the stop's message names */
  | { readonly kind: "intermittent"; readonly limitMs: number; readonly slowest: DurationSample }
  /** the case has no pass on the stop's platform among the runs read */
  | { readonly kind: "no-pass"; readonly limitMs?: number }
);

/** a stop listed for a session */
export type ListedStop = PlacedStop & (
  /** at a helper's limit, for a session to identify the limit */
  | { readonly kind: "helper-limit" }
  /** at a hook's limit, for an evidenced move */
  | { readonly kind: "hook-limit" }
  /** at a case's limit its message does not name as a whole millisecond above zero */
  | { readonly kind: "no-limit" }
  /** a case's stop under a declaration too slow for the ceiling, for the known-failures list under its capture */
  | { readonly kind: "too-slow"; readonly id: string; readonly limitMs?: number }
);

/** a limit among the run errors, with no task to attribute it to */
export type ListedRunError = RunErrorLimit & { readonly kind: "run-error-limit" };

/** why a case is held off the come-down list, with the platform, run and archive that showed it */
export type HoldReason = RowOrigin & { readonly platform: DerivationPlatform } & (
  /** a time-limit stop of its own */
  | { readonly cause: "stop"; readonly timer: TimeLimitTimer }
  /** a suite's or file's own stop that kept it from passing, by that suite's full name, "" for its file */
  | { readonly cause: "blocked"; readonly timer: TimeLimitTimer; readonly by: string }
  /** a hook's stop elsewhere in its file, by the full name of the test or suite it ended, "" for the file itself */
  | { readonly cause: "file-hook"; readonly by: string }
  /** a failed row no shard record classifies */
  | { readonly cause: "unclassified"; readonly reason: UnclassifiedReason }
);

/** a case held off the come-down list, with every reason */
export interface HeldCase extends CaseKey {
  readonly reasons: readonly HoldReason[];
}

/** the suspected hangs, the stops listed for a session and the cases held off the come-down list */
export interface StopReading {
  /** by kind as declared, then platform, file, name, run and archive */
  readonly flagged: readonly SuspectedHang[];
  /** by kind as declared, then platform, file, name, run and archive */
  readonly listed: readonly ListedStop[];
  /** by platform, run, archive, source, timer and message lines */
  readonly listedRunErrors: readonly ListedRunError[];
  /** by file and name, each case's reasons by platform, run, archive and cause */
  readonly held: readonly HeldCase[];
}

// what one stop gives: a flag, an item for a session, or neither
interface Outcome {
  readonly flagged?: SuspectedHang;
  readonly listed?: ListedStop;
}

// what every stop is read against
interface Context {
  readonly margin: number;
  readonly passes: ReadonlyMap<string, SlowestPasses>;
  /** each case too slow for the ceiling, with the declaration it is too slow under */
  readonly tooSlow: ReadonlyMap<string, string>;
}

// a case held off the come-down list for one reason
interface Hold {
  readonly key: CaseKey;
  readonly reason: HoldReason;
}

// the known-failures list, which the flags and lists feed, holds no Linux entries
const readPlatforms: ReadonlySet<DerivationPlatform> = new Set(["Windows", "macOS"]);
const platformOrder: readonly DerivationPlatform[] = ["Windows", "macOS", "Linux"];
const flagOrder: readonly SuspectedHang["kind"][] = ["intermittent", "no-pass"];
const listOrder: readonly ListedStop["kind"][] = ["helper-limit", "hook-limit", "no-limit", "too-slow"];
// Vitest's message for a case it stopped at its limit, `Test timed out in <n>ms.`
const caseLimit = /^Test timed out in (\d+)ms\./u;

// a limit of 0 is no limit to a timer, so a message naming one names none
function namedLimit({ firstLine }: TimeLimitStop): number | undefined {
  const limitMs = Number(caseLimit.exec(firstLine)?.[1]);
  return wholeLimit(limitMs) ? limitMs : undefined;
}

// a too-slow declaration covers every case of its own, a default's too-slow case only itself; the first ID among several
function tooSlowCases({ declarations, plan }: StopReadingInput): Map<string, string> {
  const cases = new Map(declarations.map(({ id, cases: keys }) => [id, keys]));
  const ids = new Map<string, string>();
  const seen = new Set<string>();
  const keep = (key: CaseKey, id: string): void => {
    const known = ids.get(caseKey(key));
    if (known === undefined || compareText(id, known) < 0) ids.set(caseKey(key), id);
  };
  for (const item of plan.listed) {
    if (item.kind === "default-case" && item.outcome === "too-slow") keep(item.case, item.id);
    if (item.kind !== "too-slow" || seen.has(item.id)) continue;
    seen.add(item.id);
    // without its cases a too-slow case's stop would read as a hang
    const keys = cases.get(item.id);
    if (keys === undefined) {
      throw new Error(`The raise plan lists ${item.id} as too slow, but no declaration ${item.id} is given. Read the stops `
        + "with the declarations the plan was made from and retry.");
    }
    for (const key of keys) keep(key, item.id);
  }
  return ids;
}

function readCaseStop(placed: PlacedStop, { margin, passes, tooSlow }: Context): Outcome {
  // an entry the stop's error matches already accounts for it
  if (placed.stop.listed) return {};
  const limitMs = namedLimit(placed.stop);
  const limit = limitMs === undefined ? {} : { limitMs };
  const key = caseKey(placed);
  // no class within the ceiling can take it, and it is not hung
  const id = tooSlow.get(key);
  if (id !== undefined) return { listed: { ...placed, kind: "too-slow", id, ...limit } };
  const slowest = passes.get(key)?.[FACTOR_PLATFORM[placed.platform]];
  // with no pass to read the stop against, it is a hang whatever its limit
  if (slowest === undefined) return { flagged: { ...placed, kind: "no-pass", ...limit } };
  if (limitMs === undefined) return { listed: { ...placed, kind: "no-limit" } };
  // a pass that needs more than the limit reaches the fit, which raises the class
  if (!coversSample(limitMs, slowest.sample.durationMs, margin)) return {};
  return { flagged: { ...placed, kind: "intermittent", limitMs, slowest: slowest.sample } };
}

// the same order whatever the input's: by the key's fields in turn, then by every field of the item
function inOrder<T>(items: readonly T[], key: (item: T) => readonly string[]): T[] {
  const keyed = items.map(item => ({ item, fields: [...key(item), JSON.stringify(item)] }));
  keyed.sort((left, right) => {
    for (const [index, field] of left.fields.entries()) {
      const order = compareText(field, right.fields[index] ?? "");
      if (order !== 0) return order;
    }
    return 0;
  });
  return keyed.map(({ item }) => item);
}

function platformRank(platform: DerivationPlatform): string {
  return String(platformOrder.indexOf(platform));
}

// grouped by kind in the order given, then by platform, file, name, run and archive
function stopsInOrder<T extends PlacedStop & { readonly kind: string }>(items: readonly T[], kinds: readonly T["kind"][]): T[] {
  return inOrder(items, ({ kind, platform, file, fullName, stop }) =>
    [String(kinds.indexOf(kind)), platformRank(platform), file, fullName, stop.runId, stop.artifactName]);
}

function listRunErrors(limits: readonly RunErrorLimit[]): ListedRunError[] {
  const listed = limits.filter(({ platform }) => readPlatforms.has(platform))
    .map((limit): ListedRunError => ({ kind: "run-error-limit", ...limit }));
  return inOrder(listed, ({ platform, runId, artifactName, source, timer, firstLine, outerLine }) =>
    [platformRank(platform), runId, artifactName, source, timer, firstLine, outerLine ?? ""]);
}

// every case the reading or the samples know, by file; a suite's or file's own name is no case
function casesByFile({ timeLimits, cases }: Pick<StopReadingInput, "timeLimits" | "cases">): Map<string, CaseKey[]> {
  const known = new Map<string, CaseKey>();
  const add = (file: string, fullName: string): void => void known.set(caseKey({ file, fullName }), { file, fullName });
  for (const { file, fullName } of cases) add(file, fullName);
  for (const { file, fullName, stops, unclassified } of timeLimits) {
    if (unclassified.length > 0) add(file, fullName);
    for (const stop of stops) {
      if (stop.kind === "test") add(file, fullName);
      else for (const name of stop.blocked) add(file, name);
    }
  }
  const byFile = new Map<string, CaseKey[]>();
  for (const key of known.values()) byFile.set(key.file, [...byFile.get(key.file) ?? [], key]);
  return byFile;
}

// a test's stop holds its own case and a suite's or file's each case it kept from passing, never its own name; a
// hook's stop holds the rest of its file's cases too
function stopHolds({ platform, file, fullName, stop }: PlacedStop, fileCases: ReadonlyMap<string, readonly CaseKey[]>): Hold[] {
  const origin = { runId: stop.runId, artifactName: stop.artifactName, platform };
  const own: Hold[] = stop.kind === "test" ? [{ key: { file, fullName }, reason: { ...origin, cause: "stop", timer: stop.timer } }]
    : stop.blocked.map((name): Hold => ({ key: { file, fullName: name },
      reason: { ...origin, cause: "blocked", timer: stop.timer, by: fullName } }));
  if (stop.timer !== "hook") return own;
  const held = new Set(own.map(({ key }) => caseKey(key)));
  const rest = (fileCases.get(file) ?? []).filter(key => !held.has(caseKey(key)))
    .map((key): Hold => ({ key, reason: { ...origin, cause: "file-hook", by: fullName } }));
  return [...own, ...rest];
}

function heldCases(input: Pick<StopReadingInput, "timeLimits" | "cases">): HeldCase[] {
  const fileCases = casesByFile(input);
  const holds = input.timeLimits.flatMap(({ platform, file, fullName, stops, unclassified }) => [
    ...stops.flatMap(stop => stopHolds({ platform, file, fullName, stop }, fileCases)),
    ...unclassified.map(({ runId, artifactName, reason }): Hold => ({ key: { file, fullName },
      reason: { runId, artifactName, platform, cause: "unclassified", reason } })),
  ]);
  const byCase = new Map<string, { readonly key: CaseKey; readonly reasons: HoldReason[] }>();
  for (const { key, reason } of holds) {
    const entry = byCase.get(caseKey(key)) ?? { key, reasons: [] };
    entry.reasons.push(reason);
    byCase.set(caseKey(key), entry);
  }
  return inOrder([...byCase.values()], ({ key }) => [key.file, key.fullName]).map(({ key: { file, fullName }, reasons }) => ({
    file, fullName,
    reasons: inOrder(reasons, reason => [platformRank(reason.platform), reason.runId, reason.artifactName, reason.cause]),
  }));
}

function placedStops({ timeLimits }: Pick<TimeLimitReading, "timeLimits">): PlacedStop[] {
  return timeLimits.filter(({ platform }) => readPlatforms.has(platform)).flatMap(({ platform, file, fullName, stops }) =>
    stops.map((stop): PlacedStop => ({ platform, file, fullName, stop })));
}

/** list the report evidence that can be read before making a plan */
export function readStopEvidence(input: TimeLimitReading & Pick<StopReadingInput, "cases">):
  Pick<StopReading, "held" | "listedRunErrors" | "listed"> {
  const limits = placedStops(input).flatMap((placed): ListedStop[] => {
    const timer = placed.stop.timer;
    return timer === "case" ? [] : [{ ...placed, kind: timer === "helper" ? "helper-limit" : "hook-limit" }];
  });
  return { held: heldCases(input), listedRunErrors: listRunErrors(input.runErrorLimits), listed: stopsInOrder(limits, listOrder) };
}

/** read case stops against the cases' passes and the raise plan */
export function readCaseStops(input: StopReadingInput): Pick<StopReading, "flagged" | "listed"> {
  const { margin } = input;
  checkFitSetting("margin", margin);
  const context: Context = { margin, passes: slowestPasses(input.cases), tooSlow: tooSlowCases(input) };
  const outcomes = placedStops(input).filter(({ stop }) => stop.timer === "case").map(entry => readCaseStop(entry, context));
  return {
    flagged: stopsInOrder(outcomes.flatMap(({ flagged }) => flagged ?? []), flagOrder),
    listed: stopsInOrder(outcomes.flatMap(({ listed }) => listed ?? []), listOrder),
  };
}

/** read the stops of the runs read against the cases' passes and the raise plan, writing and raising nothing */
export function readStops(input: StopReadingInput): StopReading {
  const evidence = readStopEvidence(input);
  const cases = readCaseStops(input);
  return { ...evidence, ...cases, listed: [...evidence.listed, ...cases.listed] };
}

/** recorded bounds for store CLI latency and count checks for measured runs */
import type { KindId } from "../catalog.js";
import type { ContentParseEvent, DecodeEvent, MetadataParseEvent } from "../diagnostics.js";

const storeSizes = ["small", "large"] as const;
const storeCases = ["caught-up", "long-idle"] as const;
type StoreSize = typeof storeSizes[number];
type StoreCase = typeof storeCases[number];

interface StoreLatencyCounts {
  readonly gitStarts: number;
  readonly decodes: number;
  readonly metadataParses: number;
  readonly contentParses: number;
}

interface StoreLatencyRow {
  /** counts are exact. a timing-only row has no counts to compare. */
  readonly counts?: StoreLatencyCounts;
  /** the highest median wall time the timing run accepts on each platform it runs */
  readonly medianMs?: Readonly<Partial<Record<NodeJS.Platform, number>>>;
}

type RowsBySize = Readonly<Partial<Record<StoreSize, StoreLatencyRow>>>;
type RowsByCase = Readonly<Partial<Record<StoreCase, RowsBySize>>>;

export interface StoreLatencyBounds {
  /** rows indexed by command label, invocation case, and fixture size */
  readonly rows: Readonly<Record<string, RowsByCase>>;
  /** the highest median a write's ten-file projection fan-out may take on each platform the timing run measures */
  readonly tenFileFanOutMedianMs?: Readonly<Partial<Record<NodeJS.Platform, number>>>;
  /**
   * platforms where the timing run reports a command's median over its bound without failing. hosted macOS runners
   * vary between runs by more than the third a bound adds, and the fan-out's bound still fails there.
   */
  readonly reportedMedianPlatforms?: readonly NodeJS.Platform[];
  readonly notKeptKinds: readonly KindId[];
}

interface StoreTimingBaseline {
  readonly commands: number;
  readonly fanOut: number;
}

/** median runner-workload measurements from the calibration runs, in milliseconds */
export const storeTimingBaselines: Readonly<Partial<Record<NodeJS.Platform, StoreTimingBaseline>>> = {
  linux: { commands: 120.2639225, fanOut: 99.617251 },
  win32: { commands: 535.3266749997274, fanOut: 544.8521249999903 },
};

const linuxSessionCommands = new Set([
  "arc agenda session-init --json",
  "arc status --session-init --json",
  "arc status --session-handoff --json",
]);

/** the absolute Linux small-store bars apply when a derived limit reaches them */
export function storeLatencySmallLinuxBar(location: StoreLatencyLocation, platform: NodeJS.Platform): number | undefined {
  if (platform !== "linux" || location.size !== "small") return undefined;
  return linuxSessionCommands.has(location.command) ? 2000 : 1000;
}

/**
 * each count row records exact Git starts, record decodes, metadata parses, and content parses
 * for one command, invocation case, and store size. if a command does less counted work, lower
 * its row in the same change. every count must match and there is no waiver.
 *
 * each calibrated time bound is the median of that platform's adjusted hosted medians plus a third, rounded up.
 * a Linux small-store bound never exceeds the command's bar: 2 s for session start and handoff, 1 s for the other
 * reads. at that bar, both the raw and adjusted medians must exceed it for the timing check to fail.
 * the ten-file fan-out's bounds are set the same way. they are separate from the fan-out budget
 * a checkout's status reports against (`projectionPerformanceBounds`), which hosted Linux's median exceeds.
 */
export const storeLatencyBounds: StoreLatencyBounds = {
  rows: {
    "arc status --json": {
      "long-idle": {
        small: { counts: { gitStarts: 98, decodes: 500, metadataParses: 689, contentParses: 184 } },
        large: { counts: { gitStarts: 98, decodes: 12500, metadataParses: 8189, contentParses: 1684 } },
      },
      "caught-up": {
        small: {
          counts: { gitStarts: 14, decodes: 151, metadataParses: 152, contentParses: 150 },
          medianMs: { linux: 948, darwin: 956, win32: 1785 },
        },
        large: {
          counts: { gitStarts: 14, decodes: 6151, metadataParses: 1652, contentParses: 1650 },
          medianMs: { linux: 3525, darwin: 2893, win32: 4461 },
        },
      },
    },
    "arc agenda session-init --json": {
      "caught-up": {
        small: {
          counts: { gitStarts: 108, decodes: 616, metadataParses: 224, contentParses: 258 },
          medianMs: { linux: 2000, darwin: 4680, win32: 8932 },
        },
        large: {
          counts: { gitStarts: 108, decodes: 14716, metadataParses: 8024, contentParses: 2358 },
          medianMs: { linux: 13062, darwin: 12270, win32: 21733 },
        },
      },
    },
    "arc status --session-init --json": {
      "caught-up": {
        small: {
          counts: { gitStarts: 106, decodes: 549, metadataParses: 207, contentParses: 255 },
          medianMs: { linux: 2000, darwin: 3285, win32: 8598 },
        },
        large: {
          counts: { gitStarts: 106, decodes: 14349, metadataParses: 8007, contentParses: 2355 },
          medianMs: { linux: 12761, darwin: 12380, win32: 20994 },
        },
      },
    },
    "arc status --session-handoff --json": {
      "caught-up": {
        small: {
          counts: { gitStarts: 42, decodes: 185, metadataParses: 162, contentParses: 158 },
          medianMs: { linux: 1405, darwin: 1275, win32: 2997 },
        },
        large: {
          counts: { gitStarts: 42, decodes: 6185, metadataParses: 1662, contentParses: 1658 },
          medianMs: { linux: 4321, darwin: 3006, win32: 5992 },
        },
      },
    },
    "arc status --project --json": {
      "caught-up": {
        small: {
          counts: { gitStarts: 18, decodes: 200, metadataParses: 152, contentParses: 200 },
          medianMs: { linux: 1000, darwin: 918, win32: 2043 },
        },
        large: {
          counts: { gitStarts: 18, decodes: 5000, metadataParses: 1652, contentParses: 2000 },
          medianMs: { linux: 4634, darwin: 3086, win32: 5661 },
        },
      },
    },
    "arc locus": {
      "caught-up": {
        small: {
          counts: { gitStarts: 16, decodes: 173, metadataParses: 152, contentParses: 154 },
          medianMs: { linux: 1000, darwin: 1118, win32: 2227 },
        },
        large: {
          counts: { gitStarts: 16, decodes: 6173, metadataParses: 1652, contentParses: 1654 },
          medianMs: { linux: 4119, darwin: 4203, win32: 5236 },
        },
      },
    },
    "arc inbox personal": {
      "caught-up": {
        small: {
          counts: { gitStarts: 13, decodes: 1, metadataParses: 2, contentParses: 2 },
          medianMs: { linux: 651, darwin: 604, win32: 1429 },
        },
        large: {
          counts: { gitStarts: 13, decodes: 1, metadataParses: 2, contentParses: 2 },
          medianMs: { linux: 647, darwin: 562, win32: 1437 },
        },
      },
    },
    "arc inbox timing-active-0000": {
      "caught-up": {
        small: {
          counts: { gitStarts: 13, decodes: 2, metadataParses: 152, contentParses: 2 },
          medianMs: { linux: 665, darwin: 620, win32: 1465 },
        },
        large: {
          counts: { gitStarts: 13, decodes: 3002, metadataParses: 1652, contentParses: 2 },
          medianMs: { linux: 1009, darwin: 884, win32: 1801 },
        },
      },
    },
    "arc inbox project": {
      "caught-up": {
        small: {
          counts: { gitStarts: 13, decodes: 1, metadataParses: 2, contentParses: 2 },
          medianMs: { linux: 653, darwin: 609, win32: 1419 },
        },
        large: {
          counts: { gitStarts: 13, decodes: 1, metadataParses: 2, contentParses: 2 },
          medianMs: { linux: 659, darwin: 711, win32: 1449 },
        },
      },
    },
  },
  tenFileFanOutMedianMs: { linux: 1966, darwin: 2850, win32: 8659 },
  reportedMedianPlatforms: ["darwin"],
  notKeptKinds: [],
};

type CountedEvent =
  | { readonly channel: "decode"; readonly payload: DecodeEvent }
  | { readonly channel: "metadata-parse"; readonly payload: MetadataParseEvent }
  | { readonly channel: "content-parse"; readonly payload: ContentParseEvent };

type StoreLatencyEvent = CountedEvent | { readonly channel: "projection-start" | "pull"; readonly payload: unknown };

interface StoreLatencyLocation {
  readonly command: string;
  readonly case: StoreCase;
  readonly size: StoreSize;
}

export interface StoreLatencyRun extends StoreLatencyLocation {
  readonly gitStarts: number;
  readonly events: readonly StoreLatencyEvent[];
}

/** the median bound for one measured location on one platform, if the table sets one */
export function storeLatencyMedianBound(
  location: StoreLatencyLocation, platform: NodeJS.Platform, bounds = storeLatencyBounds,
): number | undefined {
  return bounds.rows[location.command]?.[location.case]?.[location.size]?.medianMs?.[platform];
}

/** whether a command's median over its bound fails the timing run on one platform, rather than only being reported */
export function storeLatencyMedianBoundFails(platform: NodeJS.Platform, bounds = storeLatencyBounds): boolean {
  return !(bounds.reportedMedianPlatforms ?? []).includes(platform);
}

/** the ten-file fan-out's median bound on one platform, if the table sets one */
export function storeFanOutMedianBound(platform: NodeJS.Platform, bounds = storeLatencyBounds): number | undefined {
  return bounds.tenFileFanOutMedianMs?.[platform];
}

/** find count rows with no corresponding invocation in the measurement plan */
export function unmeasuredStoreLatencyCountRows(
  locations: readonly StoreLatencyLocation[], bounds: StoreLatencyBounds,
): readonly StoreLatencyLocation[] {
  const unmeasured: StoreLatencyLocation[] = [];
  for (const [command, cases] of Object.entries(bounds.rows)) {
    for (const runCase of storeCases) {
      for (const size of storeSizes) {
        if (cases[runCase]?.[size]?.counts && !locations.some(location =>
          location.command === command && location.case === runCase && location.size === size)) {
          unmeasured.push({ command, case: runCase, size });
        }
      }
    }
  }
  return unmeasured;
}

interface FailureAtCount extends StoreLatencyLocation {
  readonly metric: keyof StoreLatencyCounts;
  readonly count: number;
  readonly row: StoreLatencyCounts;
}

interface CountFailure extends FailureAtCount {
  readonly reason: "count-mismatch";
}

interface StartsFailure extends FailureAtCount {
  readonly reason: "starts-differ";
  readonly metric: "gitStarts";
  readonly otherSize: StoreSize;
  readonly otherCount: number;
  readonly otherRow: StoreLatencyCounts;
}

interface RepeatFailure extends FailureAtCount {
  readonly reason: "repeated-in-session";
  readonly event: CountedEvent;
  readonly occurrences: number;
}

interface UnkeptParseFailure extends FailureAtCount {
  readonly reason: "not-kept-in-session";
  readonly metric: "contentParses";
  readonly event: Extract<CountedEvent, { channel: "content-parse" }>;
}

interface MissingCountRowFailure extends StoreLatencyLocation {
  readonly reason: "missing-count-row";
}

export type StoreLatencyFailure = CountFailure | StartsFailure | RepeatFailure | UnkeptParseFailure | MissingCountRowFailure;

const eventMetrics = {
  decode: "decodes", "metadata-parse": "metadataParses", "content-parse": "contentParses",
} as const;
const metrics = ["gitStarts", "decodes", "metadataParses", "contentParses"] as const;

function isCountedEvent(event: StoreLatencyEvent): event is CountedEvent {
  return event.channel !== "projection-start" && event.channel !== "pull";
}

function measuredCounts(gitStarts: number, events: readonly CountedEvent[]): StoreLatencyCounts {
  const counts = { gitStarts, decodes: 0, metadataParses: 0, contentParses: 0 };
  for (const event of events) counts[eventMetrics[event.channel]] += 1;
  return counts;
}

function sessionKey({ channel, payload }: CountedEvent): string | undefined {
  if (payload.session === null) return undefined;
  switch (channel) {
    case "decode":
      return "key" in payload ? JSON.stringify([channel, payload.session, payload.key]) : undefined;
    case "metadata-parse":
      return JSON.stringify([channel, payload.session, payload.blobId]);
    case "content-parse":
      return JSON.stringify([channel, payload.session, payload.blobId,
        "kind" in payload ? ["kind", payload.kind] : ["check", payload.check]]);
  }
}

function sessionRepeats(events: readonly CountedEvent[]): { event: CountedEvent; occurrences: number }[] {
  const groups = new Map<string, { event: CountedEvent; occurrences: number }>();
  for (const event of events) {
    const key = sessionKey(event);
    if (key === undefined) continue;
    const group = groups.get(key);
    if (group) group.occurrences += 1;
    else groups.set(key, { event, occurrences: 1 });
  }
  return [...groups.values()].filter(group => group.occurrences > 1);
}

function decodeRecordKind(key: string): string | undefined {
  // a record's kind is in the serialized reference. archive-folder keys have no record reference.
  let input: unknown;
  try {
    input = JSON.parse(key);
  } catch {
    return undefined;
  }
  if (typeof input !== "object" || input === null || !("reference" in input)) return undefined;
  const { reference } = input;
  if (typeof reference !== "object" || reference === null || !("kind" in reference)) return undefined;
  return typeof reference.kind === "string" ? reference.kind : undefined;
}

function isNotKeptKind(event: CountedEvent, kinds: readonly KindId[]): boolean {
  if (kinds.length === 0) return false;
  if (event.channel === "content-parse") return "kind" in event.payload && kinds.includes(event.payload.kind);
  if (event.channel !== "decode" || !("key" in event.payload)) return false;
  const kind = decodeRecordKind(event.payload.key);
  return kinds.some(candidate => candidate === kind);
}

/** compare one invocation with its recorded counts. compare measured Git starts across sizes when both have count rows. */
export function compareStoreLatencyCounts(
  run: StoreLatencyRun, bounds = storeLatencyBounds, otherSizeGitStarts?: number,
): readonly StoreLatencyFailure[] {
  const { command, case: runCase, size } = run;
  const rows = bounds.rows[command]?.[runCase];
  const row = rows?.[size]?.counts;
  const location = { command, case: runCase, size };
  if (!row) return [{ ...location, reason: "missing-count-row" }];
  const events = run.events.filter(isCountedEvent);
  const counts = measuredCounts(run.gitStarts, events);
  const failures: StoreLatencyFailure[] = metrics.flatMap(metric => counts[metric] === row[metric] ? []
    : [{ ...location, reason: "count-mismatch", metric, count: counts[metric], row }]);
  const otherSize = size === "small" ? "large" : "small";
  const otherRow = rows[otherSize]?.counts;
  if (otherRow && otherSizeGitStarts !== undefined && counts.gitStarts !== otherSizeGitStarts) {
    failures.push({ ...location, reason: "starts-differ", metric: "gitStarts", count: counts.gitStarts, row,
      otherSize, otherCount: otherSizeGitStarts, otherRow });
  }
  for (const { event, occurrences } of sessionRepeats(events)) {
    if (isNotKeptKind(event, bounds.notKeptKinds)) continue;
    const metric = eventMetrics[event.channel];
    failures.push({ ...location, reason: "repeated-in-session", metric, count: counts[metric], row, event, occurrences });
  }
  for (const event of events) {
    if (event.channel !== "content-parse" || event.payload.session === null || event.payload.kept
        || isNotKeptKind(event, bounds.notKeptKinds)) continue;
    failures.push({ ...location, reason: "not-kept-in-session", metric: "contentParses", count: counts.contentParses, row, event });
  }
  return failures;
}

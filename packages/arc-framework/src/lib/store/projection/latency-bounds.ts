/** Recorded bounds for store CLI latency and count checks for measured runs. */
import type { KindId } from "../catalog.js";
import type { ContentParseEvent, DecodeEvent, MetadataParseEvent } from "../diagnostics.js";

type StoreSize = "small" | "large";
type StoreCase = "caught-up" | "long-idle";

interface StoreLatencyCounts {
  readonly gitStarts: number;
  readonly decodes: number;
  readonly metadataParses: number;
  readonly contentParses: number;
}

interface StoreLatencyRow {
  /** Counts are exact. A timing-only row has no counts to compare. */
  readonly counts?: StoreLatencyCounts;
  readonly medianMs?: Readonly<Partial<Record<NodeJS.Platform, number>>>;
}

type RowsBySize = Readonly<Partial<Record<StoreSize, StoreLatencyRow>>>;
type RowsByCase = Readonly<Partial<Record<StoreCase, RowsBySize>>>;

export interface StoreLatencyBounds {
  /** Rows indexed by command label, invocation case, and fixture size. */
  readonly rows: Readonly<Record<string, RowsByCase>>;
  readonly notKeptKinds: readonly KindId[];
}

export const storeLatencyBounds: StoreLatencyBounds = { rows: {}, notKeptKinds: [] };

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

export type StoreLatencyFailure = CountFailure | StartsFailure | RepeatFailure | UnkeptParseFailure;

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
  // A record's kind is in the serialized reference. Archive-folder keys have no record reference.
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

/** Compare one invocation with its recorded counts. Compare measured Git starts across sizes when both have count rows. */
export function compareStoreLatencyCounts(
  run: StoreLatencyRun, bounds = storeLatencyBounds, otherSizeGitStarts?: number,
): readonly StoreLatencyFailure[] {
  const { command, case: runCase, size } = run;
  const rows = bounds.rows[command]?.[runCase];
  const row = rows?.[size]?.counts;
  if (!row) return [];
  const location = { command, case: runCase, size };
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

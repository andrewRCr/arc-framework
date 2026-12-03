/** Recent projection costs. Persisted samples end before their final publication; external budgets time the complete operation. */
import { performance } from "node:perf_hooks";
import type { ProjectionIndex } from "./index-schema.js";
import type { ProjectionEnginePorts } from "./engine-ports.js";
import type { ProjectionRootState } from "./process-state.js";
import { projectionProcessState } from "./process-state.js";

/** The three operations whose recent median has an explicit projection cost bound. */
export type ProjectionTimingKey = "start" | "fan-out" | "materialization";
/** A complete recent window whose measured median exceeds its platform's bound. */
export interface ProjectionTripwire { readonly key: ProjectionTimingKey; readonly medianMs: number; readonly boundMs: number }

/**
 * Complete-operation acceptance limits, the separate raw start notice threshold, and two paired-difference limits, in
 * milliseconds.
 */
export interface ProjectionPerformanceBounds {
  readonly start: number;
  readonly startTripwire: number;
  readonly oneFileFanOut: number;
  readonly tenFileFanOut: number;
  readonly materialization: number;
  /** The median paired difference a no-change save may show over a large archive against a small one, hot files alike. */
  readonly saveArchiveGrowth: number;
  /**
   * The median paired increment one opened archived file may add to a no-change start. It is the start budget less the
   * slower calibration median.
   */
  readonly openedStartIncrement: number;
}

/** Use each platform's calibrated limits; one fan-out notice uses the ten-file bound. */
export function projectionPerformanceBounds(platform: NodeJS.Platform = process.platform): ProjectionPerformanceBounds {
  if (platform === "win32") return { start: 145, startTripwire: 200, oneFileFanOut: 2800, tenFileFanOut: 6000, materialization: 8000,
    saveArchiveGrowth: 10, openedStartIncrement: 37.6 };
  if (platform === "darwin") return { start: 45, startTripwire: 60, oneFileFanOut: 600, tenFileFanOut: 2800, materialization: 4000,
    saveArchiveGrowth: 10, openedStartIncrement: 12.96 };
  // A whole repository's start, measured at 44-50 ms over about 1,400 projected files, sits well above the fixture's
  // calibrated budget, so Linux's notice is set from that measurement rather than from the budget.
  return { start: 20, startTripwire: 60, oneFileFanOut: 300, tenFileFanOut: 750, materialization: 1500,
    saveArchiveGrowth: 5, openedStartIncrement: 5.36 };
}

const keys: readonly ProjectionTimingKey[] = ["start", "fan-out", "materialization"];
const labels: Record<ProjectionTimingKey, string> = { start: "command start", "fan-out": "fan-out", materialization: "full materialization" };

/** Read a monotonic clock, overridable at the time boundary. */
export function projectionTimingNow(ports: Pick<ProjectionEnginePorts, "now">): number { return ports.now === undefined ? performance.now() : ports.now(); }

/** Retain only the newest nine samples without writing an index or changing another operation's history. */
export function recordProjectionTiming(index: ProjectionIndex, key: ProjectionTimingKey, elapsed: number): ProjectionIndex {
  return { ...index, tripwires: { ...index.tripwires, [key]: [...(index.tripwires[key] ?? []).slice(-8), Math.max(0, elapsed)] } };
}

/** Wait for a complete nine-sample median so an isolated stall cannot trigger a notice. */
export function projectionTripwires(tripwires: ProjectionIndex["tripwires"], platform: NodeJS.Platform = process.platform): readonly ProjectionTripwire[] {
  const limits = projectionPerformanceBounds(platform);
  const bounds = { start: limits.startTripwire, "fan-out": limits.tenFileFanOut, materialization: limits.materialization };
  return keys.flatMap(key => {
    const values = tripwires[key];
    if (!Array.isArray(values) || values.length !== 9 || !values.every(value => typeof value === "number" && Number.isFinite(value) && value >= 0)) return [];
    const medianMs = [...values].sort((a, b) => a - b)[4];
    return medianMs !== undefined && medianMs > bounds[key] ? [{ key, medianMs, boundMs: bounds[key] }] : [];
  });
}

/** Use the same measured median and bound in command notices and status. */
export function formatProjectionTripwire(tripwire: ProjectionTripwire): string {
  return `${labels[tripwire.key]} median ${tripwire.medianMs.toFixed(1)} ms exceeds ${tripwire.boundMs} ms.`;
}

/** Announce only successfully published timing history, once per message in the current command. */
export function reportProjectionTripwires(root: Pick<ProjectionRootState, "checkout">, index: ProjectionIndex): void {
  const notices = projectionProcessState().notices;
  for (const tripwire of projectionTripwires(index.tripwires)) {
    const message = `${root.checkout}: ${formatProjectionTripwire(tripwire)}`;
    if (!notices.includes(message)) notices.push(message);
  }
}

interface TimingAdjustment {
  runnerFactor: number;
  requireRawOverBound?: boolean;
}

export function projectionTimingFailure(medianMs: number, boundMs: number | undefined, caseName: string,
  adjustment?: TimingAdjustment): string | undefined {
  if (boundMs === undefined) return undefined;
  if (adjustment === undefined) {
    return medianMs > boundMs ? `${caseName} median ${medianMs} ms exceeds its ${boundMs} ms bound.` : undefined;
  }
  const { runnerFactor, requireRawOverBound } = adjustment;
  if (!Number.isFinite(runnerFactor) || runnerFactor <= 0) throw new Error(`${caseName} has no valid runner factor.`);
  const adjusted = medianMs / runnerFactor;
  if (adjusted <= boundMs || (requireRawOverBound && medianMs <= boundMs)) return undefined;
  return `${caseName} raw median ${medianMs} ms, adjusted median ${adjusted.toFixed(2)} ms, `
    + `bound ${boundMs} ms, runner factor ${runnerFactor.toFixed(3)}.`;
}

export function projectionRunnerFactor(workloadMs: number | undefined, referenceMs: number, group: string): number {
  if (workloadMs === undefined || !Number.isFinite(workloadMs) || workloadMs <= 0) {
    throw new Error(`Cannot calculate the ${group} runner factor without a positive Git and Node measurement.`);
  }
  return workloadMs / referenceMs;
}

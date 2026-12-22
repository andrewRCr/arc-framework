export function projectionTimingFailure(medianMs: number, boundMs: number | undefined, caseName: string): string | undefined {
  if (boundMs !== undefined && medianMs > boundMs) {
    return `${caseName} median ${medianMs} ms exceeds its ${boundMs} ms bound.`;
  }
  return undefined;
}

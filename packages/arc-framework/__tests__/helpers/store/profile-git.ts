/** Read the Git processes observed via Trace2 in a profiled store file. */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

function startTime(line: string): number | undefined {
  // Git writes one compact JSON event per line; parse only start events
  if (!line.includes('"event":"start"')) return undefined;
  const event: unknown = JSON.parse(line);
  if (typeof event !== "object" || event === null || !("time" in event) || typeof event.time !== "string") return undefined;
  // Date.parse truncates the fractional milliseconds that distinguish short setup calls
  const subMillisecond = Number(/^.*\.\d{3}(\d+)Z$/u.exec(event.time)?.[1]?.padEnd(3, "0") ?? 0) / 1000;
  return Date.parse(event.time) + subMillisecond;
}

/** Read one timestamp per Git Trace2 start, ordered for attribution to the file's serial cases. */
export function readGitStarts(directory: string): number[] {
  const starts: number[] = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    if (!entry.isFile() || entry.name === "git-trace2-discard") continue;
    for (const line of readFileSync(join(directory, entry.name), "utf8").split("\n")) {
      const time = startTime(line);
      if (time !== undefined && Number.isFinite(time)) starts.push(time);
    }
  }
  return starts.sort((a, b) => a - b);
}

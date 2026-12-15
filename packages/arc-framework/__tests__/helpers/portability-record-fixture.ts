import type { PortabilityRecord, PortabilityShard } from "../../src/lib/portability-record.js";
import type { Platform } from "../../src/lib/portability-verdict/reports.js";

export function shardRecord(platform: Platform, index = 1, count = 1,
  evidence: Partial<Pick<PortabilityRecord, "tasks" | "runErrors">> = {},
): PortabilityRecord & { shard: PortabilityShard } {
  return {
    schemaVersion: 1, platform: platform === "Windows" ? "win32" : "darwin", shard: { index, count },
    tasks: [], runErrors: [], ...evidence,
  };
}

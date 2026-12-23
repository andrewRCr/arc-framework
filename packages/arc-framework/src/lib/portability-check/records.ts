/** read shard archives and measure coverage from the selected last attempts */

import { PORTABILITY_RECORD_FILE, parsePortabilityRecord,
  type PortabilityRecord, type PortabilityShard } from "../portability-record.js";
import { reportArtifact, type Platform, type ReportArtifact } from "../portability-verdict/reports.js";
import type { CheckPort } from "./gather.js";

const platforms = ["Windows", "macOS"] as const;

type ShardRecord = PortabilityRecord & { readonly shard: PortabilityShard };

/** the last attempt that ran each shard job, keyed by platform and shard number */
export type LastAttempts = Readonly<Record<Platform, ReadonlyMap<number, number>>>;

interface Coverage {
  readonly recorded: number;
  readonly counts: readonly number[];
}

/** the parsed records keyed by platform, shard number, and attempt, with coverage and input problems */
export interface ShardEvidence {
  readonly records: Readonly<Record<Platform, ReadonlyMap<number, ReadonlyMap<number, ShardRecord>>>>;
  readonly lastAttempts: LastAttempts;
  readonly coverage: Readonly<Record<Platform, Coverage>>;
  readonly problems: readonly string[];
}

function parseRecord(artifact: ReportArtifact, text: string | undefined): ShardRecord | string {
  if (text === undefined) return `is missing ${PORTABILITY_RECORD_FILE}`;
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return "invalid JSON";
  }
  const record = parsePortabilityRecord(value);
  if (record === null) return "invalid record";
  const platform = artifact.os === "Windows" ? "win32" : "darwin";
  const { shard } = record;
  if (record.platform !== platform || shard === null || String(shard.index) !== artifact.shard) {
    return "record platform or shard does not match the archive name";
  }
  return { ...record, shard };
}

function shardLabel(os: Platform, shard: number, attempt: number): string {
  return `${os} shard ${shard}, attempt ${attempt}`;
}

function missingRange(os: Platform, from: number, through: number): string {
  return from === through ? `${os} shard ${from}: missing` : `${os} shards ${from}–${through}: missing`;
}

function platformCoverage(os: Platform, latest: readonly ShardRecord[], problems: string[]): Coverage {
  const counts = [...new Set(latest.map(record => record.shard.count))].sort((left, right) => left - right);
  const end = counts.at(-1);
  if (end === undefined) {
    problems.push(`${os}: no shard records`);
  } else {
    if (counts.length > 1) problems.push(`${os}: shard counts disagree (${counts.join(", ")})`);
    let next = 1;
    for (const shard of latest.map(record => record.shard.index).sort((left, right) => left - right)) {
      if (next < shard) problems.push(missingRange(os, next, shard - 1));
      next = shard + 1;
    }
    if (next <= end) problems.push(missingRange(os, next, end));
  }
  return { recorded: latest.length, counts };
}

function readCoverage(records: ShardEvidence["records"], last: LastAttempts, problems: string[]): ShardEvidence["coverage"] {
  function coverage(os: Platform): Coverage {
    const latest = [...last[os]].flatMap(([shard, attempt]) => {
      const record = records[os].get(shard)?.get(attempt);
      return record === undefined ? [] : [record];
    });
    return platformCoverage(os, latest, problems);
  }
  return { Windows: coverage("Windows"), macOS: coverage("macOS") };
}

function missingArchives(last: LastAttempts, artifacts: readonly ReportArtifact[]): string[] {
  const present = new Set(artifacts.map(({ os, shard, attempt }) => shardLabel(os, Number(shard), attempt)));
  return platforms.flatMap(os => [...last[os]].flatMap(([shard, attempt]) => {
    const label = shardLabel(os, shard, attempt);
    return present.has(label) ? [] : [`${label}: no shard archive`];
  }));
}

/** read the shard records and report any invalid or missing evidence */
export function readShardRecords(id: string, port: Pick<CheckPort, "artifacts" | "download">,
  lastAttempts: LastAttempts, latestAttempt: number): ShardEvidence {
  const artifacts = port.artifacts(id).flatMap(({ name, expired }) => {
    const report = reportArtifact(name, "nightly");
    if (report === undefined || report.shard === "timing" || report.attempt > latestAttempt) {
      return [];
    }
    return [{ ...report, expired, fileName: PORTABILITY_RECORD_FILE }];
  });
  const available = artifacts.filter(artifact => !artifact.expired);
  const downloaded = available.length === 0 ? new Map<string, string>() : port.download(id, available, true);
  const records = { Windows: new Map<number, Map<number, ShardRecord>>(), macOS: new Map<number, Map<number, ShardRecord>>() };
  const problems = missingArchives(lastAttempts, artifacts);
  for (const artifact of artifacts) {
    const record = artifact.expired ? "shard archive expired" : parseRecord(artifact, downloaded.get(artifact.name));
    if (typeof record === "string") {
      problems.push(`${artifact.name}: ${record}`);
    } else {
      const platform = records[artifact.os];
      const attempts = platform.get(record.shard.index) ?? new Map<number, ShardRecord>();
      attempts.set(artifact.attempt, record);
      platform.set(record.shard.index, attempts);
    }
  }
  const coverage = readCoverage(records, lastAttempts, problems);
  return { records, lastAttempts, coverage, problems };
}

/** iterate the records of all read attempts with their locations */
export function* shardRecords(evidence: ShardEvidence): Iterable<{
  os: Platform; shard: number; attempt: number; record: ShardRecord;
}> {
  for (const os of platforms) {
    for (const [shard, attempts] of evidence.records[os]) {
      for (const [attempt, record] of attempts) yield { os, shard, attempt, record };
    }
  }
}

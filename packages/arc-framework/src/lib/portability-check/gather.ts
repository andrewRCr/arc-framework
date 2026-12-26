/** read a whole-suite run at a stable attempt */
import { KNOWN_FAILURES_FILE, readKnownFailures, type KnownFailureEntry } from "../portability-known-failures.js";
import type { WholeSuitePort } from "../../scripts/portability-verdict.js";
import type { Platform } from "../portability-verdict/reports.js";
import { readShardRecords, type LastAttempts, type ShardEvidence } from "./records.js";

/** the shared run evidence and checkout reads used by the whole-suite check */
export type CheckPort = Pick<WholeSuitePort, "run" | "jobs" | "artifacts" | "download" | "knownFailuresAt" | "checkoutHead" | "earlierNightlies">;

interface GatheredPortability extends PortabilityInput {
  readonly scheduledNightly: boolean;
  readonly createdAt: string;
}

/** the validated evidence for a whole-suite run */
export interface PortabilityInput extends ShardEvidence {
  readonly id: string;
  readonly head: string;
  readonly checkoutHead: string;
  readonly latestAttempt: number;
  readonly knownFailures: readonly KnownFailureEntry[];
}

const nightly = ".github/workflows/full-portability.yml";
const ci = ".github/workflows/ci.yml";
const shardName = /^(Measure full portability|Full portability) \((windows-latest|macos-latest), ([1-9]\d*)\/[1-9]\d*\)$/u;

type Job = ReturnType<CheckPort["jobs"]>[number];
type ShardJob = Job & { os: Platform; shard: number };

/** select the run's whole-suite shard jobs across attempts */
export function shardJobs(id: string, port: Pick<CheckPort, "jobs">, run: Run): ShardJob[] {
  const prefix = run.path === ci ? "Measure full portability" : "Full portability";
  return port.jobs(id, run.run_attempt).flatMap(job => {
    const match = shardName.exec(job.name);
    const shard = Number(match?.[3]);
    if (match?.[1] !== prefix || !Number.isSafeInteger(shard)) return [];
    const os: Platform = match[2] === "windows-latest" ? "Windows" : "macOS";
    return [{ ...job, os, shard }];
  });
}

/** leave out the jobs GitHub lists again under a later attempt that did not run them, which keep their start time */
export function jobsThatRan<T extends { name: string; attempt: number; started_at?: string | null | undefined }>(jobs: readonly T[]): T[] {
  return jobs.filter(({ name, attempt, started_at }) => started_at === undefined
    || !jobs.some(earlier => earlier.name === name && earlier.attempt === attempt - 1 && earlier.started_at === started_at));
}

/** find the last attempt that ran each shard */
export function lastShardAttempts(shards: readonly ShardJob[]): LastAttempts {
  const last = { Windows: new Map<number, number>(), macOS: new Map<number, number>() };
  for (const { os, shard, attempt } of jobsThatRan(shards)) last[os].set(shard, Math.max(attempt, last[os].get(shard) ?? 0));
  return last;
}

function knownFailuresAt(port: CheckPort, head: string): readonly KnownFailureEntry[] {
  const text = port.knownFailuresAt(head);
  if (text === undefined) throw new Error(`${KNOWN_FAILURES_FILE} is absent at ${head}.`);
  const list = readKnownFailures(text);
  if (!list.ok) throw new Error(`Cannot read ${KNOWN_FAILURES_FILE} at ${head}: ${list.problems.join("; ")}`);
  return list.entries;
}

type Run = ReturnType<CheckPort["run"]>;

function readAttempt(id: string, port: CheckPort, run: Run): GatheredPortability {
  if (run.path !== nightly && run.path !== ci) throw refusedRun(id);
  const shards = shardJobs(id, port, run);
  if (run.path === ci && shards.length === 0) throw refusedRun(id);
  const pending = shards.find(job => job.attempt === run.run_attempt && job.status !== "completed");
  if (pending !== undefined) {
    throw new Error(`Run ${id}, attempt ${run.run_attempt}, has an incomplete shard: ${pending.name} (${pending.status}). Wait and retry.`);
  }
  const evidence = readShardRecords(id, port, lastShardAttempts(shards), run.run_attempt);
  return {
    ...evidence,
    id,
    head: run.head_sha,
    scheduledNightly: run.path === nightly && run.event === "schedule" && run.head_branch === "main",
    createdAt: run.created_at,
    latestAttempt: run.run_attempt,
    knownFailures: knownFailuresAt(port, run.head_sha),
    checkoutHead: port.checkoutHead(),
  };
}

function refusedRun(id: string): Error {
  return new Error(`Run ${id} is not a whole-suite portability run. Pass a full-portability.yml run or a ci.yml run with whole-suite shards.`);
}

function readSnapshot(id: string, port: CheckPort, run: Run): { input: GatheredPortability } | { error: unknown } {
  try {
    return { input: readAttempt(id, port, run) };
  } catch (error) {
    return { error };
  }
}

/** gather the latest stable whole-suite attempt and all its evidence */
export function gatherPortability(id: string, port: CheckPort): GatheredPortability {
  let run = port.run(id);
  for (let read = 0; read < 3; read++) {
    const snapshot = readSnapshot(id, port, run);
    const latest = port.run(id);
    if (latest.run_attempt === run.run_attempt) {
      if ("error" in snapshot) throw snapshot.error;
      return snapshot.input;
    }
    run = latest;
  }
  throw new Error(`Run ${id}'s attempt kept changing during the read. Wait for the rerun and retry.`);
}

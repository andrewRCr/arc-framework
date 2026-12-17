/** read the two preceding scheduled nightlies within a shared time budget */

import { lastShardAttempts, shardJobs, type CheckPort } from "./gather.js";
import { readShardRecords, type ShardEvidence } from "./records.js";

const historyBudgetMs = 5 * 60 * 1000;

type ListedNight = ReturnType<CheckPort["earlierNightlies"]>[number];
type RunState = Omit<ListedNight, "id">;

interface Predecessor {
  readonly id: string;
  readonly evidence: ShardEvidence;
  confirmed: boolean;
}

/** the predecessor evidence in listing order, with gaps for unreadable nights */
export interface NightlyHistory {
  readonly predecessors: readonly (Predecessor | undefined)[];
  readonly reasons: readonly string[];
}

type HistoryPort = Pick<CheckPort, "earlierNightlies" | "run" | "jobs" | "artifacts" | "download">;
type BoundedPort = Omit<HistoryPort, "earlierNightlies"> & {
  earlierNightlies(createdBefore: string): readonly ListedNight[];
};

class HistoryBudgetExceeded extends Error {
  constructor() {
    super("history read outran its budget");
  }
}

function boundedPort(port: HistoryPort, now: () => number): BoundedPort {
  const deadline = now() + historyBudgetMs;
  function remaining(): number {
    const timeout = Math.floor(deadline - now());
    if (timeout <= 0) throw new HistoryBudgetExceeded();
    return timeout;
  }
  function read<T>(command: (timeout: number) => T): T {
    const timeout = remaining();
    try {
      return command(timeout);
    } catch (error) {
      if (error instanceof Error && "code" in error && error.code === "ETIMEDOUT") throw new HistoryBudgetExceeded();
      throw error;
    } finally {
      remaining();
    }
  }
  return {
    earlierNightlies: createdBefore => read(timeout => port.earlierNightlies(createdBefore, timeout)),
    run: id => read(timeout => port.run(id, timeout)),
    jobs: (id, attempts) => read(timeout => port.jobs(id, attempts, timeout)),
    artifacts: id => read(timeout => port.artifacts(id, timeout)),
    download: (id, artifacts, allowMissingFile) => read(timeout => port.download(id, artifacts, allowMissingFile, timeout)),
  };
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function listNightlies(port: BoundedPort, createdAt: string): readonly ListedNight[] {
  try {
    return port.earlierNightlies(createdAt);
  } catch (error) {
    if (error instanceof HistoryBudgetExceeded) throw error;
    throw new Error(`listing failed: ${message(error)}`, { cause: error });
  }
}

function unavailable(id: string, run: RunState): string[] {
  const reasons: string[] = [];
  if (run.status !== "completed") reasons.push(`run ${id} unfinished (${run.status})`);
  if (run.conclusion === "cancelled") reasons.push(`run ${id} cancelled`);
  if (run.run_attempt !== 1) reasons.push(`run ${id} rerun (attempt ${run.run_attempt})`);
  return reasons;
}

function changed(before: RunState, after: RunState): boolean {
  return before.status !== after.status || before.conclusion !== after.conclusion || before.run_attempt !== after.run_attempt;
}

function readPredecessor<T>(id: string, reasons: string[], read: () => T): T | undefined {
  try {
    return read();
  } catch (error) {
    if (error instanceof HistoryBudgetExceeded) throw error;
    reasons.push(`run ${id} unreadable: ${message(error)}`);
    return undefined;
  }
}

function readNight(listed: ListedNight, port: BoundedPort, reasons: string[]): Predecessor | undefined {
  const { id } = listed;
  const ineligible = unavailable(id, listed);
  reasons.push(...ineligible);
  if (ineligible.length > 0) return undefined;
  return readPredecessor(id, reasons, () => {
    const run = port.run(id);
    if (changed(listed, run)) {
      const reasonsNow = unavailable(id, run);
      reasons.push(...(reasonsNow.length === 0 ? [`run ${id} changed when read again`] : reasonsNow));
      return undefined;
    }
    const evidence = readShardRecords(id, port, lastShardAttempts(shardJobs(id, port, run)), 1);
    if (evidence.problems.length > 0) throw new Error(evidence.problems.join("; "));
    return { id, evidence, confirmed: false };
  });
}

function confirmNight(listed: ListedNight, night: Predecessor | undefined, port: BoundedPort, reasons: string[]): void {
  if (night === undefined) return;
  const run = readPredecessor(night.id, reasons, () => port.run(night.id));
  if (run === undefined) return;
  if (changed(listed, run)) reasons.push(`run ${night.id} changed when read again`);
  else night.confirmed = true;
}

/** read and confirm the preceding scheduled nights for a single-attempt nightly */
export function readNightlyHistory(input: { scheduledNightly: boolean; latestAttempt: number; createdAt: string },
  port: HistoryPort, now: () => number): NightlyHistory {
  const predecessors: (Predecessor | undefined)[] = [];
  const reasons: string[] = [];
  if (!input.scheduledNightly) return { predecessors, reasons };
  if (input.latestAttempt !== 1) return { predecessors, reasons: ["this run was rerun"] };
  try {
    const bounded = boundedPort(port, now);
    const listing = listNightlies(bounded, input.createdAt);
    if (listing.length < 2) reasons.push("fewer than two earlier scheduled nightlies");
    else {
      for (const listed of listing) predecessors.push(readNight(listed, bounded, reasons));
      for (const [index, listed] of listing.entries()) confirmNight(listed, predecessors[index], bounded, reasons);
    }
  } catch (error) {
    reasons.push(message(error));
  }
  return { predecessors, reasons };
}

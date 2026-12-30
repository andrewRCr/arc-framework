/**
 * Barrier-synchronized spawn harness for the true-race e2e smokes.
 *
 * Spawns a set of {@link race-worker} processes for one round, holds them at a
 * shared file barrier until every one is set up, then releases them together so
 * their guarded writes contend as tightly as real concurrent ARC processes
 * would. The barrier (rather than relying on spawn timing) is what makes the
 * race reliable despite variable `tsx` start-up jitter: a worker that boots
 * slowly still joins the contended window instead of running alone.
 *
 * The worker is launched via `node --import tsx` so it imports the guard
 * primitives straight from source — the same transpile path the unit and
 * integration tiers run through. The spawn `cwd` is the package root (so `tsx`
 * resolves from the workspace `node_modules`); the repo under test is passed to
 * the worker as an explicit argument, never inherited from `cwd`.
 *
 * @module
 */

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { TestTimeLimitError } from "../helpers/test-time-limit-error.js";

import { timeLimit, type TimeLimit } from "../helpers/time-limit.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const WORKER_PATH = resolve(HERE, "race-worker.ts");
const PACKAGE_ROOT = resolve(HERE, "../..");

/** Captured outcome of a single spawned worker. */
export interface WorkerResult {
  stdout: string;
  stderr: string;
  exitCode: number;
}

/**
 * Per-worker invocation: the leading guard-specific arguments
 * `[guard, repoDir, identity, ...extra]`. The harness injects the shared
 * `barrierDir`, the per-worker `workerId`, and the barrier backstop into the full argv.
 */
export type WorkerArgs = string[];

/** Tuning for {@link runRound}; every field has a safe default. */
export interface RunRoundOptions {
  /** Bounded wait (ms) for all workers to reach the barrier before releasing. */
  readyTimeoutMs?: TimeLimit;
  /** Poll interval (ms) while waiting on readiness. */
  pollMs?: number;
}

const DEFAULT_READY_TIMEOUT_MS = timeLimit("derived29193ms");
// a worker's backstop for a reap the harness misses, above the readiness limit so a healthy round never ends there
const BARRIER_WAIT_TIMEOUT_MS = timeLimit("derived43790ms");
const DEFAULT_POLL_MS = 5;

/**
 * Run one race round: spawn every worker, wait until all have signalled
 * readiness (or have exited early), drop the `go` file to release them
 * simultaneously, and resolve once all have finished.
 *
 * Never rejects on a worker failure — a failed worker surfaces in its
 * {@link WorkerResult} (non-zero `exitCode`, captured `stderr`) so the caller
 * asserts on it. Only an inability to set up the round itself throws.
 *
 * @param workers - One {@link WorkerArgs} per process to spawn.
 * @param options - Optional readiness-wait tuning.
 * @returns The workers' results, index-aligned with `workers`.
 */
export async function runRound(
  workers: WorkerArgs[],
  options: RunRoundOptions = {},
): Promise<WorkerResult[]> {
  const readyTimeoutMs = options.readyTimeoutMs ?? DEFAULT_READY_TIMEOUT_MS;
  const pollMs = options.pollMs ?? DEFAULT_POLL_MS;
  const barrierDir = await mkdtemp(join(tmpdir(), "arc-race-barrier-"));

  const children: ChildProcess[] = [];
  const results: Promise<WorkerResult>[] = [];
  let outputDeadline: ReturnType<typeof setTimeout> | undefined;
  try {
    const done = new Array<boolean>(workers.length).fill(false);
    workers.forEach((args, index) => {
      // args is [guard, repoDir, identity, ...extra]; inject the shared barrier dir, the per-worker id and the barrier
      // backstop after the identity. Slices stay string[] (no indexed access) so this type-checks under
      // noUncheckedIndexedAccess.
      const fullArgs = [...args.slice(0, 3), barrierDir, String(index), String(BARRIER_WAIT_TIMEOUT_MS), ...args.slice(3)];
      const { child, result } = spawnWorker(fullArgs);
      children.push(child);
      // a worker that exits or cannot start can no longer arrive at the barrier
      const markDone = () => { done[index] = true; };
      child.once("exit", markDone);
      child.once("error", markDone);
      void result.catch(() => {});
      results.push(result);
    });

    outputDeadline = setTimeout(() => {
      for (const child of children) {
        if (child.exitCode === null && child.signalCode === null) continue;
        child.stdout?.destroy();
        child.stderr?.destroy();
      }
    }, readyTimeoutMs);
    const unready = await waitForReady(barrierDir, workers.length, done, readyTimeoutMs, pollMs)
      .then(() => undefined, (error: unknown) => error instanceof Error ? error : new Error(String(error)));
    if (unready !== undefined) {
      // a worker that already failed is the round's failure, not its slower peer's time limit, so it carries neither
      // that limit nor its message, which a failure report reads as a time limit
      const failed = await failedBeforeBarrier(results, done);
      if (failed === undefined) throw unready;
      throw new Error(`true-race worker ${String(failed.index)} ${failed.outcome} before the barrier `
        + `while a peer never reached it:\n${failed.output}`);
    }
    await writeFile(join(barrierDir, "go"), "1", "utf-8");
    return await Promise.all(results);
  } finally {
    clearTimeout(outputDeadline);
    // workers still waiting for `go` would be stranded when the barrier directory is removed
    for (const child of children) {
      if (child.exitCode === null && child.signalCode === null) child.kill("SIGKILL");
      child.stdout?.destroy();
      child.stderr?.destroy();
    }
    await Promise.allSettled(results);
    await rm(barrierDir, { recursive: true, force: true });
  }
}

/**
 * the first worker that exited nonzero or could not start before the barrier, read within a bounded wait for its
 * output to close
 */
async function failedBeforeBarrier(
  results: readonly Promise<WorkerResult>[], done: readonly boolean[],
): Promise<{ index: number; outcome: string; output: string } | undefined> {
  for (const [index, result] of results.entries()) {
    if (!done[index]) continue;
    let timer: ReturnType<typeof setTimeout> | undefined;
    // a worker that could not start wrote no output, so its launch error stands in for it
    const failure = result.then(({ exitCode, stderr }) => exitCode === 0 ? undefined
      : { outcome: `exited ${String(exitCode)}`, output: stderr },
    (error: unknown) => ({ outcome: "could not start",
      output: error instanceof Error ? error.message : String(error) }));
    const settled = await Promise.race([failure,
      new Promise<undefined>(resolveWait => { timer = setTimeout(() => { resolveWait(undefined); }, timeLimit("derived2563ms")); })]);
    clearTimeout(timer);
    if (settled !== undefined) return { ...settled, index };
  }
  return undefined;
}

/**
 * Spawn one `node --import tsx race-worker.ts …` process. Returns the live child
 * handle (so the harness can reap it on a bail-out) alongside the promise of its
 * captured output.
 */
function spawnWorker(args: string[]): { child: ChildProcess; result: Promise<WorkerResult> } {
  const child = spawn(
    process.execPath,
    ["--import", "tsx", WORKER_PATH, ...args],
    { cwd: PACKAGE_ROOT, stdio: ["ignore", "pipe", "pipe"] },
  );
  const result = new Promise<WorkerResult>((resolveResult, reject) => {
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk: Buffer) => { stdout += chunk.toString(); });
    child.stderr.on("data", (chunk: Buffer) => { stderr += chunk.toString(); });
    child.on("error", reject);
    child.on("close", (code, signal) => {
      // A worker killed by a signal exits with a null code; coercing that to 0
      // would pass it off as a clean run. Treat a signalled exit as a failure and
      // annotate the captured stderr so the cause is visible in the assertion.
      const exitCode = code ?? (signal ? 1 : 0);
      const annotatedStderr = signal
        ? `${stderr}\n[worker terminated by signal ${signal}]`
        : stderr;
      resolveResult({ stdout, stderr: annotatedStderr, exitCode });
    });
  });
  return { child, result };
}

/**
 * Block until every worker is accounted for — each has either dropped its
 * `ready.<i>` marker or exited early (a setup failure that will never ready) —
 * then return so the caller releases the barrier. A worker that failed before the
 * barrier is accounted (via `done`) and surfaces as a non-zero result, not a
 * deadlock.
 *
 * If the bounded wait elapses while any worker is still neither ready nor exited,
 * the round never reached a true contended window — releasing the barrier anyway
 * would let the smoke pass hollowly. Throw instead, naming the stragglers, so the
 * round fails loudly rather than silently under-racing.
 */
async function waitForReady(
  barrierDir: string,
  count: number,
  done: readonly boolean[],
  timeoutMs: number,
  pollMs: number,
): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    let accounted = 0;
    const missing: number[] = [];
    for (let i = 0; i < count; i++) {
      if (done[i] || existsSync(join(barrierDir, `ready.${String(i)}`))) accounted++;
      else missing.push(i);
    }
    if (accounted === count) return;
    if (Date.now() >= deadline) {
      throw new TestTimeLimitError(
        `true-race barrier timed out after ${String(timeoutMs)}ms: `
        + `worker(s) ${missing.join(", ")} never reached the barrier (no ready marker, not exited)`,
      );
    }
    await new Promise((r) => setTimeout(r, pollMs));
  }
}

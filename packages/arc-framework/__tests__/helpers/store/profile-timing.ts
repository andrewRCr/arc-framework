/** Measure setup intervals for the currently profiled store case or suite. */
import { AsyncLocalStorage } from "node:async_hooks";
import { performance } from "node:perf_hooks";

export interface ProfileInterval {
  start: number;
  end: number;
}

export interface StoreTiming {
  start: number;
  end: number;
  setup: ProfileInterval[];
}

const setupIntervals = new AsyncLocalStorage<ProfileInterval[]>();

/** Read the monotonic clock on the same epoch as Git's trace timestamps. */
export function profileNow(): number {
  return performance.timeOrigin + performance.now();
}

/** Run a case, attempt or suite with its own setup interval collection. */
export async function withStoreTiming<T>(timing: StoreTiming, run: () => Promise<T>): Promise<T> {
  timing.start = profileNow();
  try {
    return await setupIntervals.run(timing.setup, run);
  } finally {
    timing.end = profileNow();
  }
}

function startSetup(): () => void {
  const intervals = setupIntervals.getStore();
  if (intervals === undefined) return () => {};
  const start = profileNow();
  return () => { intervals.push({ start, end: profileNow() }); };
}

/** Time a fixture builder or hook while preserving its return value and sync or async behavior. */
export function timeStoreSetup<T>(run: () => T): T {
  if (setupIntervals.getStore() === undefined) return run();
  const finish = startSetup();
  try {
    const result = run();
    if (result instanceof Promise) void result.then(finish, finish);
    else finish();
    return result;
  } catch (error) {
    finish();
    throw error;
  }
}

/** Time an around hook before and after its continuation. */
export function timeStoreAround<T>(hook: (next: () => Promise<void>) => T, run: () => Promise<void>): T {
  let finish = startSetup();
  const next = async () => {
    finish();
    finish = () => {};
    try {
      await run();
    } finally {
      finish = startSetup();
    }
  };
  const finishHook = () => { finish(); };
  try {
    const result = hook(next);
    if (result instanceof Promise) void result.then(finishHook, finishHook);
    else finishHook();
    return result;
  } catch (error) {
    finishHook();
    throw error;
  }
}

/** Merge overlapping setup work so nested and parallel builders contribute wall time once. */
export function mergeSetup(intervals: readonly ProfileInterval[]): ProfileInterval[] {
  const merged: ProfileInterval[] = [];
  for (const interval of [...intervals].sort((a, b) => a.start - b.start)) {
    const last = merged.at(-1);
    if (last !== undefined && last.end >= interval.start) last.end = Math.max(last.end, interval.end);
    else merged.push({ ...interval });
  }
  return merged;
}

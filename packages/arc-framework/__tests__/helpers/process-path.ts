let lastRun: Promise<unknown> = Promise.resolve();

/**
 * run with this process's PATH set to `path`, then restore it
 *
 * a test cut at its time limit leaves its run going, and two runs would change one process's PATH, so each run starts
 * only once the one before it has ended. a run whose `signal` aborted before its turn runs nothing.
 */
export function runWithPath<T>(path: string, run: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  const result = lastRun.then(async () => {
    // a run whose case was cut while it waited must not change the PATH the next case runs with
    signal?.throwIfAborted();
    const previous = process.env.PATH;
    process.env.PATH = path;
    try {
      return await run();
    } finally {
      if (previous === undefined) delete process.env.PATH;
      else process.env.PATH = previous;
    }
  });
  lastRun = result.catch(() => undefined);
  return result;
}

/** The projection lock: one per worktree, serializing the projection's reads and writes in it. */
import { randomBytes } from "node:crypto";
import { link, readFile, unlink, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  acquireAdvisoryLock, AdvisoryLockTimeoutError, classifyAdvisoryLockRead, releaseAdvisoryLockConfirmed, renewAdvisoryLock,
  type AdvisoryLockContention, type AdvisoryLockHandle, type AdvisoryLockOptions,
} from "../../advisory-lock.js";
import { createAtomicFileCreator } from "../../fs.js";
import { NATIVE_LEASE_PROCESS, type LeaseProcessDependencies } from "../../lease-process.js";
import {
  ADVISORY_LEASE_DURATION_MS, withRenewableLease, type RenewableLeaseDependencies,
} from "../../renewable-lease.js";
import { ensureProjectionStateFolder, type ProjectionLocation } from "./location.js";
import { ProjectionPartitionMismatch } from "./index-memory.js";

/** The lockfile's name in the state folder. */
export const PROJECTION_LOCK_FILE = "lock";

/** How long fan-out and a command's end wait for a worktree's lock before skipping it. */
export const SIBLING_LOCK_WAIT_MS = 200;

/** What the guarded operation holds: each step it takes first checks the lease still holds. */
export interface ProjectionLockSession {
  readonly step: () => Promise<void>;
}

/** the holder a wait saw, or null when it read none */
export type SeenHolder = AdvisoryLockContention["holder"] | null;

/** How a guarded operation ended. */
export type ProjectionLockResult<T> =
  | { readonly status: "done"; readonly value: T }
  | { readonly status: "held"; readonly holder: SeenHolder }
  | { readonly status: "gone" }
  | { readonly status: "lost"; readonly report: string }
  | { readonly status: "mismatch"; readonly partition: string; readonly report: string }
  | { readonly status: "unwritable"; readonly report: string };

/**
 * The wait bound, and `invalidatePartition`: authority to delete a partition found changed since its header was read,
 * keeping the header, when it lies in the locked checkout. Callers grant it only for the command's own checkout.
 */
export interface ProjectionLockOptions { readonly maxWaitMs?: number; readonly invalidatePartition?: boolean }

// Creates a lockfile only inside a state folder that exists, so no create recreates a removed worktree's Git directory.
const createInExistingFolder = createAtomicFileCreator({
  mkdir: () => Promise.resolve(undefined),
  writeFile: (path, content, options) => writeFile(path, content, options),
  link, unlink, randomId: () => randomBytes(8).toString("hex"),
});

function isGone(error: unknown): boolean {
  return (error as NodeJS.ErrnoException | undefined)?.code === "ENOENT";
}

function rethrowUnlessGone(error: unknown): void {
  if (!isGone(error)) throw error;
}

// The codes a create carries when the Git directory refuses writes: permissions, or a read-only filesystem.
const UNWRITABLE_CODES: ReadonlySet<string> = new Set(["EACCES", "EPERM", "EROFS"]);

class ProjectionLockCreateRefused extends Error {
  constructor(readonly code: string, cause: unknown) { super(code, { cause }); }
}

function rethrowCreateError(error: unknown): never {
  const code = (error as NodeJS.ErrnoException | undefined)?.code;
  if (code !== undefined && UNWRITABLE_CODES.has(code)) throw new ProjectionLockCreateRefused(code, error);
  throw error;
}

/** Process and lockfile boundaries, native by default. */
export type ProjectionLockDependencies = LeaseProcessDependencies & {
  readonly readFile?: (path: string) => Promise<string>;
};

/**
 * Run an operation holding a worktree's projection lock. The lock is not reentrant: asking again for one this process
 * holds waits until it times out, so take it at one level only.
 * @param location - The located worktree.
 * @param operation - The operation, which awaits `step` before each step it takes.
 * @param options - `maxWaitMs` bounds the wait; unset, the lock's default bound applies. `invalidatePartition` deletes a
 *   mismatched partition of the locked checkout before reporting the mismatch.
 * @param overrides - Process and lockfile boundaries to replace.
 * @returns The operation's value, or why it did not run or did not finish.
 */
export async function withProjectionLock<T>(
  location: ProjectionLocation, operation: (session: ProjectionLockSession) => Promise<T>,
  options: ProjectionLockOptions = {}, overrides: Partial<ProjectionLockDependencies> = {},
): Promise<ProjectionLockResult<T>> {
  const deps: ProjectionLockDependencies = { ...NATIVE_LEASE_PROCESS, ...overrides };
  const lockFiles = {
    exclusiveCreate: createInExistingFolder, ...(deps.readFile === undefined ? {} : { readFile: deps.readFile }),
  };
  const entered = await enter(location, lockFiles, options, deps);
  if ("status" in entered) return entered;
  return runLeased(entered.handle, entered.startedAt, operation, lockFiles, deps, location, options);
}

/** Create the state folder and take the lock, reading a create the Git directory refuses as unwritable. */
async function enter(
  location: ProjectionLocation, lockFiles: LockFiles, options: { readonly maxWaitMs?: number }, deps: ProjectionLockDependencies,
): Promise<{ readonly handle: AdvisoryLockHandle; readonly startedAt: number } | ProjectionLockResult<never>> {
  try {
    if (await ensureProjectionStateFolder(location).catch(rethrowCreateError) === "gone") return { status: "gone" };
    const startedAt = deps.now();
    const acquired = await acquire(join(location.stateDir, PROJECTION_LOCK_FILE), lockFiles, options, deps);
    return "status" in acquired ? acquired : { handle: acquired, startedAt };
  } catch (error) {
    if (!(error instanceof ProjectionLockCreateRefused)) throw error;
    return { status: "unwritable", report: `The worktree's Git directory ${location.gitDir} is not writable (${error.code}).` };
  }
}

type LockFiles = Pick<AdvisoryLockOptions, "readFile"> & { readonly exclusiveCreate: typeof createInExistingFolder };

async function acquire(
  lockPath: string, lockFiles: LockFiles, options: { readonly maxWaitMs?: number }, deps: ProjectionLockDependencies,
): Promise<AdvisoryLockHandle | ProjectionLockResult<never>> {
  const processScope = await deps.resolveProcessScope();
  // the wait's callback writes it, so it is read through an object rather than a narrowed local
  const seen: { holder: SeenHolder } = { holder: null };
  try {
    return await acquireAdvisoryLock(lockPath, {
      ...lockFiles, ...(options.maxWaitMs === undefined ? {} : { maxWaitMs: options.maxWaitMs }),
      exclusiveCreate: (path, content) => lockFiles.exclusiveCreate(path, content).catch(rethrowCreateError),
      pid: deps.pid, processInstance: deps.processInstance, processScope,
      leaseDurationMs: ADVISORY_LEASE_DURATION_MS, now: deps.now,
      // a read the deadline skipped also comes back unreadable, so it neither hides a holder already seen nor stops the last read
      onWait: ({ holder }) => { if (holder !== "unreadable") seen.holder = holder; },
    });
  } catch (error) {
    if (error instanceof AdvisoryLockTimeoutError) return { status: "held", holder: seen.holder ?? await readHolder(lockPath, lockFiles) };
    if (isGone(error)) return { status: "gone" };
    throw error;
  }
}

/** read who holds the lock once, for a wait that its first create used up before anything read the holder */
async function readHolder(lockPath: string, lockFiles: LockFiles): Promise<SeenHolder> {
  const read = lockFiles.readFile ?? ((path: string) => readFile(path, "utf8"));
  const found = classifyAdvisoryLockRead(await read(lockPath).then((text) => ({ text }), (error: unknown) => ({ error })));
  return typeof found === "object" || found === "unreadable" ? found : null;
}

/** name the lock's holder, or say only that a command holds it when no holder could be read */
export function describeProjectionLockHolder(holder: SeenHolder): string {
  return holder === null || holder === "unreadable" ? "Another command holds the projection lock."
    : `Projection lock held by ${JSON.stringify(holder)}.`;
}

/** Raised by a step taken after the lease was lost, ending the operation there. */
class ProjectionLockLostError extends Error {}

/**
 * Run the operation under a renewable lease that renews and releases through the same create seam, and whose loss
 * ends only this operation, at its next step, rather than the process.
 */
async function runLeased<T>(
  handle: AdvisoryLockHandle, startedAt: number, operation: (session: ProjectionLockSession) => Promise<T>,
  lockFiles: LockFiles, deps: ProjectionLockDependencies,
  location: ProjectionLocation, options: ProjectionLockOptions,
): Promise<ProjectionLockResult<T>> {
  // Written by the lease's callbacks, so read through an object rather than a narrowed local.
  const state: { lost: boolean } = { lost: false };
  const lines: string[] = [];
  const lease: RenewableLeaseDependencies = {
    ...deps,
    renewLock: async (held, duration) => await renewAdvisoryLock(held, duration, { ...lockFiles, now: deps.now }),
    // A worktree whose Git directory went during the release leaves nothing to release; the result stands.
    releaseLock: async (held) => { await releaseAdvisoryLockConfirmed(held, lockFiles).catch(rethrowUnlessGone); },
    terminateProcess: () => { state.lost = true; },
    writeLine: (line) => { lines.push(line); },
  };
  try {
    const value = await withRenewableLease(handle, startedAt, async (ownership): Promise<ProjectionLockResult<T>> => {
      const step = async (): Promise<void> => {
        if (state.lost) throw new ProjectionLockLostError("The projection lock was lost");
        try {
          await ownership.confirmOwnershipIfDue();
        } catch (error) {
          state.lost = true;
          const detail = error instanceof Error ? error.message : String(error);
          lines.push(detail);
          throw new ProjectionLockLostError(detail);
        }
      };
      try { return { status: "done", value: await operation({ step }) }; }
      catch (error) {
        if (!(error instanceof ProjectionPartitionMismatch)) throw error;
        if (options.invalidatePartition && error.location.stateDir === location.stateDir) {
          await step();
          // A partition the delete cannot remove mismatches again at the next read; the command still ends its use here.
          await unlink(join(location.stateDir, error.partition)).catch(() => undefined);
        }
        return { status: "mismatch", partition: error.partition, report: error.message };
      }
    }, lease,
      { lock: "Projection lock", controller: "this worktree's projection operation" });
    if (state.lost) return { status: "lost", report: lines.join("\n") };
    for (const line of lines) deps.writeLine(line);
    return value;
  } catch (error) {
    if (state.lost) return { status: "lost", report: lines.join("\n") };
    for (const line of lines) deps.writeLine(line);
    throw error;
  }
}

/**
 * Repository-wide admission for subprocess-heavy local test tiers.
 *
 * Unit-only runs remain concurrent. Every subprocess-heavy local tier calls this
 * boundary so linked worktrees on one machine share a single heavy-test slot.
 *
 * @module
 */

import { appendFile, mkdir as fsMkdir } from "node:fs/promises";
import { join } from "node:path";

import { createGitExec } from "./io-context.js";
import type { GitExec } from "./git/exec.js";
import {
  acquireAdvisoryLock,
  type AdvisoryLockContention,
  type AdvisoryLockHandle,
  type AdvisoryLockOptions,
  type AdvisoryLockRenewalResult,
} from "./advisory-lock.js";
import { resolveGitCommonDir } from "./git/exec.js";
import { retryTransientFileSystemRefusal } from "./fs.js";
import { withRenewableLease, type RenewableLeaseErrorObserver } from "./renewable-lease.js";
import { NATIVE_LEASE_PROCESS } from "./lease-process.js";
export { resolveProcessVisibilityScope } from "./lease-process.js";

/** Explicit opt-out used only for deliberate local contention experiments. */
export const LOCAL_TEST_CONCURRENCY_OVERRIDE = "ARC_TEST_ALLOW_CONCURRENCY";

/** Names the file where `arc check` collects lines to show beside a check's outcome and cost. */
const CHECK_NOTICE_VARIABLE = "ARC_CHECK_NOTICE";

/** Local tiers whose subprocess load must be admitted through the shared slot. */
export type LocalHeavyTestTier =
  | "full"
  | "unit"
  | "changed"
  | "lane"
  | "integration"
  | "store"
  | "arc-contracts"
  | "e2e"
  | "e2e-focused"
  | "portability"
  | "portability-macos";

/** Operator label for a broad tier or an exact focused selection. */
export type LocalTestRunLabel = LocalHeavyTestTier | "focused";

/** Inputs resolved by the package-script adapter. */
export interface LocalTestAdmissionInput {
  readonly cwd: string;
  readonly env: Readonly<Record<string, string | undefined>>;
  readonly tier: LocalTestRunLabel;
  readonly onLeaseError?: RenewableLeaseErrorObserver | undefined;
}

/** Result of an admitted action, with queue latency present only when contention was observed. */
export interface LocalTestAdmissionResult<T> {
  readonly result: T;
  readonly waitMs?: number;
}

/** Non-authoritative operator diagnostics; never a source of ARC or Git state. */
interface LocalTestHolderMetadata {
  readonly schemaVersion: 1;
  readonly branch: string;
  readonly tier: LocalTestRunLabel;
  readonly worktree: string;
  readonly startedAt: string;
}

interface LocalTestAdmissionDependencies {
  readonly acquireLock: (
    path: string,
    options?: AdvisoryLockOptions,
  ) => Promise<AdvisoryLockHandle>;
  readonly appendNotice: (path: string, line: string) => Promise<void>;
  readonly git: GitExec;
  readonly mkdir: (path: string) => Promise<void>;
  readonly now: () => number;
  readonly pid: number;
  readonly processInstance: string;
  readonly registerExitCleanup: (handle: AdvisoryLockHandle) => () => void;
  readonly releaseLock: (handle: AdvisoryLockHandle) => Promise<void>;
  readonly renewLock: (
    handle: AdvisoryLockHandle,
    leaseDurationMs: number,
  ) => Promise<AdvisoryLockRenewalResult>;
  readonly resolveProcessScope: () => Promise<string>;
  readonly scheduleEvery: (callback: () => void, intervalMs: number) => () => void;
  readonly terminateProcess: () => void;
  readonly writeLine: (line: string) => void;
}

const DEFAULT_DEPENDENCIES: LocalTestAdmissionDependencies = {
  ...NATIVE_LEASE_PROCESS,
  acquireLock: acquireAdvisoryLock,
  // A leading break keeps the line apart from one a runner wrote without its own; empty lines are dropped on read.
  appendNotice: async (path, line) => { await appendFile(path, `\n${line}\n`); },
  git: createGitExec(),
  mkdir: async (path) => { await fsMkdir(path, { recursive: true, mode: 0o700 }); },
};

const LOCK_ROOT = join("arc", "test-suite");
const LOCK_FILENAME = ".local-heavy-tests.lock";
const HEARTBEAT_MS = 60_000;
const LEASE_DURATION_MS = 120_000;

/**
 * Run one heavy local test action while holding the repository-common slot.
 *
 * CI is explicitly outside this local admission boundary, preserving job and
 * runner fan-out. A named environment override permits deliberate contention
 * experiments. The action runs in this process: the lock-owning PID is also the
 * Vitest controller PID, so controller death cannot leave a live controller
 * behind a reclaimable wrapper lock.
 *
 * @param input - Current checkout, environment, and logical test tier.
 * @param action - In-process heavy test runner.
 * @param overrides - Injectable process, Git, filesystem, and clock seams.
 * @returns The action result and, only after observed contention, its admission wait.
 */
export async function withLocalHeavyTestAdmission<T>(
  input: LocalTestAdmissionInput,
  action: () => Promise<T>,
  overrides: Partial<LocalTestAdmissionDependencies> = {},
): Promise<LocalTestAdmissionResult<T>> {
  if (isTruthyEnvironmentFlag(input.env["CI"]) || input.env[LOCAL_TEST_CONCURRENCY_OVERRIDE] === "1") {
    return { result: await action() };
  }

  const dependencies = { ...DEFAULT_DEPENDENCIES, ...overrides };
  const [{ stdout: worktreeRaw }, { stdout: branchRaw }, commonDir, processScope] = await Promise.all([
    dependencies.git("git", ["rev-parse", "--show-toplevel"], { cwd: input.cwd }),
    dependencies.git("git", ["branch", "--show-current"], { cwd: input.cwd }),
    resolveGitCommonDir(dependencies.git, input.cwd),
    dependencies.resolveProcessScope(),
  ]);
  const worktree = requireGitValue(worktreeRaw, "worktree root");
  const branch = branchRaw.trim() || "(detached HEAD)";
  const lockRoot = join(commonDir, LOCK_ROOT);
  const lockPath = join(lockRoot, LOCK_FILENAME);
  await retryTransientFileSystemRefusal(async () => {
    await dependencies.mkdir(lockRoot);
  });

  const admissionStartedAt = dependencies.now();
  const metadata: LocalTestHolderMetadata = {
    schemaVersion: 1,
    branch,
    tier: input.tier,
    worktree,
    startedAt: new Date(admissionStartedAt).toISOString(),
  };
  const waitState = { observed: false };
  let lastReportMs: number | null = null;

  const handle = await dependencies.acquireLock(lockPath, {
    leaseDurationMs: LEASE_DURATION_MS,
    maxWaitMs: Number.POSITIVE_INFINITY,
    metadata,
    now: dependencies.now,
    onWait: (contention) => {
      if (lastReportMs === null) {
        waitState.observed = true;
        lastReportMs = contention.waitedMs;
        dependencies.writeLine(renderInitialWait(contention));
        return;
      }
      if (contention.waitedMs - lastReportMs >= HEARTBEAT_MS) {
        lastReportMs = contention.waitedMs;
        dependencies.writeLine(renderWaitHeartbeat(contention));
      }
    },
    pid: dependencies.pid,
    processInstance: dependencies.processInstance,
    processScope,
  });
  const admissionWaitMs = waitState.observed
    ? dependencies.now() - admissionStartedAt
    : undefined;

  if (admissionWaitMs !== undefined) {
    const waited = formatDuration(admissionWaitMs);
    dependencies.writeLine(`Local heavy-test slot acquired after waiting ${waited}; starting ${tierLabel(input.tier)} tests.`);
    await reportWait(input.env[CHECK_NOTICE_VARIABLE], `waited ${waited} for the heavy-test slot`, dependencies);
  }

  const result = await withRenewableLease(handle, admissionStartedAt, async () => await action(), dependencies, {
    lock: "Local heavy-test lock", controller: "the admitted test controller",
  }, { onError: input.onLeaseError });
  return {
    result,
    ...(admissionWaitMs === undefined ? {} : { waitMs: admissionWaitMs }),
  };
}

/** Add the wait to the check's notice; the notice is best effort, so a failed write never stops the tests. */
async function reportWait(
  noticeFile: string | undefined,
  line: string,
  dependencies: LocalTestAdmissionDependencies,
): Promise<void> {
  if (noticeFile === undefined || noticeFile === "") return;
  try {
    await dependencies.appendNotice(noticeFile, line);
  } catch {
    // The wait is already in the run's own output.
  }
}

function renderInitialWait(contention: AdvisoryLockContention): string {
  return `Local heavy tests queued behind ${renderHolder(contention)}. This is normal; no action is needed.`;
}

function renderWaitHeartbeat(contention: AdvisoryLockContention): string {
  return `Still queued after ${formatDuration(contention.waitedMs)} behind ${renderHolder(contention)}. `
    + "This is normal; no action is needed.";
}

function renderHolder(contention: AdvisoryLockContention): string {
  if (contention.holder === "unreadable") return "another local heavy-test run (holder details unavailable)";
  const metadata = parseHolderMetadata(contention.holder.metadata);
  if (metadata === null) return `another local heavy-test run (PID ${contention.holder.pid})`;
  return `${tierLabel(metadata.tier)} tests (PID ${contention.holder.pid}, branch ${metadata.branch}, `
    + `worktree ${metadata.worktree}, started ${metadata.startedAt})`;
}

function parseHolderMetadata(value: unknown): LocalTestHolderMetadata | null {
  if (typeof value !== "object" || value === null) return null;
  const candidate = value as Partial<Record<keyof LocalTestHolderMetadata, unknown>>;
  if (
    candidate.schemaVersion !== 1
    || typeof candidate.branch !== "string"
    || !(candidate.tier === "focused" || isLocalHeavyTestTier(candidate.tier))
    || typeof candidate.worktree !== "string"
    || typeof candidate.startedAt !== "string"
  ) {
    return null;
  }
  return {
    schemaVersion: 1,
    branch: candidate.branch,
    tier: candidate.tier,
    worktree: candidate.worktree,
    startedAt: candidate.startedAt,
  };
}

export function isLocalHeavyTestTier(value: unknown): value is LocalHeavyTestTier {
  return value === "full"
    || value === "unit"
    || value === "changed"
    || value === "lane"
    || value === "integration"
    || value === "store"
    || value === "arc-contracts"
    || value === "e2e"
    || value === "e2e-focused"
    || value === "portability"
    || value === "portability-macos";
}

function tierLabel(tier: LocalTestRunLabel): string {
  if (tier === "e2e-focused") return "focused E2E";
  if (tier === "e2e") return "E2E";
  if (tier === "arc-contracts") return "ARC contract";
  return tier;
}

function formatDuration(milliseconds: number): string {
  const seconds = Math.floor(milliseconds / 1_000);
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return minutes === 0 ? `${seconds}s` : remainder === 0 ? `${minutes}m` : `${minutes}m ${remainder}s`;
}

function requireGitValue(raw: string, label: string): string {
  const value = raw.trim();
  if (value.length === 0) throw new Error(`git returned an empty ${label}`);
  return value;
}

function isTruthyEnvironmentFlag(value: string | undefined): boolean {
  if (value === undefined) return false;
  const normalized = value.trim().toLowerCase();
  return normalized !== "" && normalized !== "0" && normalized !== "false";
}

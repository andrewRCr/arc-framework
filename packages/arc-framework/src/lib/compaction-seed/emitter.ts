/**
 * compaction seed emitter.
 *
 * composes the session-init envelope with the status handler's Git snapshot to
 * emit the machine-local seed used after harness compaction. the helper absorbs
 * write failures into result objects so hook callers can exit 0 and never block
 * compaction.
 *
 * @module
 */

import { createStore } from "../store/create.js";
import { createDefaultStorePorts } from "../store/default-store-ports.js";
import { workItemArtifactPath } from "../store/lifecycle-storage.js";
import { identifyWorkUnitArtifactPath, type ActiveLayoutContext } from "../layout/index.js";
import { resolveCheckoutLayoutContext } from "../store/checkout-layout.js";
import type { Store } from "../store/contract.js";
import type { StateVersion } from "../store/identity.js";
import type { GitExec } from "../git/exec.js";
import { join } from "node:path";

import type { WorktreeIdentityReading } from "../git/worktree-identity.js";
import { atomicWriteJson } from "../fs.js";
import { resolveLoadSetManifest } from "../load-set/projection.js";
import type { LoadSetManifest } from "../load-set/types.js";
import type { TaskListCursorFileResult } from "../task-list/file-cursor.js";
import type { DerivedLocusFrame } from "../locus/derived-reader.js";
import { deriveRecoveryLocusContext, resolveRecoveryParentContext } from "../recover/locus-context.js";
import {
  assertCompactionSeed,
  COMPACTION_SEED_SCHEMA_VERSION,
  deriveCompactionSeedLocusHint,
  type CompactionSeed,
  type CompactionSeedSessionType,
} from "./schema.js";

type SeedProbe<T> =
  | { ok: true; value: T }
  | { ok: false; error: unknown };

/** minimal session-init envelope surface the seed emitter consumes */
export interface CompactionSeedEnvelope {
  identity: { identity: string | null };
  derivedLocusState: SeedProbe<DerivedLocusFrame>;
  worktree: SeedProbe<{ branch: string | null; identity: WorktreeIdentityReading }>;
  active: SeedProbe<{
    path: string | null;
    sessionType: CompactionSeedSessionType | null;
    currentWorkflow: string | null;
  }>;
  loadSet: SeedProbe<LoadSetManifest>;
  taskCursor?: SeedProbe<TaskListCursorFileResult>;
}

/** Git state captured by the status handler for seed emission */
export interface CompactionSeedGitSnapshot {
  /** locally observed branch name, or Git's literal `HEAD` for a detached checkout */
  branch: string;
  /** HEAD SHA at the same status-handler snapshot used for seed emission */
  head: string;
  /** deterministic dirty-file path set from `git status --porcelain=v1 -z` */
  uncommittedFiles: readonly string[];
}

/** options for emitting the compaction seed */
export interface EmitCompactionSeedOptions {
  cwd: string;
  envelope: CompactionSeedEnvelope;
  gitSnapshot: CompactionSeedGitSnapshot;
  writeSeed?: (path: string, seed: CompactionSeed) => Promise<void>;
  now?: () => Date;
  exec?: GitExec;
  store?: Pick<Store, "version">;
  /** operational anchor paired with the supplied frame; null preserves an unavailable acquisition */
  stateVersion?: StateVersion | null;
}

/** result of a seed write attempt */
export type EmitCompactionSeedResult =
  | { status: "written"; path: string; seed: CompactionSeed }
  | { status: "skipped"; reason: "identity-missing" | "load-set-unresolved" }
  | {
    status: "failed";
    reason: "git-failed" | "identity-invalid" | "seed-invalid" | "write-failed";
    message: string;
  };

/**
 * resolve the seed path for an identity, rooted at the active worktree.
 *
 * the compaction seed is per-session state, not an identity-global surface: it
 * lives under the current checkout (`cwd`), so concurrent worktrees each own a
 * private seed and one session's compaction cannot clobber another's — and the
 * seed is torn down with its worktree.
 */
export function resolveCompactionSeedPath(ctx: {
  cwd: string;
  identity: string;
}): string {
  if (isUnsafeCompactionSeedIdentity(ctx.identity)) {
    throw new Error(`Invalid compaction seed identity: ${ctx.identity}`);
  }
  return join(ctx.cwd, ".arc", "user", ctx.identity, ".internal", "compaction-seed.json");
}

function isUnsafeCompactionSeedIdentity(identity: string): boolean {
  return identity === ""
    || identity === "."
    || identity === ".."
    || identity.startsWith(".")
    || hasControlCharacter(identity)
    || /[<>:"/\\|?*]/u.test(identity)
    || /[. ]$/u.test(identity)
    || /^(?:con|prn|aux|nul|com[1-9]|lpt[1-9])(?:\.|$)/iu.test(identity);
}

function hasControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index++) {
    const code = value.charCodeAt(index);
    if (code <= 0x1F || code === 0x7F) return true;
  }
  return false;
}

/** parse `git status --porcelain=v1 -z` output into a sorted path list */
export function parseUncommittedFiles(stdout: string): string[] {
  const records = stdout.split("\0").filter((record) => record.length > 0);
  const paths: string[] = [];

  for (let index = 0; index < records.length; index++) {
    const record = records[index] as string;
    if (record.length < 4) continue;
    const status = record.slice(0, 2);
    const path = record.slice(3);
    const normalizedPath = normalizeUncommittedPath(path);
    if (normalizedPath !== null) paths.push(normalizedPath);
    if (status.includes("R") || status.includes("C")) index++;
  }

  return canonicalizeUncommittedFiles(paths);
}

function canonicalizeUncommittedFiles(paths: readonly string[]): string[] {
  return [...new Set(paths
    .map(normalizeUncommittedPath)
    .filter((path): path is string => path !== null))]
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

function normalizeUncommittedPath(path: string): string | null {
  const normalizedPath = path.replace(/\/+$/u, "");
  return normalizedPath.length > 0 ? normalizedPath : null;
}

/** emit the current compaction seed to disk, returning a non-throwing result */
export async function emitCompactionSeed(
  options: EmitCompactionSeedOptions,
): Promise<EmitCompactionSeedResult> {
  const identity = options.envelope.identity.identity;
  if (identity === null) return { status: "skipped", reason: "identity-missing" };
  if (!options.envelope.loadSet.ok) return { status: "skipped", reason: "load-set-unresolved" };

  let path: string;
  try {
    path = resolveCompactionSeedPath({
      cwd: options.cwd,
      identity,
    });
  } catch (err) {
    return { status: "failed", reason: "identity-invalid", message: errorMessage(err) };
  }
  const currentLocusHint = deriveCompactionSeedLocusHint(options.envelope.derivedLocusState);
  if (currentLocusHint === null) {
    return {
      status: "failed",
      reason: "seed-invalid",
      message: "entering checkout recovery facts are unavailable",
    };
  }

  let metaPath = options.envelope.active.ok ? options.envelope.active.value.path : null;
  let currentWorkflow = options.envelope.active.ok
    ? options.envelope.active.value.currentWorkflow
    : null;
  const uncommittedFiles = canonicalizeUncommittedFiles(options.gitSnapshot.uncommittedFiles);
  let taskCursor =
    options.envelope.active.ok
      && options.envelope.active.value.sessionType !== "planning"
      && options.envelope.taskCursor?.ok
      && options.envelope.taskCursor.value.status === "found"
      ? options.envelope.taskCursor.value.cursor
      : null;
  let loadSet = options.envelope.loadSet.value;
  let activeContext: ActiveLayoutContext | undefined;
  let inheritedParent: ReturnType<typeof resolveRecoveryParentContext> | undefined;
  let sessionType = options.envelope.active.ok ? options.envelope.active.value.sessionType : null;
  if (options.envelope.derivedLocusState.ok
    && options.envelope.derivedLocusState.value.entering.kind === "selected") {
    const entering = options.envelope.derivedLocusState.value.entering;
    const workingMemoryPath = loadSet.entries.find((entry) =>
      /[\\/]WORKING-MEMORY\.md$/u.test(entry.path))?.path ?? null;
    try {
      if (entering.row.kind === "unresolved-checkout") {
        metaPath = null;
        currentWorkflow = null;
        taskCursor = null;
        sessionType = null;
        loadSet = resolveLoadSetManifest({
          identity,
          workingMemoryPath,
          activeWorkUnit: null,
          metaPath: null,
          sessionType: null,
          planningStage: null,
          taskListPath: null,
          cohortDocPath: null,
        });
      } else {
        const recovery = deriveRecoveryLocusContext({
          state: options.envelope.derivedLocusState.value,
          identity,
          workingMemoryPath,
        });
        loadSet = recovery.loadSet;
        taskCursor = recovery.taskCursor?.status === "found" ? recovery.taskCursor.cursor : null;
        if (recovery.frame.kind === "resolved") {
          currentWorkflow = recovery.frame.workflow;
          sessionType = asCompactionSeedSessionType(recovery.frame.sessionType);
        }
        if (recovery.frame.kind === "resolved" && recovery.frame.subject.kind !== "work-unit") {
          inheritedParent = resolveRecoveryParentContext(options.envelope.derivedLocusState.value, recovery.frame);
          metaPath = inheritedParent?.metaPath ?? null;
        } else {
          activeContext = await resolveCheckoutLayoutContext(options.cwd);
          metaPath = loadSet.entries.find((entry) =>
            identifyWorkUnitArtifactPath(entry.path, activeContext)?.artifact === "meta")?.path ?? metaPath;
        }
      }
    } catch (error) {
      return { status: "failed", reason: "seed-invalid", message: errorMessage(error) };
    }
  }
  try {
    if (inheritedParent === undefined && metaPath !== null) {
      activeContext ??= await resolveCheckoutLayoutContext(options.cwd);
      metaPath = await projectSeedMetaPath(options.cwd, metaPath, activeContext);
    }
  } catch (error) {
    return { status: "failed", reason: "seed-invalid", message: errorMessage(error) };
  }
  const stateVersion = options.stateVersion === undefined ? await readEmissionStateVersion(options) : options.stateVersion;
  const seed: CompactionSeed = {
    schemaVersion: COMPACTION_SEED_SCHEMA_VERSION,
    emittedAt: (options.now ?? (() => new Date()))().toISOString(),
    repoRoot: options.cwd,
    branch: options.gitSnapshot.branch,
    head: options.gitSnapshot.head,
    stateVersion,
    dirty: uncommittedFiles.length > 0,
    activeWorkUnit: inheritedParent === undefined ? activeWorkUnitName(metaPath, activeContext) : inheritedParent?.workUnit ?? null,
    metaPath,
    sessionType,
    currentWorkflow,
    taskCursor,
    loadSet,
    uncommittedFiles,
    locus: currentLocusHint,
  };

  try {
    assertCompactionSeed(seed);
  } catch (err) {
    return { status: "failed", reason: "seed-invalid", message: errorMessage(err) };
  }

  try {
    await (options.writeSeed ?? writeCompactionSeedFile)(path, seed);
  } catch (err) {
    return { status: "failed", reason: "write-failed", message: errorMessage(err) };
  }
  return { status: "written", path, seed };
}

async function readEmissionStateVersion(options: EmitCompactionSeedOptions): Promise<StateVersion | null> {
  const store = options.store ?? createStore(createDefaultStorePorts({ checkoutRoot: options.cwd, exec: options.exec }));
  const version = await store.version();
  return version.status === "ok" ? version.result : null;
}

function asCompactionSeedSessionType(value: string | null): CompactionSeedSessionType | null {
  return value === "planning"
    || value === "execution"
    || value === "prepublication"
    || value === "integration"
    ? value
    : null;
}

async function writeCompactionSeedFile(path: string, seed: CompactionSeed): Promise<void> {
  await atomicWriteJson(path, seed);
}

function activeWorkUnitName(path: string | null, active?: ActiveLayoutContext): string | null {
  const identified = path === null ? null : identifyWorkUnitArtifactPath(path, active);
  return identified?.artifact === "meta" ? identified.slug : null;
}

async function projectSeedMetaPath(checkoutRoot: string, path: string, active?: ActiveLayoutContext): Promise<string> {
  const identified = identifyWorkUnitArtifactPath(path, active);
  if (identified === null || identified.artifact !== "meta") return path;
  const placement = identified.placement;
  if (placement.kind === "active" && placement.scope.kind !== "project") return path;
  const cohort = placement.kind === "backlog" ? placement.cohort.join("/") : null;
  const readPlacement = placement.kind === "active" ? { kind: "active" as const }
    : placement.kind === "backlog" ? { kind: "backlog" as const, commitment: placement.commitment }
      : placement;
  return workItemArtifactPath(checkoutRoot, { name: identified.slug }, "meta", readPlacement, cohort);
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

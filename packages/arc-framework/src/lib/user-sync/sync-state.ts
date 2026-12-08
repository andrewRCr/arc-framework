/**
 * Local sync-state record (`.sync-state.json`) — the per-worktree marker that
 * tracks the working tree's last save/load against the user notes ref, plus the
 * partial-push recovery marker.
 *
 * The file lives under `user/{identity}/.internal/`. Reads tolerate a legacy
 * copy at the identity root and a `version: 2` record (pre-`savedAt`), and
 * return a parsed record or `null` for absent/malformed records. Non-ENOENT
 * read failures still throw so permission or busy-file issues are visible.
 *
 * @module
 */

import { join } from "node:path";

import { atomicWriteJson } from "../fs.js";
import { ensureDir } from "../template/index.js";
import type { CoreIO } from "../types.js";

import { acquireAdvisoryLock, releaseAdvisoryLock } from "../advisory-lock.js";
import {
  LocalSyncStateSchema,
  normalizeLocalSyncState,
  PersistedLocalSyncStateSchema,
  type LocalSyncState,
} from "./schema.js";

export {
  LocalSyncStateSchema,
  normalizeLocalSyncState,
  PartialPushMarkerSchema,
  PersistedLocalSyncStateSchema,
  PriorFileListSchema,
  RemoteMarkerProvenanceSchema,
  type LocalSyncState,
  type PartialPushMarker,
  type PersistedLocalSyncState,
  type PriorFileList,
  type RemoteMarkerProvenance,
} from "./schema.js";

const LOCAL_SYNC_STATE_FILENAME = ".sync-state.json";
const LOCAL_SYNC_STATE_LOCK_FILENAME = ".sync-state.lock";
const USER_INTERNAL_DIRNAME = ".internal";
const LOCAL_SYNC_STATE_UPDATE_ATTEMPTS = 20;
const LOCAL_SYNC_STATE_RETRY_BACKOFF_MIN_MS = 1;
const LOCAL_SYNC_STATE_RETRY_BACKOFF_JITTER_MS = 4;
/** Sentinel basis for loads that materialize shared context without a comparable branch commit. */
export const NO_COMPARABLE_SOURCE_COMMIT = "no-comparable-saved-commit";

export function isComparableSourceCommit(
  sourceCommit: string | null | undefined,
): sourceCommit is string {
  return sourceCommit !== undefined
    && sourceCommit !== null
    && sourceCommit !== NO_COMPARABLE_SOURCE_COMMIT;
}

/** Absolute path to the user's `.internal/` bookkeeping directory. */
export function getUserInternalDir(cwd: string, identity: string): string {
  return join(cwd, ".arc", "user", identity, USER_INTERNAL_DIRNAME);
}

function getLocalSyncStatePath(cwd: string, identity: string): string {
  return join(getUserInternalDir(cwd, identity), LOCAL_SYNC_STATE_FILENAME);
}

function getLegacyLocalSyncStatePath(cwd: string, identity: string): string {
  return join(cwd, ".arc", "user", identity, LOCAL_SYNC_STATE_FILENAME);
}

function getLocalSyncStateLockPath(cwd: string, identity: string): string {
  return join(getUserInternalDir(cwd, identity), LOCAL_SYNC_STATE_LOCK_FILENAME);
}

export async function readLocalSyncState(
  cwd: string,
  io: CoreIO,
  identity: string,
): Promise<LocalSyncState | null> {
  for (const syncStatePath of [
    getLocalSyncStatePath(cwd, identity),
    getLegacyLocalSyncStatePath(cwd, identity),
  ]) {
    let raw: string;
    try {
      raw = await io.readFile(syncStatePath);
    } catch (err) {
      if (!isErrnoCode(err, "ENOENT")) throw err;
      continue;
    }

    const parsed = parseLocalSyncState(raw);
    if (parsed.kind === "invalid") {
      return null;
    }
    if (parsed.kind === "state") return parsed.state;
  }

  return null;
}

type LocalSyncStateParseResult =
  | { kind: "state"; state: LocalSyncState }
  | { kind: "skip" }
  | { kind: "invalid" };

function parseLocalSyncState(raw: string): LocalSyncStateParseResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { kind: "invalid" };
  }
  const persisted = PersistedLocalSyncStateSchema.safeParse(parsed);
  return persisted.success
    ? { kind: "state", state: normalizeLocalSyncState(persisted.data) }
    : { kind: "skip" };
}

function isErrnoCode(err: unknown, code: string): boolean {
  return (
    typeof err === "object"
    && err !== null
    && (err as { code?: unknown }).code === code
  );
}

export async function writeLocalSyncState(
  cwd: string,
  io: CoreIO,
  identity: string,
  materializedManifestHash: string,
  sourceCommit: string,
  sourceOperation: "save" | "load",
  verifiedAt?: string,
  priorFileList?: string[],
  notesRefTip?: string | null,
): Promise<void> {
  // A save/load writes a fresh record but must not drop reserved fields a
  // downstream writer may have populated — carry them forward from the prior
  // record. partialPush is intentionally not carried (a successful save/load
  // resolves the notes partial-push condition); partialPushErrand IS carried,
  // since a notes-directory save does not resolve an errand-ref push failure.
  // `priorFileList` is the file list this sync materialized — when supplied it
  // refreshes the captured set (the drift tier's retirement-vs-arrival basis);
  // otherwise the prior record's list carries forward.
  await updateLocalSyncStateRecord(cwd, io, identity, (prior) => {
    const resolvedPriorFileList = priorFileList ?? prior?.priorFileList;
    const resolvedNotesRefTip = notesRefTip === undefined ? prior?.notesRefTip : notesRefTip;
    return {
      version: 4,
      materializedManifestHash,
      sourceCommit,
      sourceOperation,
      savedAt: new Date().toISOString(),
      ...(verifiedAt ? { verifiedAt } : {}),
      ...(resolvedNotesRefTip ? { notesRefTip: resolvedNotesRefTip } : {}),
      ...(prior?.partialPushErrand ? { partialPushErrand: prior.partialPushErrand } : {}),
      ...(resolvedPriorFileList ? { priorFileList: resolvedPriorFileList } : {}),
      ...(prior?.remoteMarkerProvenance ? { remoteMarkerProvenance: prior.remoteMarkerProvenance } : {}),
    };
  });
}

type LocalSyncStateMutation = (
  state: LocalSyncState | null,
) => LocalSyncState | null | undefined | Promise<LocalSyncState | null | undefined>;

interface LocalSyncStateSnapshot {
  state: LocalSyncState | null;
  targetRaw: string | null;
}

async function updateLocalSyncStateRecord(
  cwd: string,
  io: CoreIO,
  identity: string,
  mutate: LocalSyncStateMutation,
): Promise<boolean> {
  const internalDir = getUserInternalDir(cwd, identity);
  const syncStatePath = getLocalSyncStatePath(cwd, identity);
  const lockPath = getLocalSyncStateLockPath(cwd, identity);
  await ensureDir(internalDir, io.mkdir);

  for (let attempt = 0; attempt < LOCAL_SYNC_STATE_UPDATE_ATTEMPTS; attempt++) {
    const snapshot = await readLocalSyncStateSnapshot(cwd, io, identity);
    const next = await mutate(snapshot.state);
    if (!next) return false;

    const lock = await acquireAdvisoryLock(lockPath);
    try {
      const currentRaw = await readOptionalFile(io, syncStatePath);
      if (currentRaw === snapshot.targetRaw) {
        await atomicWriteJson(syncStatePath, LocalSyncStateSchema.parse(next));
        return true;
      }
    } finally {
      await releaseAdvisoryLock(lock);
    }
    if (attempt < LOCAL_SYNC_STATE_UPDATE_ATTEMPTS - 1) {
      await sleep(localSyncStateRetryBackoffMs());
    }
  }

  throw new Error(`sync-state update exceeded retry attempts: ${syncStatePath}`);
}

function localSyncStateRetryBackoffMs(): number {
  return LOCAL_SYNC_STATE_RETRY_BACKOFF_MIN_MS
    + Math.floor(Math.random() * (LOCAL_SYNC_STATE_RETRY_BACKOFF_JITTER_MS + 1));
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

async function readLocalSyncStateSnapshot(
  cwd: string,
  io: CoreIO,
  identity: string,
): Promise<LocalSyncStateSnapshot> {
  const targetRaw = await readOptionalFile(io, getLocalSyncStatePath(cwd, identity));
  if (targetRaw !== null) {
    const parsed = parseLocalSyncState(targetRaw);
    return { state: parsed.kind === "state" ? parsed.state : null, targetRaw };
  }

  const legacyRaw = await readOptionalFile(io, getLegacyLocalSyncStatePath(cwd, identity));
  if (legacyRaw === null) return { state: null, targetRaw: null };
  const parsed = parseLocalSyncState(legacyRaw);
  return { state: parsed.kind === "state" ? parsed.state : null, targetRaw: null };
}

async function readOptionalFile(io: CoreIO, path: string): Promise<string | null> {
  try {
    return await io.readFile(path);
  } catch (err) {
    if (isErrnoCode(err, "ENOENT")) return null;
    throw err;
  }
}

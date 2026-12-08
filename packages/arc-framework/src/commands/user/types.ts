import type { PersonalIdentitySetupOptions } from "../../lib/personal-identity-setup.js";
import type { DirEntry, GitExecInput, SkipWarning } from "../../lib/git/index.js";
import type { CoreIO } from "../../lib/types.js";
import type { CanonicalDigest } from "../../lib/kernel/canonical/canonical-json.js";

/** Exact USER-INBOX state observed or written while holding the notes lock. */
export type UserInboxPostImage =
  | { state: "missing"; content: null; digest: null }
  | { state: "present"; content: string; digest: CanonicalDigest };

/** I/O dependencies for the user command. */
export interface UserIOContext extends CoreIO {
  /** Read directory entries (name + size) from a user directory. */
  readDir: (dirPath: string) => Promise<DirEntry[]>;
  /** Write content to a git note ref on a commit. */
  writeNote: (ref: string, content: string, commit: string) => Promise<void>;
  /** Read content from a git note ref on a commit. Returns null if no note. */
  readNote: (ref: string, commit: string) => Promise<string | null>;
  /**
   * Stdin-fed git executor for batch object reads, reachability proofs, and
   * orphan-state-ref blob/tree plumbing. Optional — callers that omit it must
   * explicitly handle proof-unavailable or skip additive state-ref work.
   */
  execInput?: GitExecInput;
}

/** Result of a user save operation. */
export interface UserSaveResult {
  identity: string;
  commit: string;
  fileCount: number;
  warnings: SkipWarning[];
  /** Non-fatal bookkeeping issues after the verified note write succeeded. */
  bookkeepingWarnings?: string[];
}

/** Options for the save operation. */
export interface UserSaveOptions {
  cwd: string;
  io: UserIOContext;
  identity: string;
  /**
   * Bare work-unit name of the session's current WU. When omitted, save derives
   * it from active-meta / branch before serializing per-WU SESSION-NOTES.
   */
  currentWuName?: string;
  /** Complete notes-lock scope supplied by a composing caller. */
  withNotesLock?: <T>(operation: () => Promise<T>) => Promise<T>;
}

/** Error specific to user save operations. */
export class UserSaveError extends Error {
  constructor(message: string, readonly reason?: "no-eligible-files") {
    super(message);
    this.name = "UserSaveError";
  }
}

/** Error thrown when a saved git note cannot be verified against its readback. */
export class UserSaveVerificationError extends UserSaveError {
  constructor(message: string) {
    super(message);
    this.name = "UserSaveVerificationError";
  }
}

/**
 * Error thrown when a loaded note's materialized files do not match the
 * manifest. Symmetric to {@link UserSaveVerificationError} on the load
 * boundary — guards against torn writes during materialization, partial
 * permissions, and disk-full mid-write so `LocalSyncState` cannot advance
 * past an actually-incomplete materialization.
 */
export class UserLoadVerificationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UserLoadVerificationError";
  }
}

/** Backup filename for pre-load snapshot of local state. */
export const BACKUP_FILENAME = ".pre-load-backup.json";

/**
 * Register governing how a load-summary message reads:
 *
 * - `cleanup` — a routine reconcile that ran (e.g. a retired subdir removed).
 *   Normal operations, not a problem.
 * - `notice` — a local file left in place for the operator to consider.
 * - `warning` — a genuine problem (e.g. a malformed note that couldn't merge).
 */
export type LoadMessageLevel = "cleanup" | "notice" | "warning";

/** One load-summary message, tagged with the register that governs its display. */
export interface LoadMessage {
  level: LoadMessageLevel;
  text: string;
}

/** Result of a user load operation. */
export interface UserLoadResult {
  kind: "loaded";
  identity: string;
  commit: string;
  fileCount: number;
  /** Whether the note was found on an ancestor rather than HEAD. */
  fromAncestor: boolean;
  /** Number of commits between HEAD and the loaded ancestor note (0 when on HEAD). */
  ancestorDistance: number;
  /** Whether the annotated commit is reachable from current HEAD. */
  reachableFromHead?: boolean;
  /**
   * The branch HEAD is on at load time — names the recognizable anchor when the
   * note was loaded from a commit off the current branch's history. `null` on a
   * detached HEAD.
   */
  currentBranch?: string | null;
  /**
   * Load-summary messages, each tagged with a register ({@link LoadMessageLevel})
   * so the formatter can group routine cleanups, advisory notices, and genuine
   * warnings under distinct headings rather than one undifferentiated block.
   */
  messages: LoadMessage[];
}

/** Discriminated outcome of a user load or pull attempt. */
export type UserLoadOutcome = UserLoadResult;

/** Options for the load operation. */
export interface UserLoadOptions {
  cwd: string;
  io: UserIOContext;
  identity: string;
  /**
   * Bare work-unit name of the session's current WU (e.g. `worktree-foundation`),
   * derived from active-meta / branch by the caller. When set, note resolution
   * filters to notes carrying this WU's subdir and materialization restores only
   * this WU's subdir plus cross-WU flat files. Absent → first-note resolution and
   * full-manifest materialization (the pre-isolation behavior).
   */
  currentWuName?: string;
}

/** Structured return from user-note resolution. */
export interface NearestNoteSearch {
  note: NearestUserNoteRef | null;
}

/** A note selected from the annotated commits on the user notes ref. */
export interface NearestUserNoteRef {
  content: string;
  /** Commit annotated by the user note. */
  commit: string;
  /** Whether the annotated commit is reachable from current HEAD. */
  reachableFromHead: boolean;
  fromAncestor: boolean;
  /** Number of commits between HEAD and the annotated commit when reachable. */
  ancestorDistance: number;
}

/** Options for the add operation. */
export interface UserAddOptions extends PersonalIdentitySetupOptions {
  cwd: string;
  io: UserIOContext;
  identity: string;
  internalTemplateDir: string;
}

/** Options for the open operation (per-WU user workspace subdir). */
export interface UserOpenOptions {
  cwd: string;
  io: UserIOContext;
  identity: string;
  wuName: string;
  internalTemplateDir: string;
  /** Optional caller-composed SESSION-NOTES seed; defaults to the internal template. */
  sessionNotesSeed?: string;
}

/** Options for the close operation (retires a per-WU user workspace subdir). */
export interface UserCloseOptions {
  cwd: string;
  identity: string;
  wuName: string;
}

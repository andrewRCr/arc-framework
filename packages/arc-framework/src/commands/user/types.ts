import type { PersonalIdentitySetupOptions } from "../../lib/personal-identity-setup.js";
import { isRefusalCondition } from "../../lib/git/index.js";
import type { NotesPushRetryConfig, NotesPushRetryOffer } from "./notes-push-retry.js";
import type {
  AccessFn,
  DirEntry,
  GitExecInput,
  PushabilityCondition,
  SkipWarning,
  WorktreeSyncState,
} from "../../lib/git/index.js";
import type { CoreIO } from "../../lib/types.js";
import type { CanonicalDigest } from "../../lib/kernel/canonical/canonical-json.js";
import type {
  BranchBoundedNotesExportRefusalReason,
  BranchBoundedNotesExportTarget,
  PlanBranchBoundedNotesExportResult,
} from "../../lib/user-sync/branch-bounded-notes-export.js";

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

/** Options for the push operation. */
export interface UserPushOptions {
  io: UserIOContext;
  identity: string;
  /** Repository root, used to clear local recovery markers after a successful push. */
  cwd?: string;
  /** Force-push even when remote and local notes conflict. */
  force?: boolean;
  /**
   * Path-existence check for the pushability pre-check matrix. When omitted,
   * the pre-check is skipped (legacy callers without an access seam continue
   * to work). Real wirings inject `fs.access` from `node:fs/promises`.
   */
  access?: AccessFn;
  /**
   * Current worktree branch name. When provided, the pushability matrix runs
   * the notes-vs-worktree alignment probe (HEAD vs. `origin/<branch>`) so
   * notes push refuses to publish against an unpushed or stale base. `force`
   * does not bypass — force is scoped to notes-ref divergence recovery.
   */
  worktreeBranch?: string;
}

/**
 * Thrown by `runUserPush` when the pushability pre-check matrix detects one
 * or more `block`-disposition conditions. Carries the conditions so callers
 * can render structured guidance.
 */
export class UserPushBlockedError extends Error {
  readonly conditions: PushabilityCondition[];
  constructor(conditions: PushabilityCondition[]) {
    super(buildBlockedMessage(conditions));
    this.name = "UserPushBlockedError";
    this.conditions = conditions;
  }
}

function buildBlockedMessage(conditions: PushabilityCondition[]): string {
  const blocking = conditions.filter(isRefusalCondition);
  if (blocking.length === 0) {
    return "Push blocked by pre-check matrix.";
  }
  const lines = blocking.map((c) => `- ${c.guidance}`);
  return `Push blocked — resolve before retrying:\n${lines.join("\n")}`;
}

/**
 * Outcome of `runUserPush`.
 *
 * - `pushed`: a push was sent to remote.
 * - `noop`: remote ref already matched local; nothing to push (partial-push
 *   marker is still cleared, since the recovery condition is resolved).
 * - `no-local-notes`: the canonical local notes ref is absent.
 * - `no-remote`: origin is unavailable.
 * - `refused`: a well-formed canonical topology failed publication preflight.
 */
export type UserPushResult =
  | { kind: "pushed" }
  | { kind: "noop" }
  | { kind: "no-local-notes" }
  | { kind: "no-remote"; error?: Error }
  | { kind: "refused"; reason: BranchBoundedNotesExportRefusalReason; message: string };

/** Reason a paired-push leg was skipped without firing. */
export type PairedPushSkipReason =
  | "blocked-by-precheck"
  | "preceding-leg-failed"
  | "save-failed";

/** Outcome of the local save boundary that precedes a paired push. */
export type PairedPushSaveOutcome =
  | { status: "success"; result: UserSaveResult }
  | { status: "failed"; error: Error }
  | { status: "skipped"; reason: "blocked-by-precheck" };

/**
 * Outcome of the worktree leg in a paired worktree+notes push.
 *
 * - `success`: the push fired and completed.
 * - `failed`: the push fired but git returned an error. Underlying error preserved.
 * - `skipped`: the push did not fire. `reason` records why.
 */
export type PairedPushLegOutcome =
  | { status: "success" }
  | { status: "failed"; error: Error }
  | { status: "skipped"; reason: PairedPushSkipReason };

/**
 * Outcome surface of the injected notes-leg pusher delegate.
 *
 * A superset taxonomy covering every notes-push result downstream rendering
 * may encounter. The branch-bounded paired adapter emits
 * `success` / `noop` / `no-remote` / `failed`; planning misses can produce
 * `refused` before the pusher fires; the remaining variants stay available
 * for stub-injected tests and legacy rendering paths. The skip variants are
 * added by `runPairedPush` itself when an upstream leg short-circuits the flow.
 */
export type PairedPushNotesPusherResult =
  | { status: "success" }
  | { status: "noop" }
  | { status: "ok-recovered"; via: "force" | "merge" }
  | { status: "cancelled" }
  | { status: "no-remote" }
  | { status: "refused"; reason: PairedPushNotesRefusalReason; message: string }
  | { status: "failed-nontty-conflict"; message?: string }
  | { status: "blocked"; conditions: PushabilityCondition[] }
  | { status: "failed"; error: Error };

/** Stable safety class for a paired notes leg that never reached transport. */
export type PairedPushNotesRefusalReason =
  | BranchBoundedNotesExportRefusalReason
  | "no-local-notes";

/** Outcome of the notes leg as reported in {@link PairedPushResult}. */
export type PairedPushNotesOutcome =
  | PairedPushNotesPusherResult
  | { status: "skipped"; reason: PairedPushSkipReason };

/** Context handed to the injected notes-leg pusher. */
export interface PairedPushNotesContext {
  io: UserIOContext;
  identity: string;
  cwd: string;
  access: AccessFn;
  /** Worktree branch the paired flow just pushed; threaded into the matrix. */
  worktreeBranch: string;
  /** Branch-bounded notes export target the notes leg actually attempts. */
  notesExportTarget: BranchBoundedNotesExportTarget;
}

/**
 * Pluggable notes-leg pusher injected into {@link RunPairedPushOptions}.
 *
 * Production wires the canonical notes-export adapter, which pushes the
 * already-planned immutable target. Tests inject a stub that emits a chosen
 * outcome.
 */
export type PairedPushNotesPusher = (
  context: PairedPushNotesContext,
) => Promise<PairedPushNotesPusherResult>;

/** Context handed to the injected marker-publish delegate. */
export interface PairedPushMarkerContext {
  io: UserIOContext;
  identity: string;
  cwd: string;
  /** Worktree branch the paired flow just pushed — the HEAD the about-to-fire notes push advances for. */
  worktreeBranch: string;
  /** Branch-bounded notes export target the notes leg actually attempts. */
  notesExportTarget: BranchBoundedNotesExportTarget;
}

/**
 * Pluggable sync-state-marker publisher injected into
 * {@link RunPairedPushOptions}.
 *
 * Fires after a successful worktree push and *before* the notes leg, so a
 * landed marker reads "about to push notes for HEAD X" to a sibling clone.
 * Production wires the `publishSyncStateMarker` adapter; tests inject a stub
 * (or omit it). Best-effort by contract — it must not throw, and its outcome
 * never affects the paired exit code: a marker-publish failure leaves behavior
 * exactly as before this leg existed.
 */
export type PairedPushMarkerPublisher = (
  context: PairedPushMarkerContext,
) => Promise<void>;

/** Planner seam deriving the canonical notes target after the worktree leg lands. */
export type PairedPushNotesExportPlanner = (
  context: Pick<PairedPushNotesContext, "io" | "identity" | "worktreeBranch">,
) => Promise<PlanBranchBoundedNotesExportResult>;

/**
 * Discriminated result of a paired worktree+notes push.
 *
 * The push-ordering invariant is fixed: worktree always lands before notes,
 * so `notes` is `skipped` with `preceding-leg-failed` whenever `worktree`
 * fails. `exitCode` reflects the worst outcome — 0 only when both legs
 * succeed, 1 in every other case (including pre-check block).
 */
export interface PairedPushResult {
  /** Save result for the local user directory before either push leg fires. */
  save: PairedPushSaveOutcome;
  worktree: PairedPushLegOutcome;
  notes: PairedPushNotesOutcome;
  /** Pushability conditions surfaced by the pre-check matrix. */
  conditions: PushabilityCondition[];
  /** Worst-outcome exit code: 0 iff both legs succeeded. */
  exitCode: number;
  /**
   * Present only when the notes leg is still failing after auto-retry — the
   * Primed-retry offer for the caller (agent/workflow layer) to
   * resolve conversationally. Absent when the notes leg resolved (success,
   * possibly after silent retries) or never fired (worktree / pre-check
   * short-circuit). When present, the partial-push marker is already
   * persisted: deferral is the no-op, a retry is a fresh push invocation.
   */
  retryOffer?: NotesPushRetryOffer;
  /**
   * Present on paired flows where the worktree leg landed but notes did not.
   * `true` means the local partial-push recovery marker was durably recorded;
   * `false` means recording was attempted but could not be written.
   */
  partialPushMarkerRecorded?: boolean;
}

/** Options for the paired-push helper. */
export interface RunPairedPushOptions {
  io: UserIOContext;
  identity: string;
  /** Repository root, used to record/clear the partial-push marker. */
  cwd: string;
  /** Path-existence check for the pushability pre-check matrix. */
  access: AccessFn;
  /** Worktree branch name to push. */
  branch: string;
  /** Pre-resolved worktree sync state for force-push detection. */
  worktreeSyncState?: WorktreeSyncState;
  /**
   * When `true`, the worktree leg pushes with `-u` to publish and set
   * upstream in one operation, and the pushability `no-upstream-branch`
   * caller-resolvable condition is filtered out of the refusal check.
   * The orchestrator (sync `decideWorktree`) decides this based on
   * `pushInterlock` and current state. Default `false`.
   */
  setUpstream?: boolean;
  /** Identifies the worktree leg's push to its `pre-push` hook, which records a refusal under it. */
  pushGateId?: string;
  /**
   * Notes-leg pusher delegate. Production wires the branch-bounded export
   * adapter; tests inject a stub.
   */
  pushNotes: PairedPushNotesPusher;
  /**
   * Optional sync-state-marker publisher, fired after a successful worktree
   * push and before the notes leg. Absent → no marker is published
   * (degrade-safe: behavior is exactly as before this leg existed). See
   * {@link PairedPushMarkerPublisher}.
   */
  publishMarker?: PairedPushMarkerPublisher;
  /**
   * Optional planner seam for the canonical notes export target. Production
   * uses the real git planner; tests inject a fixed target.
   */
  planNotesExport?: PairedPushNotesExportPlanner;
  /**
   * Auto-retry budget for a transient notes-leg failure. Defaults to
   * `DEFAULT_NOTES_PUSH_RETRY` (two silent retries with short backoff) when
   * omitted. See {@link NotesPushRetryConfig}.
   */
  notesRetryConfig?: NotesPushRetryConfig;
  /**
   * Delay primitive for auto-retry backoff. Injectable so tests run without
   * real timers; defaults to a real `setTimeout`-backed sleep.
   */
  sleep?: (ms: number) => Promise<void>;
}

/** Options for the fetch operation. */
export interface UserFetchOptions {
  /** Checkout whose notes ref the fetch updates. */
  cwd: string;
  io: UserIOContext;
  /** Identity whose notes to fetch (may differ from caller's identity for cross-user pull). */
  identity: string;
}

/** Structured result of fetching remote user notes into the local notes ref. */
export type UserFetchResult =
  | { kind: "fast-forwarded"; localTip: string; remoteTip: string }
  | { kind: "created"; remoteTip: string }
  | { kind: "refused-local-ahead"; localTip: string; remoteTip: string }
  | { kind: "refused-diverged"; localTip: string; remoteTip: string }
  | { kind: "remote-unavailable"; error: Error };

/** Options for the pull operation. */
export interface UserPullOptions extends UserFetchOptions {
  cwd: string;
  /** Current WU name forwarded to the post-fetch load. See {@link UserLoadOptions.currentWuName}. */
  currentWuName?: string;
}

/** Result of a pull: a loaded note, no note after fetch, or a fetch refusal/failure. */
export type UserPullResult = UserLoadResult | null | UserFetchResult;

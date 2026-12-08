/** Shared options and I/O for personal commands. */

import type { PersonalIdentitySetupOptions } from "../../lib/personal-identity-setup.js";
import type { DirEntry, GitExecInput } from "../../lib/git/index.js";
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
  /**
   * Stdin-fed git executor for batch object reads, reachability proofs, and
   * orphan-state-ref blob/tree plumbing. Optional — callers that omit it must
   * explicitly handle proof-unavailable or skip additive state-ref work.
   */
  execInput?: GitExecInput;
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

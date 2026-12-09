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
   * Stdin-fed git executor for operations that pipe input to Git, such as
   * building the Errand state ref's blobs and trees. Optional — an operation
   * that needs it refuses when it is absent.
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

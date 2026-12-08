/**
 * User subcommand public surface.
 *
 * Keeps the stable `commands/user.ts` import path while the implementation is
 * split into smaller internal modules.
 */

export { runUserAdd } from "./user/add.js";
export {
  removeCurrentInboxEntry,
  unmarkCurrentInboxEntry,
  runUserInboxMutation,
  withLockedUserInbox,
  type RunUserInboxMutationOptions,
  type RunUserInboxMutationResult,
  type UserInboxMutationDependencies,
} from "./user/inbox-mutation.js";
export {
  findNearestUserNote,
  hashSyncManifest,
  listBackupFiles,
  runUserLoad,
  runUserSave,
} from "./user/save-load.js";
export {
  clearPartialPushMarker,
  readLocalSyncState,
  recordPartialPushMarker,
} from "../lib/user-sync/index.js";
export {
  buildLoadSummary,
  buildSaveSummary,
  hasSaveWarnings,
} from "./user/format.js";
export {
  BACKUP_FILENAME,
  UserSaveError,
  UserSaveVerificationError,
  type UserAddOptions,
  type UserIOContext,
  type UserInboxPostImage,
  type UserLoadOutcome,
  type UserLoadOptions,
  type UserLoadResult,
  type UserCloseOptions,
  type UserOpenOptions,
  type UserSaveOptions,
  type UserSaveResult,
} from "./user/types.js";

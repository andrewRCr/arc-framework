/**
 * User subcommand public surface.
 *
 * Keeps the stable `commands/user.ts` import path while the implementation is
 * split into smaller internal modules.
 */

export { runUserAdd } from "./user/add.js";
export {
  runUserInboxList,
  type UserInboxListOptions,
  type UserInboxListResult,
} from "./user/inbox-list.js";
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
  clearErrandPartialPushMarker,
  clearPartialPushMarker,
  readLocalSyncState,
  recordErrandPartialPushMarker,
  recordPartialPushMarker,
} from "../lib/user-sync/index.js";
export {
  hasLocalNotes,
  hasRemoteNotes,
  reconcileNotesPush,
  runUserFetch,
  runUserPull,
  runUserPush,
  type NotesPushOutcome,
  type ReconcileNotesPushOptions,
} from "./user/push-fetch.js";
export { runPairedPush } from "./user/paired-push.js";
export {
  buildLoadSummary,
  buildSaveSummary,
  hasSaveWarnings,
} from "./user/format.js";
export {
  BACKUP_FILENAME,
  UserPushBlockedError,
  UserSaveError,
  UserSaveVerificationError,
  type UserAddOptions,
  type UserFetchOptions,
  type UserFetchResult,
  type UserIOContext,
  type UserInboxPostImage,
  type UserLoadOutcome,
  type UserLoadOptions,
  type UserLoadResult,
  type UserCloseOptions,
  type UserOpenOptions,
  type PairedPushLegOutcome,
  type PairedPushMarkerContext,
  type PairedPushMarkerPublisher,
  type PairedPushNotesContext,
  type PairedPushNotesOutcome,
  type PairedPushNotesPusher,
  type PairedPushNotesPusherResult,
  type PairedPushResult,
  type PairedPushSaveOutcome,
  type PairedPushSkipReason,
  type RunPairedPushOptions,
  type UserPullOptions,
  type UserPullResult,
  type UserPushOptions,
  type UserPushResult,
  type UserSaveOptions,
  type UserSaveResult,
} from "./user/types.js";

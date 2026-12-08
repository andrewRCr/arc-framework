/**
 * User-sync helpers.
 *
 * @module
 */

export { classifyUserSyncPath, type UserSyncClass } from "./classifier.js";

export {
  mergeEntries,
  mergeCrossWuFile,
  TOMBSTONE_TTL_MS,
  type MergeNote,
  type MergeResult,
} from "./merge.js";

export {
  acquireAdvisoryLock,
  releaseAdvisoryLock,
  AdvisoryLockTimeoutError,
  type AdvisoryLockHandle,
  type AdvisoryLockOptions,
  type IsProcessAliveFn,
} from "../advisory-lock.js";

export { getNotesLockPath } from "./notes-lock.js";

export type { CrossWuShape } from "./types.js";

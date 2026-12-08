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

export type { CrossWuShape } from "./types.js";

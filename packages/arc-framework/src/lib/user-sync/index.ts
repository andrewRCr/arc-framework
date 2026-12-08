/**
 * User-sync helpers.
 *
 * @module
 */

export { classifyUserSyncPath, wuNameOfPath, type UserSyncClass } from "./classifier.js";

export { resolveCurrentWuName, type ExecForBranch } from "./current-wu.js";

export {
  listAnnotatedNoteCommits,
  listNoteEntries,
  listNoteTreeEntries,
  notePathToCommit,
  readNoteContentAtAnnotatedCommit,
  readRecentUserNotes,
  CROSS_WU_NOTE_WINDOW,
  CROSS_WU_NOTE_WINDOW_MS,
  NOTES_COMPACTION_SNAPSHOT_MESSAGE,
  type NoteEntry,
  type RecentNote,
} from "./notes-ref.js";

export {
  adoptCompactedNotesRef,
  compactNotesRefSnapshot,
  readNotesCompactionManifest,
  type AdoptCompactedNotesRefInput,
  type AdoptCompactedNotesRefResult,
  type CompactNotesRefSnapshotInput,
  type CompactNotesRefSnapshotResult,
} from "./compaction.js";

export {
  NOTES_COMPACTION_MANIFEST_PATH,
  buildNextNotesCompactionManifest,
  deserializeNotesCompactionManifest,
  isPairPrunedByManifest,
  serializeNotesCompactionManifest,
  type NotesCompactionManifest,
  type NotesCompactionPair,
} from "./compaction-manifest.js";

export {
  appendRemovalTombstonesFromEntries,
  mergeEntries,
  mergeCrossWuFile,
  TOMBSTONE_TTL_MS,
  type MergeNote,
  type MergeResult,
  type RemovalTombstoneBasisEntry,
} from "./merge.js";

export { projectManifest } from "./projection.js";

export {
  getMaterializedBaselineStampPath,
  readMaterializedBaselineStamp,
  writeMaterializedBaselineStamp,
  type MaterializedBaselineEntry,
  type MaterializedBaselineFile,
  type MaterializedBaselineStamp,
} from "./materialized-baseline.js";

export {
  ARC_PER_WU_FILENAMES,
  planRetiredSubdirReconcile,
  stashedFilesInSubdir,
  subdirsFromPaths,
  type PreservedReason,
  type PreservedSubdir,
  type RetiredSubdirPlan,
  type RetiredSubdirPlanInput,
} from "./retired-subdir.js";

export {
  classifyOrphans,
  type ClassifyOrphansInput,
  type OrphanClassification,
} from "./orphan-classification.js";

export {
  getUserInternalDir,
  NO_COMPARABLE_SOURCE_COMMIT,
  readLocalSyncState,
  LocalSyncStateSchema,
  normalizeLocalSyncState,
  PartialPushMarkerSchema,
  PersistedLocalSyncStateSchema,
  PriorFileListSchema,
  RemoteMarkerProvenanceSchema,
  writeLocalSyncState,
  type LocalSyncState,
  type PartialPushMarker,
  type PersistedLocalSyncState,
  type PriorFileList,
  type RemoteMarkerProvenance,
} from "./sync-state.js";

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

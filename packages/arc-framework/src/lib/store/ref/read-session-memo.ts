/** Decoded values owned by one ref read session. */
import type { ListingDiagnostic, StoreRecord } from "../read.js";
import { ArchiveFolderMemo } from "../archive-folder-memo.js";
import type { RefMetadata } from "./metadata.js";
import type { RecordReference } from "../identity.js";
import type { RefContentParse } from "./content-read.js";

export class RefReadSessionMemo {
  readonly records = new Map<string, StoreRecord | ListingDiagnostic>();
  readonly validations = new Map<string, ListingDiagnostic | null>();
  readonly folders = new ArchiveFolderMemo();
  readonly metadata = new Map<string, RefMetadata | null>();
  readonly projectIdentities = new Map<string, { value: { projectId: string } | null }>();
  readonly conflictTargets = new Map<string, { value: RecordReference | null }>();
  readonly claimIds = new Map<string, { value: unknown }>();
  readonly contents = new Map<string, RefContentParse>();
}

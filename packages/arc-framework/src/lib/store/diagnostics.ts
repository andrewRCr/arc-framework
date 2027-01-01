/** diagnostics for work performed by the store in this process */
import { channel } from "node:diagnostics_channel";
import type { FamilyId, KindId } from "./catalog.js";
import type { RecordReference } from "./identity.js";
import type { ReadPlacement } from "./placement.js";
import type { ProjectionStart, ProjectionStartApplied } from "./projection/engine.js";
import type { WriteBackDiagnostic } from "./projection/write-back.js";
import type { PullNotice } from "./sync.js";
import type { RefTreeEntry } from "./ref/batch-read.js";
import type { RefMetadata } from "./ref/metadata.js";

export const objectReadChannel = channel("arc:store:object-read");
export const decodeChannel = channel("arc:store:decode");
export const metadataParseChannel = channel("arc:store:metadata-parse");
export const contentParseChannel = channel("arc:store:content-parse");
export const projectionStartChannel = channel("arc:store:projection-start");
export const pullChannel = channel("arc:store:pull");

/** objects acquired from Git in a batch, each with the name Git gives it and its size in bytes, including repeated reads */
export interface ObjectReadEvent { count: number; objects: readonly { name: string; size: number }[] }

type Session = string | null;
export type DecodeEvent = { session: Session } & ({ key: string } | { blobId: string; kind: KindId });
export interface MetadataParseEvent { blobId: string; session: Session }
export type ContentCheck = "project-identity" | "conflict-target" | "claim-id" | "published-terminal-lineage"
  | "terminal-ended-twice" | "forwarding-record" | `sync-record:${KindId}`;
export type ContentParseEvent = { blobId: string; session: Session; kept: boolean } & ({ kind: KindId } | { check: ContentCheck });
/** a command's projection start outcome, applied work, and diagnostics recorded before the action */
export interface ProjectionStartEvent {
  outcome: ProjectionStart;
  applied: ProjectionStartApplied;
  diagnostics: readonly WriteBackDiagnostic[];
  session: Session;
}
export interface PullEvent { remote: string; incomingRefs: readonly string[]; notices: readonly PullNotice[]; session: Session }

type DecodeSource = "live" | "saved";
export type DecodeKeyInput = {
  type: "record"; reference: RecordReference; contentBlob: string; metadataBlob: string | RefMetadata;
  path: string; conflicts: readonly RecordReference[]; placement?: ReadPlacement;
  mode: "point" | "listing" | "validation"; source: DecodeSource;
} | {
  type: "archive-folder"; family: FamilyId; ref: string; root: string; entries: readonly RefTreeEntry[]; source: DecodeSource;
};

/** encode the exact inputs, ignoring object property order while retaining array order and raw path bytes */
export function decodeKey(input: DecodeKeyInput): string {
  const key = input.type === "record" ? input : { ...input, entries: input.entries.map(({ rawPath, ...entry }) => ({
    ...entry, rawPath: rawPath === undefined ? undefined : Buffer.from(rawPath).toString("hex"),
  })) };
  return JSON.stringify(key, (_name, value: unknown) => {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return value;
    return Object.fromEntries(Object.entries(value).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0));
  });
}

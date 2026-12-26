/** Stage generated clashes for check views while retaining the write's own tree. */

import { randomUUID } from "node:crypto";
import { canonicalize } from "../../kernel/canonical/canonical-json.js";
import { ConflictRecordSchema, type ConflictRecord } from "../conflict.js";
import { filedConflictNotices, type FiledConflict } from "../conflict-diagnostics.js";
import { RecordReferenceSchema, type RecordReference } from "../identity.js";
import { expandStoredPath } from "../stored-path.js";
import type { PullNotice } from "../sync.js";
import { projectableRecord } from "../projection/desired-paths.js";
import type { WriteResult } from "../write.js";
import type { RefBackendContext } from "./context.js";
import type { CapturedWriteGroup } from "./write-current.js";
import type { RefWriteGroup } from "./write-commits.js";
import type { PreparedRefMutation } from "./write-merge.js";
import { writeRefBlob } from "./tree-write.js";
import { refFormatKey } from "./format-key.js";
import { findRefPathCollision } from "./path-admission.js";
import { RefSyncLabelError } from "./sync-label.js";

/** Build final trees including fresh conflicts without changing the subject-only trees. */
export async function prepareRefConflicts(context: RefBackendContext, writes: readonly PreparedRefMutation[],
  groups: ReadonlyMap<string, RefWriteGroup>, results: WriteResult[]): Promise<Map<string, RefWriteGroup>> {
  const completed = new Map([...groups].map(([ref, group]) => [ref, { ...group, entries: new Map(group.entries), metadata: structuredClone(group.metadata) }]));
  for (const [index, write] of writes.entries()) {
    const group = completed.get(write.home.ref), result = results[index];
    if (!group || !result) throw new Error("A prepared conflict has no subject group or result");
    result.conflicts = await fileConflicts(context, group, write);
  }
  return completed;
}

async function fileConflicts(context: RefBackendContext, group: RefWriteGroup, write: PreparedRefMutation): Promise<RecordReference[]> {
  return (await appendRefConflicts(context, write.home.ref, group, write.conflicts)).map(({ reference }) => reference);
}

/** report the clashes a pull filed, reading this clone's own label only when there is one to report */
export async function observeFiledConflicts(context: RefBackendContext, filed: readonly FiledConflict[]): Promise<PullNotice[]> {
  if (filed.length === 0) return [];
  const identity = await context.identity();
  return filedConflictNotices(filed, identity === null ? undefined : await context.actor(identity), (record) => projectableRecord(identity, record));
}

/** Append immutable conflict records to a prospective group without changing its subjects. */
export async function appendRefConflicts(context: RefBackendContext, ref: string, group: CapturedWriteGroup,
  conflicts: readonly ConflictRecord[]): Promise<FiledConflict[]> {
  const filed: FiledConflict[] = [];
  for (const clash of conflicts) {
    const reference = RecordReferenceSchema.parse({ owner: clash.record.owner,
      kind: `${clash.record.kind.split("/")[0]}/conflict-record`, key: randomUUID() });
    const home = expandStoredPath(reference, { registry: context.registry, history: ref.startsWith("refs/arc/history/") });
    if (home.ref !== ref) throw new Error("A conflict record escaped its subject's ref");
    const collision = findRefPathCollision([...group.entries.keys(), home.path]);
    if (collision) throw new RefSyncLabelError(ref, { code: "namespace-corrupt", class: "terminal", namespace: ref,
      condition: `The generated conflict path on ${ref} collides at ${collision.path} and ${collision.other}.`,
      remedy: { text: "Rename or remove the colliding retained source entry in a new commit, then retry the write or pull." } });
    const content = canonicalize(ConflictRecordSchema.parse(clash));
    group.entries.set(home.path, { path: home.path, mode: "100644", oid: await writeRefBlob(context, content) });
    group.metadata.formats[refFormatKey(reference)] = context.registry[reference.kind].formatVersion;
    // the merge may have taken a new name from either side, while the clash keeps the one its record had
    const owner = { ...clash.record.owner, name: group.metadata.slug ?? clash.record.owner.name };
    filed.push({ clash, record: RecordReferenceSchema.parse({ ...clash.record, owner }), reference: RecordReferenceSchema.parse({ ...reference, owner }),
      archived: ref.startsWith("refs/arc/history/") });
  }
  return filed;
}

/** choose what a listing takes from a finished item's archive folder before any of it is loaded */

import type { RecordReference } from "../identity.js";
import type { ListInput } from "../read.js";
import { expandStoredPath, isManifestPath, type StoredRecordHome } from "../stored-path.js";
import type { ArchivedFolder } from "./archive-read.js";
import type { RefTreeEntry } from "./batch-read.js";
import { decodeReference } from "./codec.js";
import type { RefBackendContext } from "./context.js";

/**
 * the entries of one folder that a listing decodes or reports, so that every other file can stay unread. they are the
 * listed records, the conflicts beside them, and any path that names no record, which a listing of any kind reports.
 */
export function listedFolderEntries(context: Pick<RefBackendContext, "registry">, input: ListInput, folder: ArchivedFolder,
  home: StoredRecordHome): RefTreeEntry[] {
  const { family, kind } = input;
  const listed = (reference: RecordReference): boolean => kind === undefined
    ? context.registry[reference.kind].family === family : reference.kind === kind;
  const named = folder.entries.filter(({ path }) => path !== home.metadataPath && !isManifestPath(home, path)).map((entry) =>
    ({ entry, reference: entry.invalidName ? null : decodeReference(context, folder.owner, family, entry.path, folder.metadata) }));
  // each family keeps its conflicts in a folder of its own, and they matter only beside a record that is listed
  const record = named.flatMap(({ reference }) => reference && "owner" in reference && listed(reference) ? [reference] : [])[0];
  const conflicts = record && `${expandStoredPath(record, { registry: context.registry }).root}conflicts`;
  return named.filter(({ entry: { path }, reference }) => {
    if (!reference || conflicts !== undefined && (path === conflicts || path.startsWith(`${conflicts}/`))) return true;
    return "owner" in reference ? listed(reference) : kind === undefined || reference.recordKinds.includes(kind);
  }).map(({ entry }) => entry);
}

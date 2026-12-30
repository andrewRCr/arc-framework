/** choose what a listing takes from a finished item's archive folder before any of it is loaded */

import type { ListInput } from "../read.js";
import type { StoredRecordHome } from "../stored-path.js";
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
  const conflicts = `${home.root}conflicts`;
  return folder.entries.filter((entry) => entry.invalidName || entry.path === conflicts || entry.path.startsWith(`${conflicts}/`)
    || holdsListedRecord(context, input, folder, entry.path));
}

function holdsListedRecord(context: Pick<RefBackendContext, "registry">, { family, kind }: ListInput, folder: ArchivedFolder,
  path: string): boolean {
  const reference = decodeReference(context, folder.owner, family, path, folder.metadata);
  if (!reference) return true;
  if (!("owner" in reference)) return kind === undefined || reference.recordKinds.includes(kind);
  return kind === undefined ? context.registry[reference.kind].family === family : reference.kind === kind;
}

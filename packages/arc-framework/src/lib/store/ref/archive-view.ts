/** select a captured view's finished records by the rule a current listing uses, without rereading live refs */

import type { RefBackendContext } from "./context.js";
import type { RefViewState } from "./view-state.js";
import type { ListInput } from "../read.js";
import { readArchivedListing, takenFolderEntries, type DecodedRecords } from "./read.js";
import { listingHasLiveOwner } from "./listing-scope.js";

/** decode archived owners, with a prepared live owner superseding its former folders */
export async function archivedViewRecords(context: RefBackendContext, state: RefViewState, input: ListInput): Promise<DecodedRecords> {
  if (listingHasLiveOwner(state.refs, input)) return { records: [], diagnostics: [] };
  const { leftOut, ...listed } = await readArchivedListing(context, input, state);
  // a listing that finds nothing still tells an item its filter leaves out from one that isn't there
  const hasExcluded = listed.hasExcluded === true || listed.records.length === 0
    && leftOut.some(folder => takenFolderEntries(context, input, folder).length > 0);
  return { ...listed, hasExcluded };
}

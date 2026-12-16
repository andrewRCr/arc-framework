/** Present record-based edit decisions at the engine's persistence boundary. */
import type { Store } from "../contract.js";
import type { Slug } from "../../kernel/index.js";
import type { ProjectionRights } from "./process-state.js";
import { readProjectionProtection } from "./protection.js";
import { ungroupedInFlightMark } from "./ungrouped-in-flight.js";
import type { GitExec } from "../../git/exec.js";
import type { RecordEntry, RefusedMark } from "./index-schema.js";
import type { TakeInResult } from "./take-in-port.js";

/**
 * Bind the store and editing identity while taking the file-holding checkout from each request. A file still in an
 * in-flight folder from before the grouping is refused before its record's rights are read, wherever an edit is taken in.
 */
export function bindProjectionRights(store: Store, identity: Slug, exec: GitExec, verb?: "save" | "write-back"): ProjectionRights {
  return async request => ungroupedInFlightMark(request.path)
    ?? await readProjectionProtection({ store, identity, exec, verb, checkout: request.checkout }, request.entry.reference);
}

/** Keep an unsent hold's resolution token while the caller reports the current rights denial separately. */
export function refuseProjectionEdit(entry: RecordEntry, denial: RefusedMark): TakeInResult {
  const mark = entry.refused?.reason === "bases-disagree" ? entry.refused : denial;
  return { answer: "refused", mark, entry: { ...entry, pending: true, refused: mark } };
}

/** Retain and report open conflicts that cannot be drawn into a refused projected file. */
import { sameReference, type RecordReference } from "../identity.js";
import { formatConflictToken } from "../../status/conflict-token.js";
import type { RecordEntry, RefusedMark } from "./index-schema.js";

/** the stored conflicts an entry draws in its file */
export function drawnConflicts(entry: RecordEntry): RecordReference[] {
  return entry.markers?.sets.flatMap(set => set.shows === "stored" ? [set.conflict] : []) ?? [];
}

/** list every conflict an entry is about to draw as unshown, which only a drawing that is in place takes back */
export function beforeDrawing(entry: RecordEntry): RecordEntry {
  const drawn = drawnConflicts(entry);
  return drawn.length === 0 ? entry : { ...onceDrawn(entry), unshown: [...onceDrawn(entry).unshown, ...drawn] };
}

/** take the conflicts an entry draws off its unshown list, for a file that holds the drawing */
export function onceDrawn(entry: RecordEntry): RecordEntry {
  const drawn = drawnConflicts(entry);
  return { ...entry, unshown: entry.unshown.filter(each => !drawn.some(conflict => sameReference(each, conflict))) };
}

/** take the conflicts an earlier entry's file showed off a later entry's unshown list, so that an edit in that file can settle them */
export function onceShownBy(earlier: RecordEntry, entry: RecordEntry): RecordEntry {
  const shown = drawnConflicts(earlier).filter(conflict => !earlier.unshown.some(each => sameReference(each, conflict)));
  return { ...entry, unshown: entry.unshown.filter(each => !shown.some(conflict => sameReference(each, conflict))) };
}

/** find the open conflicts absent from the file's marker and notice metadata, or listed as not shown yet by a drawing that has not settled */
export function unshownConflicts(entry: RecordEntry, open: readonly RecordReference[]): RecordReference[] {
  const shown = [...entry.notices, ...drawnConflicts(entry)];
  return open.filter(reference => !shown.some(candidate => sameReference(reference, candidate))
    || entry.unshown.some(candidate => sameReference(reference, candidate)));
}

/** Report unseen conflicts with the same repair that releases the held file. */
export function heldConflictMarks(unshown: readonly RecordReference[], mark: RefusedMark): RefusedMark[] {
  return unshown.map(reference => ({ reason: `unshown-conflict: ${formatConflictToken(reference)} is open but cannot be drawn into this held file.`,
    remedy: mark.remedy }));
}

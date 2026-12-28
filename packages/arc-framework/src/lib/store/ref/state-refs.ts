/** Tell refs that hold ARC's state from machine-local and control refs, by name alone. */

import { FAMILY_IDS } from "../catalog.js";
import { HistoryRefSchema } from "../refusal.js";
import { isArchiveRef } from "./archive-read.js";
import { matchesFamilyRef, matchesFamilyRefDirectory } from "./codec.js";

/** Select registered state refs while excluding history and machine-local/control refs. */
export function isManifestRef(ref: string): boolean {
  return FAMILY_IDS.some((family) => matchesFamilyRef(ref, family)) || isArchiveRef(ref);
}

/** A directory prefix that can lead to a registered live ref or archive quarter. */
export function isManifestDirectory(ref: string): boolean {
  return ref === "refs/arc/archive" || FAMILY_IDS.some(family => matchesFamilyRefDirectory(ref, family));
}

/** A logical state ref: a registered live ref, or an item's retained history ref in exactly the history grammar. */
export function isStateRef(ref: string): boolean {
  return isManifestRef(ref) || HistoryRefSchema.safeParse(ref).success;
}

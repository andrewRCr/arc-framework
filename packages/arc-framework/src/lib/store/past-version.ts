/** what a record held at a time in the past, as a store finds it among the writes to that record */
import type { RecordReference } from "./identity.js";

/** the record, and the latest time its version may have been saved, by the clock of whoever saved it */
export interface PastVersionInput { readonly reference: RecordReference; readonly savedBy: Date }

/** what one write left of a record. `content` is null when that write removed it. */
export interface SavedVersion { readonly content: string | null; readonly savedAt: Date }

/**
 * the newest version saved by the asked time
 *
 * a record that has none that old is `younger`, and gives the first version it had. `never-saved` has no version at all.
 */
export type PastVersion =
  | { readonly state: "saved"; readonly version: SavedVersion }
  | { readonly state: "younger"; readonly first: SavedVersion }
  | { readonly state: "never-saved" };

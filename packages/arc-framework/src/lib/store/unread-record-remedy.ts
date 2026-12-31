/** the way back for a stored record this build cannot read */

/**
 * a newer build may have written the record, which updating this checkout settles; a damaged one needs a repair. a reader
 * cannot tell the two apart, so the remedy names both, the update first. a repair reaches current state only, so a read
 * of saved state goes on from a state saved after it.
 */
export function unreadRecordRemedy(record = "this record", read: "current" | "saved" = "current"): string {
  return `If a newer ARC build wrote ${record}, update this checkout's ARC CLI and retry. If the record is damaged, ${read === "current"
    ? "restore a valid version and retry."
    : "repair the current record and use a saved state from after the repair; a repair cannot change an earlier one."}`;
}

/** the warning for a wait that a write sets on something that is not open, such as a misspelled name */
import { shareEntryReadings } from "./entry-readings.js";
import type { EntryName } from "./left-entry.js";
import { describeWaitValues, readWait } from "./readiness.js";
import type { InboxContext, InboxWarning } from "./types.js";

/** an entry that a write puts in a list, with the wait it gives the entry, undefined when it sets none */
export interface WrittenWait extends EntryName { line: string | undefined }

/** warn of each wait that names something not open: a name that matches nothing reads as over at once
 * @param written - every entry the request writes; open work is read once for all of them, and only when one sets a wait
 * @param context - store, identity, clock and worktree
 * @returns one warning for each such entry. a name that fits two open items gives none, since it does match open work.
 */
export async function warnOfWaits(written: readonly WrittenWait[], context: InboxContext): Promise<InboxWarning[]> {
  const readings = shareEntryReadings(context), warnings: InboxWarning[] = [];
  for (const { list, id, line } of written) {
    if (line === undefined) continue;
    const { values } = await readWait(line, readings), unmatched = values.filter(({ state, found }) => state !== "open" && found.length === 0);
    if (unmatched.length > 0) warnings.push({ code: "wait-not-open",
      reason: `Entry ${list}:${id} waits on something that was not found open: ${describeWaitValues(unmatched)}. Check it for a misspelling, because a wait that is over holds nothing back.` });
  }
  return warnings;
}

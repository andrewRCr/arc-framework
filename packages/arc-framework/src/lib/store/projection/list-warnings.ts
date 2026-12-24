/** tell the person about a list that taking in an edited file left close to its size cap */
import { fillingListWarnings, type FillingListWarning } from "../filling-lists.js";
import type { WriteResult } from "../write.js";
import { projectionProcessState } from "./process-state.js";

/** account for one edit that landed. `arc save` holds its own checkout's writes for its result. every other command, a
 * sibling checkout's edit, and one that lands after the save has answered print a notice instead.
 * @param checkout - the checkout whose file was taken in
 * @param written - the write as the store returned it
 */
export function recordListWrite(checkout: string, written: WriteResult): void {
  const state = projectionProcessState(), { command, unansweredWrites } = state;
  if (command?.mode === "save" && command.checkout === checkout && unansweredWrites !== null) { unansweredWrites.push(written); return; }
  state.notices.push(...fillingListWarnings({ writes: [written] }).map(({ reason }) => reason));
}

/** close the save's account, for the one result it gives
 * @returns a warning for each list that the save's writes left filling up
 */
export function takeSavedListWarnings(): FillingListWarning[] {
  const state = projectionProcessState(), writes = state.unansweredWrites ?? [];
  state.unansweredWrites = null;
  return fillingListWarnings({ writes });
}

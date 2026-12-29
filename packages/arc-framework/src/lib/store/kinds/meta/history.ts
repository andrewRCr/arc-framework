/** read semantic metadata from a retained role write */
import type { HistoryEntry } from "../../contract.js";
import { parseMetaRecord } from "../../../active/meta-reader.js";

/** recover the recorded next action of an exact historical meta entry */
export function readHistoricalMetaNextAction(entry: HistoryEntry): string | null {
  if (entry.reference.kind !== "work-item/meta" || entry.content === null) return null;
  return parseMetaRecord(entry.content).nextAction;
}

/** recover the recorded State of an exact historical meta entry, or null for another record or a removal */
export function readHistoricalMetaState(entry: HistoryEntry): string | null {
  if (entry.reference.kind !== "work-item/meta" || entry.content === null) return null;
  return parseMetaRecord(entry.content).state;
}

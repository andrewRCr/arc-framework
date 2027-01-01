/** take back every approval of an Errand's merge given ahead, and say what may still land */
import { appendEnding, callsForEnding, endingNotStored, holdLog, stopReason, type AppendEntry, type EndingNotStored, type FindErrandLog, type HeldLog } from "./ending.js";
import type { WordOfferReads } from "./offer.js";

/** what became of a withdrawal. `detail` is for the person who took the approval back. */
export type MergeWordWithdrawResult =
  | {
    readonly state: "withdrawn";
    /** the ID of the entry that ends every approval this clone has read */
    readonly ending: string;
    /** whether a merge was already sent on an approval, as far as the log can be read, with no landing recorded */
    readonly mayStillLand: "yes" | "no" | "not-known";
    /** whether another copy of the repository may hold the approval that was meant */
    readonly heldElsewhere: boolean;
    readonly detail: string;
  }
  | { readonly state: "nothing-to-withdraw"; readonly code: "no-log" | "step-off" | "settings-unread"; readonly detail: string }
  | EndingNotStored;

/** what a withdrawal reads and writes. none of it reaches the network. */
export interface MergeWordWithdrawPorts {
  readonly offer: Pick<WordOfferReads, "baseCopy">;
  readonly log: FindErrandLog;
  readonly append: AppendEntry;
}

const NOT_TAKEN_BACK = "The approval is not taken back.";
const ELSEWHERE = "If an approval was given in another copy of the repository, take it back there";
const LANDING = { yes: " A merge was already started on an approval, and no landing is recorded, so it may still land. If it does, revert it.",
  "not-known": " Part of the Errand's log can't be read here, so a merge may already have been started on an approval. If one lands, revert it.", no: "" } as const;

/**
 * take back every approval of an Errand's merge that this clone has read
 *
 * an empty log gets its first entry only while the base branch has the step on, and so nothing else reads the switch.
 * @param slug - the Errand whose merge was approved
 */
export async function withdrawMergeWord(slug: string, ports: MergeWordWithdrawPorts): Promise<MergeWordWithdrawResult> {
  let held: HeldLog | null;
  try {
    const found = await ports.log(slug);
    held = found === null ? null : holdLog(found);
  } catch (error) { return endingNotStored(NOT_TAKEN_BACK, stopReason(error), null); }
  if (held === null) return nothing("no-log", "This project keeps ARC's state on its branches, where no merge is approved ahead.");
  const off = callsForEnding(held) ? null : await readSwitchedOff(ports.offer);
  if (off !== null) return off;
  const stored = await appendEnding(ports.append, { reference: held.reference }, held.clone, "Merge approval taken back");
  if (!("id" in stored)) return endingNotStored(NOT_TAKEN_BACK, stored, held);
  const { clone, entries } = held, words = entries.filter(entry => entry.type === "merge-word" && entry.entry === "word");
  const mayStillLand = readLanding(held), heldElsewhere = words.length === 0 || words.some(word => word.clone !== clone);
  return { state: "withdrawn", ending: stored.id, mayStillLand, heldElsewhere,
    detail: `Every approval of this Errand's merge that this copy of the repository has read is taken back.${LANDING[mayStillLand]}${heldElsewhere ? ` ${ELSEWHERE}: this reaches it only once both copies have synchronized.` : ""}` };
}

function nothing(code: "no-log" | "step-off" | "settings-unread", why: string): MergeWordWithdrawResult {
  return { state: "nothing-to-withdraw", code, detail: `There is nothing to take back. ${why}` };
}

/** say why an empty log takes no entry, or null while the base branch has the step on */
async function readSwitchedOff({ baseCopy }: MergeWordWithdrawPorts["offer"]): Promise<MergeWordWithdrawResult | null> {
  const none = `No merge of this Errand was approved ahead here. ${ELSEWHERE}.`;
  try {
    const { settings } = await baseCopy();
    return settings.state === "on" ? null : nothing(settings.state === "off" ? "step-off" : "settings-unread", none);
  } catch { return nothing("settings-unread", none); }
}

function readLanding({ entries, whole }: HeldLog): "yes" | "no" | "not-known" {
  const landed = entries.some(({ type }) => type === "close");
  if (!landed && entries.some(entry => entry.type === "act" && "word" in entry)) return "yes";
  return whole || landed ? "no" : "not-known";
}

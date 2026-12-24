/** take in remote state ahead of a handoff write without letting an unreachable remote stop it */
import type { StoreSyncPort } from "../store/operational-sync.js";
import { consumePull, writePullNotices } from "../store/pull-consumption.js";
import { StoreRefusalError } from "../store/refusal-error.js";
import type { StoreRefusal } from "../store/refusal.js";

/** a finished attempt, with why the remote went unchecked when it did, or the refusal of a store that moved */
export type HandoffPull = { status: "ready"; unchecked: string | null } | { status: "refused"; refusal: StoreRefusal };

/**
 * pull once. a pull that did not complete is reported and never refused: the session is ending, so its handoff has to
 * land with or without the remote.
 */
export async function pullBeforeHandoff(sync: StoreSyncPort, writeNotice?: (line: string) => void): Promise<HandoffPull> {
  try {
    const pulled = await sync.pull();
    const consumed = consumePull(pulled);
    writePullNotices(consumed.notices, writeNotice);
    if (consumed.kind === "stop") return unchecked(consumed.reason);
    if (consumed.designationNotice !== undefined) return unchecked(consumed.designationNotice);
    if (pulled.status === "no-identity") return unchecked(pulled.remedy?.text ?? "This clone has no ARC identity.");
    return { status: "ready", unchecked: null };
  } catch (error) {
    if (error instanceof StoreRefusalError) return { status: "refused", refusal: error.refusal };
    return unchecked(error instanceof Error ? error.message : String(error));
  }
}

function unchecked(reason: string): HandoffPull {
  return { status: "ready", unchecked: "The handoff was written without checking the remote, where this design unit may"
    + ` already have ended or been handed off again. ${reason}` };
}

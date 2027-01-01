/** an ending added to an Errand's log, in a form that never lets a write that failed pass for one that was stored */
import type { RecordReference, Remedy } from "../store/index.js";
import type { AutonomyEntry, LoggedEntry } from "../store/kinds/autonomy-log/index.js";
import { StoreRefusalError } from "../store/refusal-error.js";
import type { ErrandLogAppend, ErrandLogTarget } from "./errand-log-append.js";
import { readErrandLog } from "./errand-log-read.js";
import type { WordOfferReads } from "./offer.js";

/** an Errand's log as a command read it */
export interface HeldLog {
  readonly clone: string;
  readonly reference: RecordReference;
  readonly entries: readonly LoggedEntry[];
  /** whether those are all of its entries. one it can't read or doesn't know may be an approval too. */
  readonly whole: boolean;
}

/** find the log of the open Errand with this slug, and give null where the project keeps none */
export type FindErrandLog = (slug: string) => Promise<Awaited<ReturnType<WordOfferReads["log"]>> | null>;

/** take a log's entries out of its text, and keep whether they are all of them */
export function holdLog({ clone, content, observed: { reference } }: Awaited<ReturnType<WordOfferReads["log"]>>): HeldLog {
  const reading = readErrandLog(content);
  return reading.status === "unreadable" ? { clone, reference, entries: [], whole: false }
    : { clone, reference, entries: reading.entries, whole: reading.unknown.length + reading.malformed.length === 0 };
}

/** whether an Errand was offered an approval before, so that whatever asks about it or takes one back leaves an ending */
export function callsForEnding({ entries, whole }: HeldLog): boolean {
  return !whole || entries.some(({ type }) => type === "merge-word");
}

/** add one entry to an Errand's log, under a title that says what it came from */
export type AppendEntry = (log: ErrandLogTarget, entry: AutonomyEntry, title: string) => Promise<ErrandLogAppend>;

/** why something was not done, and what to do about it */
export interface StopReason { readonly code: string; readonly condition: string; readonly remedy: Remedy }

/** read a failure as a stop, in the store's own words where it is the store's */
export function stopReason(error: unknown): StopReason {
  if (error instanceof StoreRefusalError) return error.refusal;
  return { code: "failed", condition: error instanceof Error ? error.message : String(error), remedy: { text: "Repair what this names, then run the command again." } };
}

/** an ending that was due and is not in the log, with what becomes of an approval given before it */
export interface EndingNotStored {
  readonly state: "ending-not-stored";
  readonly code: string;
  readonly detail: string;
  readonly earlierApproval: "stands" | "none" | "not-known";
  readonly remedy: Remedy;
}

/** add an ending, which stops every approval that does not list it */
export async function appendEnding(append: AppendEntry, log: ErrandLogTarget, clone: string, title: string): Promise<{ readonly id: string } | StopReason> {
  try {
    const added = await append(log, { type: "merge-word", entry: "ending", clone }, title);
    return added.status === "ok" ? { id: added.result.id } : added.refusal;
  } catch (error) { return stopReason(error); }
}

const EARLIER: Record<EndingNotStored["earlierApproval"], string> = {
  stands: " An approval given ahead before it still stands.", "not-known": " An approval given ahead before it may still stand.", none: "",
};
/**
 * say that an ending is not stored
 * @param notDone - what the command did not do, as a sentence
 * @param held - the log as it was read, or null where it could not be
 */
export function endingNotStored(notDone: string, { code, condition, remedy }: StopReason, held: HeldLog | null): EndingNotStored {
  const earlierApproval = held === null ? "not-known" : readEarlierApproval(held);
  return { state: "ending-not-stored", code, detail: `${notDone} ${condition}${EARLIER[earlierApproval]}`, earlierApproval, remedy };
}

/** whether the log holds an approval that lists every ending in it, and so one that nothing has ended */
function readEarlierApproval({ entries, whole }: HeldLog): EndingNotStored["earlierApproval"] {
  const written = entries.filter(entry => entry.type === "merge-word"), endings = written.filter(({ entry }) => entry === "ending");
  if (written.some(entry => entry.entry === "word" && endings.every(({ id }) => entry.endings.includes(id)))) return "stands";
  return whole ? "none" : "not-known";
}

/** record that a person is being asked about an Errand, and offer the approval of its merge with the ask where it can be given */
import { spineRemedy, type SpineRemedy } from "../../scripts/integration/spine-refusal.js";
import { mergeWordAskArgv, type MergeWordAsk } from "./command-lines.js";
import { appendEnding, callsForEnding, endingNotStored, holdLog, stopReason, type AppendEntry, type EndingNotStored, type FindErrandLog, type HeldLog } from "./ending.js";
import { giveInput, giveStep, tooLongReason, wordFits } from "./give-step.js";
import { readWordOffer, type WordOfferReads, type WordOfferStop } from "./offer.js";
import { describeOffer } from "./offer-text.js";

/** why an ask offers no approval: the offer's own reason, or one that only an ask can give */
export type MergeWordAskStop = WordOfferStop | "other-ask" | "too-long-to-store" | "log-changed";
/** why no approval is offered, with the step that may still bring one */
interface AskStop { readonly code: MergeWordAskStop; readonly reason: string; readonly continuation?: SpineRemedy }

/**
 * the answer to an ask. `ending` is the ID of the entry that records it, or null where there was nothing for it to end.
 * an offer holds the text to show with the ask, and the step that stores the approval once its answer is carried out.
 */
export type MergeWordAskResult =
  | { readonly state: "offered"; readonly at: MergeWordAsk; readonly ending: string; readonly offerText: string; readonly give: SpineRemedy }
  | AskStop & { readonly state: "not-offered"; readonly at: MergeWordAsk; readonly ending: string | null }
  | EndingNotStored;

/** what an ask reads and writes */
export interface MergeWordAskPorts {
  readonly offer: WordOfferReads;
  readonly log: FindErrandLog;
  readonly append: AppendEntry;
}

/** what the entry for an ask is titled, which only a reader of the log goes by */
const TITLES: Record<MergeWordAsk, string> = {
  "change-gate": "Asked at the change gate", findings: "Asked about review findings", "author-check": "Asked about the author check", other: "Asked something else",
};

const NOT_RECORDED = "This ask is not recorded.";
const OTHER_ASK = { code: "other-ask", reason: "Only the change gate, the findings ask and the author check's ask can give a merge ahead." } as const;

/**
 * record that a person is being asked about an Errand, and offer the approval of its merge where this ask can give it
 *
 * the offer's reads come first. the ask is then stored against the log as they read it, so an offer lists every ending,
 * and is made only once its own is stored. an ask that offers nothing is stored too, once the log holds an approval or an
 * earlier ask, whatever the settings say by then.
 * @param slug - the Errand asked about
 * @param at - the ask that is about to be shown
 */
export async function askAboutErrand(slug: string, at: MergeWordAsk, ports: MergeWordAskPorts): Promise<MergeWordAskResult> {
  if (at === "other") return withoutOffer(slug, at, OTHER_ASK, ports);
  const offer = await readWordOffer(slug, ports.offer);
  if (offer.status === "not-offered") return withoutOffer(slug, at, { code: offer.code, reason: offer.reason }, ports);
  const listed = offer.log.entries.flatMap(entry => entry.type === "merge-word" && entry.entry === "ending" ? [entry.id] : []);
  const held: HeldLog = { clone: offer.clone, reference: offer.log.observed.reference, entries: offer.log.entries, whole: true };
  // settled before the write, on an ID as long as the one that this ask's ending gets
  if (!wordFits(giveInput(at, offer, [...listed, "0".repeat(8)]), offer.clone)) return recordAsk(at, { code: "too-long-to-store", reason: tooLongReason(listed.length + 1) }, held, ports.append);
  const stored = await appendEnding(ports.append, offer.log.observed, offer.clone, TITLES[at]);
  if (!("id" in stored)) return stored.code !== "version-conflict" ? endingNotStored(NOT_RECORDED, stored, held)
    : recordAsk(at, logChanged(slug, at), { ...held, whole: false }, ports.append);
  return { state: "offered", at, ending: stored.id, offerText: describeOffer(at, offer), give: giveStep(giveInput(at, offer, [...listed, stored.id])) };
}

/** why the list an approval would carry can't be relied on, and the ask to make again for one that can */
function logChanged(slug: string, at: MergeWordAsk): AskStop {
  const reason = "Something was added to the Errand's log while this read it, so an approval given at this ask could miss it.";
  return { code: "log-changed", reason, continuation: spineRemedy(reason, "To offer the approval after all, ask again before you show anything", mergeWordAskArgv(slug, at)) };
}

/** record an ask that offers nothing, where the log holds something for it to end */
async function withoutOffer(slug: string, at: MergeWordAsk, stop: AskStop, ports: MergeWordAskPorts): Promise<MergeWordAskResult> {
  let held: HeldLog | null;
  try {
    const found = await ports.log(slug);
    held = found === null ? null : holdLog(found);
  } catch (error) { return endingNotStored(NOT_RECORDED, stopReason(error), null); }
  if (held === null || !callsForEnding(held)) return { state: "not-offered", at, ...stop, ending: null };
  return recordAsk(at, stop, held, ports.append);
}

async function recordAsk(at: MergeWordAsk, stop: AskStop, held: HeldLog, append: AppendEntry): Promise<MergeWordAskResult> {
  const stored = await appendEnding(append, { reference: held.reference }, held.clone, TITLES[at]);
  if (!("id" in stored)) return endingNotStored(NOT_RECORDED, stored, held);
  return { state: "not-offered", at, ...stop, ending: stored.id };
}

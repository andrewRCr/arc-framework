/** store the approval an ask offered, once its answer is carried out: one for each ask, at the head that answer left */
import { spineRemedy, type SpineRemedy } from "../../scripts/integration/spine-refusal.js";
import type { StoreRefusal } from "../store/index.js";
import { StoreRefusalError } from "../store/refusal-error.js";
import { mergeWordGiveArgv } from "./command-lines.js";
import { holdLog, type AppendEntry, type HeldLog } from "./ending.js";
import type { ErrandLogEntryRefusal } from "./errand-log-append.js";
import { tooLongReason, wordEntry, wordTitle, type MergeWordGiveInput } from "./give-step.js";
import type { HeldErrand, WordOfferReads } from "./offer.js";

/** why an answer's approval is not stored, so that the merge is asked for */
export type MergeWordGiveStop =
  /** the checkout no longer holds the Errand under the claim the ask was about */
  | "claim-not-held"
  | "base-changed"
  | "step-off"
  /** the log has an open conflict, or holds what this build can't read or doesn't know */
  | "log-not-usable"
  | "other-clone"
  /** an ask or a withdrawal came after the ask that offered this approval */
  | "unlisted-ending"
  /** an ending the approval lists is no longer there */
  | "missing-ending"
  /** the ask's one approval was stored at another head */
  | "given-at-other-head"
  | "too-long-to-store"
  /** the log changed between the read and the write, and the same step says which of the others holds */
  | "log-changed";

interface GiveStop { readonly code: MergeWordGiveStop; readonly reason: string; readonly continuation?: SpineRemedy }

/** what became of an answer's approval. `word` is the ID of its entry, and `head` the commit it approves. */
export type MergeWordGiveResult =
  | { readonly state: "written" | "already-written"; readonly word: string; readonly head: string }
  | GiveStop & { readonly state: "not-written" };

/** what storing an approval reads and writes. none of it reaches the network. */
export interface MergeWordGivePorts {
  readonly offer: Pick<WordOfferReads, "checkout" | "baseCopy" | "log">;
  /** the commit the Errand's branch is at */
  readonly head: (branch: string) => Promise<string>;
  readonly append: AppendEntry;
}

/**
 * store the approval an ask offered, at the head its answer left
 *
 * the approval goes in only against the log it was checked on. so of two runs for one answer, even with a commit between
 * them, one is refused, and its next run finds the other's approval.
 * @param input - what the ask went by, as the offer printed it
 * @throws where a read fails, or the store refuses the write for any other reason than a changed log
 */
export async function giveMergeWord(input: MergeWordGiveInput, { offer, head: readHead, append }: MergeWordGivePorts): Promise<MergeWordGiveResult> {
  const errand = judgeClaim(await offer.checkout(), input);
  if ("code" in errand) return { state: "not-written", ...errand };
  const switched = judgeSwitch(await offer.baseCopy(), input);
  if (switched !== null) return { state: "not-written", ...switched };
  const read = await offer.log(errand), held = holdLog(read);
  const unusable = judgeLog(held, (read.observed.expected?.conflicts.length ?? 0) > 0, input);
  if (unusable !== null) return { state: "not-written", ...unusable };
  const head = await readHead(input.claim.branch), given = held.entries.flatMap(entry => entry.type === "merge-word" && entry.entry === "word" ? [entry] : []);
  // the log holds the endings the input lists and no other, so a word that lists as many was given at the same ask
  const [earlier] = given.filter(({ endings }) => input.endings.every(id => endings.includes(id)));
  if (earlier !== undefined) return earlier.head === head ? { state: "already-written", word: earlier.id, head }
    : { state: "not-written", code: "given-at-other-head", reason: `This ask's approval was stored at ${earlier.head}, and ${input.claim.branch} is at ${head} now. One ask approves one commit.` };
  const added = await append(read.observed, wordEntry(input, held.clone, head), wordTitle(input));
  if (added.status === "ok") return { state: "written", word: added.result.id, head };
  const { refusal } = added;
  if (refusal.code === "version-conflict") return { state: "not-written", ...logChanged(input) };
  if (isTooLong(refusal)) return { state: "not-written", code: "too-long-to-store", reason: tooLongReason(input.endings.length) };
  throw new StoreRefusalError(refusal, true);
}

function isTooLong(refusal: StoreRefusal | ErrandLogEntryRefusal): refusal is ErrandLogEntryRefusal {
  return refusal.code === "endings-do-not-fit" || refusal.code === "entry-too-long";
}

function judgeClaim({ errand }: Awaited<ReturnType<WordOfferReads["checkout"]>>, { claim }: MergeWordGiveInput): HeldErrand | GiveStop {
  if (errand === null) return { code: "claim-not-held", reason: `This checkout holds no Errand whose merge can be approved. Run this in the checkout of ${claim.slug}.` };
  return errand.slug === claim.slug && errand.claimId === claim.claimId && errand.branch === claim.branch ? errand
    : { code: "claim-not-held", reason: `This checkout holds the Errand ${errand.slug} under another claim than the one the approval was given for.` };
}

/** read the switch off the base branch the approval names. a copy that can't be read is a failure, and no answer. */
function judgeSwitch({ branch, settings }: Awaited<ReturnType<WordOfferReads["baseCopy"]>>, { base }: MergeWordGiveInput): GiveStop | null {
  if (branch !== base) return { code: "base-changed", reason: `The approval is for a merge into ${base}, and branch.base names ${branch} now.` };
  if (settings.state === "unread") throw new Error(settings.reason);
  return settings.state === "on" ? null : { code: "step-off", reason: `Approving a merge ahead is off on ${base} now: ${settings.reason}.` };
}

/** refuse a log on which the approval would count for nothing as soon as it is stored */
function judgeLog({ entries, whole, clone }: HeldLog, conflicted: boolean, { endings }: MergeWordGiveInput): GiveStop | null {
  const written = entries.filter(entry => entry.type === "merge-word"), ended = written.flatMap(({ entry, id }) => entry === "ending" ? [id] : []);
  if (conflicted) return { code: "log-not-usable", reason: "The Errand's log has an open conflict, so no approval in it counts." };
  if (!whole) return { code: "log-not-usable", reason: "The Errand's log holds something this version of ARC can't read or does not know, so no approval in it counts." };
  if (written.some(entry => entry.clone !== clone)) return { code: "other-clone", reason: "The Errand's log holds an entry from another copy of the repository or another identity, so no approval in it counts." };
  if (ended.some(id => !endings.includes(id))) return { code: "unlisted-ending", reason: "Since the ask this approval was given at, the person was asked about the Errand again or took their approval back." };
  if (endings.some(id => !ended.includes(id))) return { code: "missing-ending", reason: "The Errand's log no longer holds every ask the approval lists." };
  return null;
}

function logChanged(input: MergeWordGiveInput): GiveStop {
  const reason = "The Errand's log changed while the approval was being stored, so nothing was written.";
  return { code: "log-changed", reason, continuation: spineRemedy(reason, "Run the same step again", mergeWordGiveArgv(input.claim.slug), input) };
}

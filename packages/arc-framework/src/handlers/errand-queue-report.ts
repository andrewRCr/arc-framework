/** Human Errand output retains every reported queue member and its supplied repair. */
import { describeNextOffer, type ErrandOffer } from "../lib/inbox/offer-reference.js";
import type { QueueReference } from "../lib/inbox/queue-ranks.js";
import type { CloseQueueOffer } from "../lib/inbox/close-offer.js";
import { ErrandTerminalResultSchema, type ErrandTerminalResult } from "../lib/errand/terminal-result.js";
import type { QueueOfferProblem } from "../lib/inbox/offer.js";
import { tellRunEnd, type RunEndNews } from "../lib/autonomy/run-end.js";
import { MAX_LOCUS_OPAQUE_CHARS } from "../lib/locus/schema/limits.js";

/** say which queued entries ended with the Errand that held them */
export function describeFinishedEntries(finished: readonly QueueReference[]): string[] {
  return finished.map(({ inbox, id }) => `Queued entry ${inbox}:${id} finished with this Errand.`);
}

/** Append qualified queue reports without changing the machine result or an empty report's narration. */
export function formatErrandQueueReport(result: {
  recommendedPromptText: string;
  operation?: string;
  nextOffer?: ErrandOffer | null;
  leftOut?: readonly QueueOfferProblem[];
  skipped?: readonly QueueOfferProblem[];
  finished?: readonly QueueReference[];
}): string {
  const lines = [result.recommendedPromptText];
  const next = result.operation === "errand-close" && result.nextOffer?.version !== undefined ? describeNextOffer(result.nextOffer) : null;
  // a close says by itself how to start an entry that has an approval, where its text has room for it
  if (next !== null && !result.recommendedPromptText.endsWith(next)) lines.push(next);
  lines.push(...describeFinishedEntries(result.finished ?? []));
  for (const [label, problems] of [["Left out", result.leftOut ?? []], ["Skipped", result.skipped ?? []]] as const) {
    for (const problem of problems) lines.push(`${label} ${problem.inbox}:${problem.id}: ${problem.reason} ${problem.remedy.text}`);
  }
  return lines.join("\n");
}


/** attach a close's tentative queue report only after its terminal result confirms success, and say how the next entry is started
 * where nobody has to be asked about it */
export function withCloseQueueReport(result: ErrandTerminalResult, offer: CloseQueueOffer | null): ErrandTerminalResult {
  if (offer === null || (result.outcome !== "applied" && result.outcome !== "idempotent")) return result;
  const { leftOut, skipped, finished } = offer;
  return ErrandTerminalResultSchema.parse({ ...result, leftOut, skipped, recommendedPromptText: addContinuation(result), ...(finished.length === 0 ? {} : { finished }) });
}

/** add how to start the next entry where nobody has to be asked about it. the Errand is closed by now, so text that would not fit is left to the offer itself */
function addContinuation({ recommendedPromptText: said, nextOffer }: Extract<ErrandTerminalResult, { outcome: "applied" | "idempotent" }>): string {
  const whole = nextOffer?.approved === undefined ? said : `${said} ${describeNextOffer(nextOffer)}`;
  return whole.length <= MAX_LOCUS_OPAQUE_CHARS ? whole : said;
}

/** tell last what became of the Errand's run, in the room that everything else has left in the result */
export function withRunEndNews(result: ErrandTerminalResult, news: RunEndNews | null): ErrandTerminalResult {
  if (news === null || (result.outcome !== "applied" && result.outcome !== "idempotent")) return result;
  return ErrandTerminalResultSchema.parse({ ...result, recommendedPromptText: tellRunEnd(result.recommendedPromptText, news, MAX_LOCUS_OPAQUE_CHARS) });
}

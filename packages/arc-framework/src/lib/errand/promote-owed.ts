/** hold a promotion back while its person is owed an answer, and name the command that settles each thing owed */
import type { AutonomyLogReading } from "../autonomy/log-reading.js";
import { listWaiting, type WaitingEntry } from "../autonomy/offered-answers.js";
import { fitItems } from "../autonomy/run-end.js";
import { asSentence } from "../autonomy/stop-report.js";
import { MAX_LOCUS_OPAQUE_CHARS } from "../locus/schema/limits.js";
import { unreadRecordRemedy } from "../store/unread-record-remedy.js";

/** the promotion that was asked for, and what it has done by the time it looks */
export interface OwedPromotion {
  readonly slug: string;
  /** the command that asks for it again */
  readonly retry: string;
  /** where the Errand is open again, where the promotion had to resume it, with anything that resume has to say */
  readonly resumed: { readonly checkoutPath: string; readonly note: string | null } | null;
}

/**
 * say why a promotion can't go ahead: a stop or a decision with no answer, or a reversal with nothing logged about what was
 * done, since nothing in a design unit asks about them again. a log that this build can't read whole can hold one too.
 * @param owed - what the log says is owed, or null where it could not be read
 * @returns the whole text of the refusal, which fits its result, or null where nothing is owed
 */
export function describeOwed(owed: AutonomyLogReading | null, { slug, retry, resumed }: OwedPromotion): string | null {
  const where = resumed === null ? "" : ` The Errand is open again in '${resumed.checkoutPath}', so settle it there.${resumed.note === null ? "" : ` ${resumed.note}`}`;
  if (owed?.status !== "whole") return `Errand ${slug} was not promoted. Its autonomy log ${owed === null ? "could not be read" : "holds an entry that this version of ARC does not know"}, `
    + `so it can't tell whether an answer is still owed. ${unreadRecordRemedy("the autonomy log")}${where}\n\nThe command to retry: ${retry}`;
  const items = [
    ...listWaiting({ unansweredStops: owed.unansweredStops, owedDecisions: [] }).map(stop => `**A stop with no answer.** ${asSentence(stop.about)}${
      stop.recommendation === undefined ? "" : ` Recommended: ${asSentence(stop.recommendation)}`} ${answerWith(stop)}`),
    ...owed.owedDecisions.map(decision => `**A decision to confirm or reverse.** ${asSentence(decision.text)} Undecided: ${asSentence(decision.undecided)} Chosen: ${asSentence(decision.chosen)} `
      + `Set aside: ${asSentence(decision.setAside)} ${listWaiting({ unansweredStops: [], owedDecisions: [decision] }).map(answerWith).join(" ")}`),
    ...owed.reversals.filter(({ done }) => done.length === 0).map(({ of, decision, answers }) => `**A reversal with nothing logged about what was done.** ${
      decision === null ? "The log does not hold the decision." : asSentence(decision.text)} ${answers.map(({ text }) => `The answer: ${asSentence(text)}`).join(" ")} `
      + `Make the correction, then log it with \`arc autonomy note -\` and this on stdin: \`${JSON.stringify({ schemaVersion: 1, kind: "correction", reverses: of, text: "<what was done>" })}\``),
  ];
  if (items.length === 0) return null;
  const lead = `Errand ${slug} was not promoted. Nothing in a design unit asks about its run again, so settle each of these first.${where}`;
  return fitItems(items, MAX_LOCUS_OPAQUE_CHARS, (shown, left) => [lead, ...shown.length === 0 ? [] : [shown.map(item => `- ${item}`).join("\n")],
    ...left === 0 ? [] : [`${left} ${shown.length === 0 ? "" : "more "}did not fit here. \`arc autonomy show ${slug}\` lists each.`],
    `An answer is the person's own words, on stdin. Then retry: ${retry}`].join("\n\n"));
}

function answerWith({ answers }: WaitingEntry): string {
  return `Answer with ${answers.map(({ command }) => `\`${command.join(" ")}\``).join(" or ")}.`;
}

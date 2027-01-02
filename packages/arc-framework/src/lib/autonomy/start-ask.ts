/** the one question of a start that nobody was asked about and that could not use its entry's approval: what changed or which setting forbids a run, and the commands for each answer */
import { caughtErrorMessage } from "../errors.js";
import { formatErrandOpenCommand, type ErrandOpenInput } from "../errand/open-input.js";
import type { ErrandOperationResult } from "../errand/operation-result.js";
import { explainEntryRefusal } from "../errand/result-common.js";
import { MAX_LOCUS_OPAQUE_CHARS } from "../locus/schema/limits.js";
import type { Store } from "../store/contract.js";
import { raiseEntryGrants } from "./entry-grants.js";
import type { StartPlace, UnusedApproval } from "./start-grant.js";
import { questionOf, type AskedRun } from "./start-result.js";

/** where a start with nobody asked ran, and the open as it was asked for */
export interface UnaskedStartPorts extends StartPlace { readonly store: Store; readonly open: ErrandOpenInput }

/**
 * add to the refusal of a start that nobody was asked about, and whose approval can't be used, what the person is asked and the
 * commands for each answer. the question is about the entry in the queue, as `arc autonomy set merge-ready --entries` composes it
 * in the checkout the start ran in, so that the same ID answers it and the same start then goes ahead
 */
export async function askAboutStart(result: ErrandOperationResult, unused: UnusedApproval, ports: UnaskedStartPorts): Promise<ErrandOperationResult> {
  if (result.outcome !== "refused" || !("condition" in result)) return result;
  const { entry, because, changed, report } = unused, { condition } = result;
  // a yes to a run would be refused under the setting, and could not be written over an approval this build can't read
  const asked: EntryQuestion = because === "setting" || because === "unreadable" ? { question: null, problem: null } : await askForEntry(entry, ports);
  const { toPerson, toSession } = wordsFor(unused, asked);
  const tell = (again: Again) => {
    const remedy = { text: `Show the person the approval's report${asked.question === null ? "" : ", and then the confirmation's text whole and unchanged, with the pre-flight beside it"}. Run each command in this checkout. ${toSession(again)}` };
    return { remedy, recommendedPromptText: explainEntryRefusal({ condition, remedy }) };
  };
  const whole = tell((...left) => `\`${formatErrandOpenCommand({ ...ports.open, ...Object.fromEntries(left.map(option => [option, undefined])) })}\``);
  // a long intent can take the commands past what a result's text holds, and the session has just run this one
  const told = whole.recommendedPromptText.length <= MAX_LOCUS_OPAQUE_CHARS ? whole : tell((...left) => `this same command${left.length === 0 ? "" : ` without ${left.map(option => OPTIONS[option]).join(" and ")}`}`);
  return { ...result, ...told, approval: { state: "not-used", entry, because, changed: [...changed], report: `${report}\n\nNothing has been opened. ${toPerson}`, question: asked.question === null ? null : questionOf(asked.question) } };
}

const OPTIONS = { onApproval: "--on-approval", fromOffer: "--from-offer" } as const;
/** name the open that is to run again, with the options named left out */
type Again = (...left: readonly (keyof typeof OPTIONS)[]) => string;

/** say what the person can answer, and which commands each answer takes. neither answer leads to another question */
function wordsFor({ entry, because }: UnusedApproval, { question, problem }: EntryQuestion): { readonly toPerson: string; readonly toSession: (again: Again) => string } {
  const stops = "it keeps the stops an Errand has without one", start = `**Do you want entry \`${entry}\` started with no run?** Then ${stops}.`;
  const withoutRun = (again: Again): string => `For a start with no run, run \`arc autonomy set task --entries ${entry}\`, and then ${again("onApproval")}, which asks nothing more.`;
  if (question !== null) return { toPerson: `The text below asks you for a run of the entry as it stands now. You can also have it started with no run, and then ${stops}.`,
    toSession: again => `For a run, on their explicit yes to that text, run \`arc autonomy set merge-ready --entries ${entry} --confirm ${question.confirmation.id}\`, and then ${again()}. ${withoutRun(again)}` };
  if (problem !== null) return { toPerson: `No new question about a run can be put yet. ${problem.condition} ${start}`,
    toSession: again => `No new question about a run can be put yet. ${problem.condition} ${problem.remedy} Once that is put right, ${again()} puts it. ${withoutRun(again)}` };
  // no command takes back an approval that this build can't read, save a change to the queue that drops its entry
  if (because === "unreadable") return { toPerson: `To use the approval, update ARC here first. ${start}`,
    toSession: again => `To use the approval, update ARC here, and then run ${again()}. For a start with no run, take the entry off the queue with \`arc errand queue set\`, which takes the approval away with it, `
      + `and then run ${again("fromOffer", "onApproval")}, which asks nothing more.` };
  return { toPerson: `${start} Your approval is taken back first, so a later change of that setting brings no run back.`,
    toSession: again => `There is no text to confirm, since a yes to a run would be refused. ${withoutRun(again)}` };
}

/** the question for an entry, or what stands in its way where one could be put */
type EntryQuestion = { readonly question: AskedRun; readonly problem: null } | { readonly question: null; readonly problem: { readonly condition: string; readonly remedy: string } | null };
/** compose the question for the entry as it is queued. a failure here is only said, since the entry can start with no run all the same */
async function askForEntry(entry: string, ports: UnaskedStartPorts): Promise<EntryQuestion> {
  try {
    const asked = await raiseEntryGrants({ ...ports, entries: [entry], reviewSource: null, confirm: null });
    if (asked.outcome === "confirmation-required") return { question: asked, problem: null };
    if (asked.outcome === "applied") throw new Error("A question that nobody has answered gives no grant");
    return { question: null, problem: { condition: asked.condition, remedy: asked.remedy.text } };
  } catch (error) {
    return { question: null, problem: { condition: `It could not be composed: ${caughtErrorMessage(error)}.`, remedy: "Repair what stopped it." } };
  }
}

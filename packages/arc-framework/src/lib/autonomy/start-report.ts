/** say in an open's result what became of the approval that its entry had, and of the run that an undone open ended. it asks again where a yes can still give the Errand a run */
import { caughtErrorMessage } from "../errors.js";
import type { ErrandOperationResult } from "../errand/operation-result.js";
import { MAX_LOCUS_OPAQUE_CHARS } from "../locus/schema/limits.js";
import type { Store } from "../store/contract.js";
import { raiseErrandGrant, type RaiseInput } from "./raise.js";
import { tellRunEnd, type RunEndNews } from "./run-end.js";
import type { StartApproval, StartPlace, UnusedApproval } from "./start-grant.js";
import type { UnusedCause } from "./start-result.js";

/** where a question about the open Errand is composed: the store, and all of a start's place but its checkout */
export interface StartReportPorts extends Omit<StartPlace, "checkoutRoot"> { readonly store: Store }
type Question = Pick<Extract<Awaited<ReturnType<typeof raiseErrandGrant>>, { outcome: "confirmation-required" }>, "confirmation" | "preflight">;

/**
 * add to an open's result what became of its entry's approval. the question is composed in the checkout that the Errand
 * has, as `arc autonomy set merge-ready` composes it there, so that the same ID answers it
 */
export async function reportStartApproval(result: ErrandOperationResult, approval: StartApproval, ports: StartReportPorts): Promise<ErrandOperationResult> {
  const said = (words: string): string => `${result.recommendedPromptText} ${words}`, { entry } = approval;
  if (result.outcome !== "applied" && result.outcome !== "idempotent") {
    const recovery = "entryRecovery" in result ? result.entryRecovery : undefined;
    return recovery === undefined ? result : { ...result, recommendedPromptText: said(recovery.disposition === "returned" ? describeUndone(approval) : describeKept(approval)) };
  }
  if (approval.state === "moved") {
    const { id, level, clone, generation, spanStart } = approval.grant;
    return { ...result, approval: { state: "moved", entry, grant: { id, level, clone, generation, spanStart } },
      recommendedPromptText: said(describeMoved(approval)) };
  }
  const { because, changed, report } = approval, without = NOT_ASKED[because];
  const asked = without === undefined && result.allocation !== null ? await askAgain(result.allocation.checkoutPath, ports) : { without: without ?? "" };
  const question = "without" in asked ? null : { confirmation: asked.confirmation, preflight: { commands: [...asked.preflight.commands], unusable: [...asked.preflight.unusable], text: asked.preflight.text } };
  const next = "without" in asked ? asked.without : `Show the person the approval's report, and then the confirmation's text whole and unchanged, with the pre-flight beside it. On their explicit yes to that text, run in the Errand's checkout: arc autonomy set merge-ready --confirm ${asked.confirmation.id}`;
  return { ...result, approval: { state: "not-used", entry, because, changed: [...changed], report, question }, recommendedPromptText: said(`${describeUnused(approval)} ${next}`) };
}

/** add to the result of an open that undid its claim what the person has to hear of the run that ended with it */
export function reportUndoneRun(result: ErrandOperationResult, news: RunEndNews): ErrandOperationResult {
  return { ...result, recommendedPromptText: tellRunEnd(result.recommendedPromptText, news, MAX_LOCUS_OPAQUE_CHARS) };
}

const ASK = "Where the person wants a run of this Errand all the same, arc autonomy set merge-ready asks for one in its checkout.";
const ASK_ONCE_OPEN = "Once the Errand is open, arc autonomy set merge-ready asks for a run again.";
/** why no question is put, for each cause that no answer about the Errand as it stands would settle */
const NOT_ASKED: Partial<Record<UnusedCause, string>> = { setting: "No new question is put, since a yes to one would be refused.", "another-identity": ASK, "left-queue": ASK };

function describeMoved({ entry }: Pick<StartApproval, "entry">): string { return `The Errand has the grant that entry ${entry} was approved with, for a run to the merge ask.`; }

/** say what the Errand of an open that stopped after its claim has. the next open only resumes it, so this is the one place that can */
function describeKept(approval: StartApproval): string {
  return approval.state === "moved" ? describeMoved(approval) : `${describeUnused(approval)} ${NOT_ASKED[approval.because] ?? ASK_ONCE_OPEN}`;
}

/** say that an entry is back with no approval, and how it gets one again. it has left the queue by then, and only a queued entry can be approved */
function describeUndone(approval: StartApproval): string {
  const gone = "The approval it had ended with the start that was undone.";
  if (approval.state === "not-used" && approval.because === "setting") return `${gone} ${approval.condition} While that holds, no new approval can be given.`;
  return `${gone} For a run, ask the person again once it is queued and before it starts: arc autonomy set merge-ready --entries ${approval.entry}`;
}

function describeUnused({ entry, condition }: UnusedApproval): string {
  return `The approval of entry ${entry} was not used, so the Errand has no grant and keeps the stops it has without one. ${condition}`;
}

/** compose the question for the open Errand. it is open whatever this finds, so a failure here is only said */
async function askAgain(checkoutRoot: string, ports: StartReportPorts): Promise<Question | { readonly without: string }> {
  const input: RaiseInput = { ...ports, checkoutRoot, plan: null, reviewSource: null, move: false, confirm: null };
  try {
    const asked = await raiseErrandGrant(input);
    if (asked.outcome === "confirmation-required") return asked;
    return { without: asked.outcome === "refused" ? `No new question can be put yet. ${asked.condition} ${asked.remedy.text}` : "It has a grant by now." };
  } catch (error) {
    return { without: `No new question could be composed: ${caughtErrorMessage(error)}. Ask for one with arc autonomy set merge-ready in the Errand's checkout.` };
  }
}

/** what an open prints below its own words for the person to answer, or null where it asks nothing */
export function describeStartQuestion(result: ErrandOperationResult): string | null {
  const approval = "approval" in result ? result.approval : undefined;
  return approval?.state !== "not-used" || approval.question === null ? null
    : [approval.report, approval.question.confirmation.text, "---", approval.question.preflight.text].join("\n\n");
}

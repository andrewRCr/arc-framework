/** the run that the Errand in this checkout is on, as its merge commands read it: what their results hand on, and the step each one is */
import type { GitExec } from "../../lib/git/exec.js";
import { resolveArcRoot } from "../../lib/paths.js";
import type { Store } from "../../lib/store/contract.js";
import type { ChecksAwaitCommandResultSchema } from "../review-gate/checks-await.js";
import { stampSteps, withoutGeneration } from "../review-gate/core/run-fields.js";
import { readReviewCheckoutErrandSelection } from "../review-gate/hosts/local/review-errand.js";
import { ReviewCommandReads } from "../review-gate/runtime/command-reads.js";
import type { ReviewInvocationInput } from "../review-gate/runtime/invocation.js";
import { readReviewRun, type ReviewRun } from "../review-gate/runtime/review-run.js";
import { takeRunStep } from "../review-gate/runtime/run-step-log.js";
import type { ErrandMergeResult } from "./errand-merge.js";
import { stepForErrandMerge, stepForWait, type RunStep } from "./run-step.js";
import type { z } from "zod";

type Checkout = ReviewInvocationInput & { readonly store?: Store };

/** read the run of the Errand whose claim this checkout holds, or null where nothing stored could hold one */
export async function readErrandRun(input: Checkout): Promise<ReviewRun | null> {
  const { cwd, store } = input;
  if (store?.capabilities.stateOffBranch !== true) return null;
  const selected = await readReviewCheckoutErrandSelection({ cwd, store });
  return selected === null ? null : readReviewRun({ ...input, workItem: selected.workItem });
}

/** print the generation that the command read, in place of the one it was given, in each step that is checked against the grant */
export function printGeneration<Result extends object>(result: Result, run: ReviewRun | null | undefined): Result {
  if (run == null) return result;
  const generation = run.standing.release?.generation, own = stampSteps(withoutGeneration(result), generation) as Result & { readonly review?: unknown };
  return "review" in own ? { ...own, review: stampSteps(own.review, generation) } : own;
}

/**
 * take the step that a result calls for, and keep the result where the log can't be written. the result says so then, since
 * nothing else tells the session that its halt or its stop is not in the log
 */
export async function takeStep<Result extends object>(result: Result, run: ReviewRun | null | undefined, step: RunStep): Promise<Result> {
  try {
    const { breakOut, diagnostics = [] } = await takeRunStep(run, step);
    return { ...addDetail(result, diagnostics.map(({ message }) => message).join(" ")), ...(breakOut && { breakOut }) };
  } catch (error) {
    if (!("detail" in result)) throw error;
    return addDetail(result, `The run's log does not hold this yet: ${error instanceof Error ? error.message : String(error)} Stop here, and ask arc autonomy boundary merge.`);
  }
}

// the most a result's detail holds
const DETAIL_LIMIT = 4_096;
function addDetail<Result extends object>(result: Result, more: string): Result {
  if (more === "" || !("detail" in result)) return result;
  return { ...result, detail: `${String(result.detail).slice(0, DETAIL_LIMIT - more.length - 1)} ${more}` };
}

/** give a merge that did not land the step it is for the Errand's run. one that landed, or has no run, is as it was */
export async function settleErrandMerge(result: ErrandMergeResult, input: Checkout): Promise<ErrandMergeResult> {
  if (result.state === "merged") return result;
  // what the merge answered is never lost to a run that can't be read. the next act reads it again, and says what is wrong
  const run = await readErrandRun(input).catch(() => null);
  return run === null ? result : printGeneration(await takeStep(result, run, stepForErrandMerge(result)), run);
}

/** log the halt at the end of a wait that settled nothing, where the checkout's Errand is on a run. the wait's own answer stands either way */
export async function logWaitEnd(result: z.infer<typeof ChecksAwaitCommandResultSchema>, { exec, warn }: { readonly exec: GitExec; readonly warn: (text: string) => void }): Promise<void> {
  const step = stepForWait(result);
  if (step.step !== "halt") return;
  try {
    const cwd = resolveArcRoot(process.cwd());
    if (cwd === null) return;
    // a wait can last for minutes, so the run is read as it is now
    const commands = new ReviewCommandReads(exec);
    await commands.run(async () => {
      const reads = commands.forCheckout(cwd);
      await takeRunStep(await readErrandRun({ cwd, exec: reads.exec, store: reads.store, reads }), step);
    });
  } catch (error) { warn(`warning: The run's log does not hold how this wait ended. ${error instanceof Error ? error.message : String(error)}\n`); }
}

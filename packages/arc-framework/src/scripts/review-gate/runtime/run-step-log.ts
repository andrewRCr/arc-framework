/** log on an Errand's run what its next step is, where that step is a halt or a stop, and give the stop's whole ask */
import { noteOnRun } from "../../../lib/autonomy/note.js";
import type { AutonomyBreakOutRequest, AutonomyDeviationRequest } from "../../../lib/autonomy/note-request.js";
import type { RunLogInput } from "../../../lib/autonomy/run-log.js";
import { knownFacts } from "../../../lib/autonomy/standing.js";
import { SlugSchema } from "../../../lib/kernel/schema/slug.js";
import { MAX_AUTONOMY_ENTRY_CHARS, parseAutonomyLog } from "../../../lib/store/kinds/autonomy-log/index.js";
import type { RunFinding, RunStep } from "../../integration/run-step.js";
import type { ReviewBreakOut } from "../core/run-fields.js";
import { refuseReview } from "./review-act.js";
import type { ReviewRun } from "./review-run.js";

/** what a step adds to the result it was decided from */
export interface StepTaken {
  readonly breakOut?: ReviewBreakOut;
  readonly diagnostics?: readonly { readonly code: string; readonly message: string }[];
}

// one entry holds the text with its own members around it, and a stop holds two texts
const LONGEST = Math.floor(MAX_AUTONOMY_ENTRY_CHARS * 0.6);

/** whether the grant is in force here, so that what an act's answer asks for is the run's to follow */
export function isRunning(run: ReviewRun | null | undefined): run is ReviewRun { return run != null && run.standing.release !== null; }

/**
 * log a step that halts or stops the run. nothing is logged where no grant is in force here, where a stop already waits, or
 * where the last entry says the same halt
 * @returns what the result carries for the step. a log that could not be written is thrown as the run's refusal
 */
export async function takeRunStep(run: ReviewRun | null | undefined, step: RunStep): Promise<StepTaken> {
  if (!isRunning(run) || knownFacts(run.standing.owed).unansweredStops.length > 0) return {};
  const { entries } = parseAutonomyLog(run.standing.records.log?.content ?? null);
  const says = (entry: typeof entries[number] | undefined, kind: "stall" | "signal", text: string) => entry?.type === "deviation" && entry.kind === kind && entry.text === text;
  switch (step.step) {
    case "go-on": case "correct": return {};
    case "halt": {
      const text = fit(step.text);
      if (!says(entries.at(-1), "stall", text)) await logNote(run, { schemaVersion: 1, kind: "stall", text });
      return {};
    }
    case "once": {
      const text = fit(step.text);
      if (entries.some(entry => says(entry, "signal", text))) return { breakOut: await logBreakOut(run, step.otherwise) };
      await logNote(run, { schemaVersion: 1, kind: "signal", text });
      return {};
    }
    case "merge-by-hand": return { diagnostics: [{ code: "autonomy-base-merge-by-hand", message: `${step.text} Under this run's grant, stop before that merge's commit, a clean one too: make it with --no-commit, `
      + "raise it with arc autonomy note --break-out, and show the person the merged result with each alternative set aside." }] };
    case "break-out": return { breakOut: await logBreakOut(run, step) };
  }
}

/** log one stop of the run, and give its ask */
export async function logBreakOut(run: ReviewRun, { found, recommendation }: RunFinding): Promise<ReviewBreakOut> {
  const { entry, report } = await logNote(run, { schemaVersion: 1, found: fit(found), recommendation });
  return { entry, ask: report };
}

async function logNote(run: ReviewRun, request: AutonomyBreakOutRequest | AutonomyDeviationRequest) {
  const noted = await noteOnRun(noteInput(run), request);
  if (noted.outcome === "refused") throw refuseReview(noted);
  return noted;
}

function noteInput({ store, input: { checkoutRoot, exec, identity } }: ReviewRun): RunLogInput {
  return { store, checkoutRoot, exec, identity: SlugSchema.parse(identity), now: () => new Date(), random: Math.random };
}

/** keep what a host or Git said within what one entry holds */
function fit(text: string): string { return text.length <= LONGEST ? text : `${text.slice(0, LONGEST - 1).trimEnd()}…`; }

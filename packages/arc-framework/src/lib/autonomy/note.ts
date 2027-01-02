/** log what a session did or has to ask about on a run, and give what goes before the person where it asks */
import { readConfigSettings } from "../config/status-reader.js";
import { isGitProcessError } from "../git/process-error.js";
import { unreadRecordRemedy } from "../store/unread-record-remedy.js";
import { composeBreakOut } from "./break-out.js";
import { identifyWork } from "./identify-work.js";
import type { HeldErrand } from "./errand-in-hand.js";
import { readLevelFacts } from "./level-facts.js";
import { deviationOf, stopOf, type AutonomyAskRequest, type AutonomyBreakOutRequest, type AutonomyDeviationRequest, type AutonomyNoteRequest } from "./note-request.js";
import { listWaiting, type WaitingEntry } from "./offered-answers.js";
import { addToLog, withRunLog, writeRunLog, type OpenRunLog, type RunLogInput } from "./run-log.js";
import { refuse, type RunRefusal } from "./run-refusal.js";
import { readAutonomySpan } from "./span.js";
import { composeAboveAsk } from "./stop-report.js";

/** what came of a note */
export type NoteResult = RunRefusal | {
  readonly outcome: "noted";
  readonly errand: HeldErrand;
  /** the ID of the entry written */
  readonly entry: string;
  /** what the log calls that entry */
  readonly kind: { readonly type: "deviation" | "stop"; readonly kind: string };
  /** what the person is shown whole and unchanged: a break-out's ask, or what goes above an ask. empty where the note asks nothing */
  readonly report: string;
  /** each question that waits for an answer now, this one first. empty where the note asks nothing */
  readonly waiting: readonly WaitingEntry[];
};

/**
 * log one note on the run in hand
 * @returns its entry's ID, with what the person is shown where it asks something, or why nothing was written. a failure of
 * Git or of a file is thrown, and nothing is written then either
 */
export async function noteOnRun(input: RunLogInput, request: AutonomyNoteRequest | AutonomyBreakOutRequest): Promise<NoteResult> {
  return withRunLog<NoteResult>(input, (open, bound) => isAsk(request) ? logAsk(open, bound, request) : logDeviation(open, bound, request));
}

function isAsk(request: AutonomyNoteRequest | AutonomyBreakOutRequest): request is AutonomyAskRequest { return !("kind" in request) || request.kind === "ask"; }

async function logDeviation(open: OpenRunLog, input: RunLogInput, request: AutonomyDeviationRequest): Promise<NoteResult | "moved-on"> {
  const { errand } = open, stray = request.kind === "correction" && request.reverses !== undefined ? refuseStrayReversal(open, request.reverses) : null;
  if (stray !== null) return stray;
  const named = request.kind === "provisional" ? request.commit : undefined, commit = named === undefined ? null : await findCommit(input, named);
  if (named !== undefined && commit === null) return refuse("no-such-commit", `This checkout has no single commit ${named}, so nothing was written.`, "Give the ID of the commit that holds the decision, or the files where it is not committed yet.", errand);
  const added = addToLog(open.text, deviationOf(request, commit), { at: input.now(), random: input.random }, { texts: textsOf(request), errand });
  if ("outcome" in added) return added;
  const written = await writeRunLog(input, open, added, "note");
  return written === "written" ? { outcome: "noted", errand, entry: added.id, kind: { type: "deviation", kind: request.kind }, report: "", waiting: [] } : written;
}

async function logAsk(open: OpenRunLog, input: RunLogInput, request: AutonomyAskRequest): Promise<NoteResult | "moved-on"> {
  const { errand, standing, facts, text } = open, { grant } = standing.records;
  const [level, { settings }] = await Promise.all([readLevelFacts(input, standing.state), readConfigSettings(input.checkoutRoot)]);
  const span = await readAutonomySpan({ exec: input.exec, checkoutRoot: input.checkoutRoot, log: text, spanStart: grant.status === "whole" ? grant.grant.spanStart : null, baseBranch: settings["branch.base"] });
  const overlap = "kind" in request ? [] : await identifyWork(input.store, request.overlap ?? []);
  const stop = stopOf(request, { level: level.level, head: span.to }, overlap), shown = { level, log: text, span, waiting: facts.unansweredStops };
  // it is composed first, so that an ask that can't be put together leaves no stop behind it
  const report = stop.kind === "break-out" ? composeBreakOut(stop, standing.state, shown) : composeAboveAsk(shown);
  const added = addToLog(text, stop, { at: input.now(), random: input.random }, { texts: textsOf(request), errand });
  if ("outcome" in added) return added;
  const written = await writeRunLog(input, open, added, "note");
  if (written !== "written") return written;
  return { outcome: "noted", errand, entry: added.id, kind: { type: "stop", kind: stop.kind }, report, waiting: [...listWaiting({ unansweredStops: [{ ...stop, id: added.id }], owedDecisions: [] }), ...listWaiting(facts)] };
}

/** turn down a correction for a reversal that the log does not show. no report would show it, since each lists those beside their reversal */
function refuseStrayReversal({ errand, standing, facts: { reversals } }: OpenRunLog, reverses: string): RunRefusal | null {
  if (reversals.some(({ of }) => of === reverses)) return null;
  const way = reversals.length === 0 ? "Leave reverses out: this log shows no decision that a person reversed." : `Name one that a person did reverse: ${reversals.map(({ of }) => of).join(", ")}.`;
  return refuse("no-such-reversal", `The log shows no reversal of a decision ${reverses}, so nothing was written.`,
    standing.owed.status === "whole" ? way : `${way} ${unreadRecordRemedy("the autonomy log")}`, errand);
}

/** the whole ID of a commit that this checkout has, or null where it has none or more than one by that name */
async function findCommit({ exec }: RunLogInput, named: string): Promise<string | null> {
  try { return (await exec("git", ["rev-parse", "--verify", "--quiet", "--end-of-options", `${named}^{commit}`])).stdout.trim(); }
  catch (error) {
    if (isGitProcessError(error) && error.kind === "nonzero-exit") return null;
    throw error;
  }
}

/** the texts of a request by their names, for a person to know which to shorten */
function textsOf(request: AutonomyNoteRequest | AutonomyBreakOutRequest): Record<string, string> {
  return Object.fromEntries(Object.entries(request).flatMap(([name, value]) => name === "kind" ? [] : typeof value === "string" ? [[name, value]] : Array.isArray(value) ? [[name, value.map(item => typeof item === "string" ? item : JSON.stringify(item)).join("")]] : []));
}

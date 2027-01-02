/** what a person can answer to each entry of a log that waits for their word, and the command that records each answer */
import type { AutonomyAnswer, AutonomyStop, LoggedEntry, ProvisionalDecision } from "../store/kinds/autonomy-log/index.js";
import type { AutonomyLogFacts } from "./log-reading.js";

/** an entry that a person answers: a stop, or a choice the agent made at a point nobody had decided */
export type AnswerableEntry = AutonomyStop | ProvisionalDecision;
/** one of the choices an answer can be */
export type AnswerChoice = AutonomyAnswer["choice"];

/** one choice an entry offers, with the command that records it. the person's words go to it on stdin */
export interface OfferedAnswer { readonly choice: AnswerChoice; readonly command: readonly string[] }

/** something that still waits for a person's word, and each answer it takes */
export interface WaitingEntry {
  /** the ID of the stop or the decision */
  readonly entry: string;
  /** what it is about, as its entry says it */
  readonly about: string;
  /** what the session recommended about it, which going on approves */
  readonly recommendation?: string;
  readonly answers: readonly OfferedAnswer[];
}

/**
 * say which choices an entry offers. what is printed beside a stop and what an answer is admitted by both come from here,
 * so the two can't differ
 */
export function offeredChoices(entry: AnswerableEntry): readonly AnswerChoice[] {
  // a decision is no stop, so its own answer never ends the run
  if (entry.type === "deviation") return ["confirm", "reverse"];
  // a person can turn down every fix and still have the work go on
  // and a reply to a merge ask can want something else first. it answers the ask then, and gives no merge
  return isFixAsk(entry) || entry.kind === "merge" ? ["approve", "go-on", "end"] : [stopChoice(entry), "end"];
}

/** whether a stop is an ask that its session composed, and a yes to it releases the fixes it names */
export function isFixAsk(stop: AutonomyStop): boolean { return "releasesFixes" in stop && stop.releasesFixes === true; }

/** tell a session which of a fix ask's answers is the yes */
export const FIX_ASK_ANSWERS = "Record approve where they approve fixes that the ask names, and go-on where none of them is made.";

/** tell a session which of a merge ask's answers a reply is */
export const MERGE_ASK_ANSWERS = "Record approve only where they approve this exact merge as it is. Where they reverse a decision, or want another pass of review first or only the draft lock lifted, record go-on, which gives no merge.";

function stopChoice({ kind, boundary }: AutonomyStop): AnswerChoice {
  if (kind === "suspension") return "resume";
  // what was decided in an ask that no boundary made stays in that ask's own record, so there is no act here to approve
  return kind === "break-out" || boundary === null ? "go-on" : "approve";
}

/** give each choice an entry offers with the command that records it */
export function offerAnswers(entry: LoggedEntry<AnswerableEntry>): readonly OfferedAnswer[] {
  return offeredChoices(entry).map(choice => ({ choice, command: ["arc", "autonomy", "answer", entry.id, choice, "--words", "-"] }));
}

/** list everything that still waits for a person's word, the stops first */
export function listWaiting({ unansweredStops, owedDecisions }: Pick<AutonomyLogFacts, "unansweredStops" | "owedDecisions">): readonly WaitingEntry[] {
  return [
    ...unansweredStops.map(stop => ({ entry: stop.id, about: stop.reason, ...stop.kind === "break-out" && stop.recommendation !== undefined ? { recommendation: stop.recommendation } : {},
      answers: offerAnswers(stop) })),
    ...owedDecisions.map(decision => ({ entry: decision.id, about: decision.text, answers: offerAnswers(decision) })),
  ];
}

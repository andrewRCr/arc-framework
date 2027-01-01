/** what a run's log says a person still owes an answer to, and what became of each grant, whatever the grant says now */
import { parseAutonomyLog, type AutonomyAnswer, type AutonomyCorrection, type AutonomyEntry, type AutonomyStop, type LoggedEntry,
  type ProvisionalDecision, type UnknownAutonomyEntry } from "../store/kinds/autonomy-log/index.js";

/** a grant's suspension as its log holds it, with the ID that a resume names */
export type LoggedSuspension = LoggedEntry<Extract<AutonomyEntry, { kind: "suspended" }>>;

/** a provisional decision a person reversed, which is direction and owes no answer */
export interface AutonomyReversal {
  /** the ID of the decision */
  readonly of: string;
  /** the decision, or null where the log holds none by that ID that this build can read */
  readonly decision: LoggedEntry<ProvisionalDecision> | null;
  /** each answer that reversed it, since two clones can both take one */
  readonly answers: readonly LoggedEntry<AutonomyAnswer>[];
  /** what was done about it, which is empty where nothing has been yet */
  readonly done: readonly LoggedEntry<AutonomyCorrection>[];
}

/** what a log's entries say. every list is in the order of its entries' IDs, which neither a clock nor a merge changes */
export interface AutonomyLogFacts {
  readonly unansweredStops: readonly LoggedEntry<AutonomyStop>[];
  readonly owedDecisions: readonly LoggedEntry<ProvisionalDecision>[];
  readonly reversals: readonly AutonomyReversal[];
  /** the ID of each grant the log ends, whichever copy of the grant the store kept */
  readonly endedGrants: readonly string[];
  /** each suspension that no resume has named. it stands whatever has become of the thing that changed */
  readonly openSuspensions: readonly LoggedSuspension[];
  /** whether a change to a grant is logged. answers and acts alone are no sign that the work ever had one */
  readonly showsGrant: boolean;
}

/**
 * a log as this build reads it. while it holds an entry this build does not know, nothing is released: that entry could
 * be a stop, or the end of a grant, so what the others say is kept apart as `known`, where no caller takes it for the whole
 */
export type AutonomyLogReading = ({ readonly status: "whole" } & AutonomyLogFacts)
  | { readonly status: "holds-unknown"; readonly releases: "nothing"; readonly unknown: readonly [UnknownAutonomyEntry, ...UnknownAutonomyEntry[]];
      readonly known: AutonomyLogFacts };

/**
 * read from a log what is owed. it never throws, whatever the text is
 * @param log - the record's text, or null where the work item has no log
 */
export function readAutonomyLog(log: string | null): AutonomyLogReading {
  const { entries, unknown: [first, ...others] } = parseAutonomyLog(log), facts = readFacts(entries);
  return first === undefined ? { status: "whole", ...facts } : { status: "holds-unknown", releases: "nothing", unknown: [first, ...others], known: facts };
}

// an entry's place in the list depends on when each clone synced, so nothing here goes by it
function readFacts(stored: readonly LoggedEntry[]): AutonomyLogFacts {
  const entries = [...stored].sort((one, other) => one.id < other.id ? -1 : 1);
  const answers = entries.filter(entry => entry.type === "answer"), decisions = entries.filter(isProvisional);
  const answered = new Set(answers.map(({ to }) => to));
  const settled = new Set(answers.filter(({ choice }) => choice === "confirm" || choice === "reverse").map(({ to }) => to));
  const ended = entries.flatMap(entry => entry.type === "change" && entry.kind === "ended" || entry.type === "answer" && entry.choice === "end"
    ? [entry.grant] : []);
  const resumed = new Set(entries.flatMap(entry => entry.type === "change" && entry.kind === "resumed" ? [entry.answers] : []));
  return {
    unansweredStops: entries.filter(entry => entry.type === "stop").filter(({ id }) => !answered.has(id)),
    owedDecisions: decisions.filter(({ id }) => !settled.has(id)),
    reversals: readReversals(entries, decisions, answers.filter(({ choice }) => choice === "reverse")),
    endedGrants: [...new Set(ended)].sort(),
    openSuspensions: entries.filter(isSuspension).filter(({ id }) => !resumed.has(id)),
    showsGrant: entries.some(({ type }) => type === "change"),
  };
}

function readReversals(entries: readonly LoggedEntry[], decisions: readonly LoggedEntry<ProvisionalDecision>[],
  reversing: readonly LoggedEntry<AutonomyAnswer>[]): AutonomyReversal[] {
  const corrections = entries.filter(isCorrection);
  return [...new Set(reversing.map(({ to }) => to))].sort().map(of => ({ of, decision: decisions.find(({ id }) => id === of) ?? null,
    answers: reversing.filter(({ to }) => to === of), done: corrections.filter(({ reverses }) => reverses === of) }));
}

function isProvisional(entry: LoggedEntry): entry is LoggedEntry<ProvisionalDecision> { return entry.type === "deviation" && entry.kind === "provisional"; }
function isCorrection(entry: LoggedEntry): entry is LoggedEntry<AutonomyCorrection> { return entry.type === "deviation" && entry.kind === "correction"; }
function isSuspension(entry: LoggedEntry): entry is LoggedSuspension { return entry.type === "change" && entry.kind === "suspended"; }

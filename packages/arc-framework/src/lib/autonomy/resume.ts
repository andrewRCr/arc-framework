/** let a suspended run go on under the grant it has, once everything that grant was given for is as it was */
import type { Store } from "../store/contract.js";
import { replaceAutonomyGrant, type AutonomyGrant } from "../store/kinds/autonomy/index.js";
import { addAutonomyEntry, type AutonomyAnswer, type AutonomyEntry } from "../store/kinds/autonomy-log/index.js";
import { COORDINATE_NAMES } from "./coordinates.js";
import type { HeldErrand } from "./errand-in-hand.js";
import { readAutonomyLog, type AutonomyLogFacts, type LoggedSuspension } from "./log-reading.js";
import type { ReadAutonomyStanding } from "./read-standing.js";
import { BRING_THE_RUN_HERE, refuse, refuseChanged, refuseForStore, refuseUnreadable, type RunRefusal } from "./run-refusal.js";

/**
 * the answer to the stop that showed the suspension: what the person said when they let the run go on, or what a command
 * that brought none of their words did
 */
export type PersonsWords = Pick<AutonomyAnswer, "text" | "changedDirection" | "surprise" | "completePass">;

/** the run that is to go on: the checkout's Errand, and the answer about its grant that was just read */
export interface RunToResume { readonly errand: HeldErrand; readonly standing: ReadAutonomyStanding }

/** a run that goes on */
export interface ResumedRun {
  readonly outcome: "resumed";
  readonly errand: HeldErrand;
  /** the grant the person gave, at its new generation */
  readonly grant: AutonomyGrant;
  /** the ID of each suspension this answered */
  readonly suspensions: readonly string[];
  /** the ID of each stop this answered */
  readonly stops: readonly string[];
  /** what is still owed an answer */
  readonly owed: AutonomyLogFacts;
  /** the whole log as this left it */
  readonly log: string;
}

/** whether a grant can go on as it is: it runs here, it is suspended, and nothing it was given for is still changed */
export function canResume({ state, run, owed, ...rest }: ReadAutonomyStanding): boolean {
  return state === "suspended" && "changed" in rest && rest.changed.length === 0 && run?.here === true && owed.status === "whole";
}

/**
 * let a suspended run go on, on the person's word. it takes no confirmation, since the same grant goes on and covers
 * nothing more. one batch holds the grant at its new generation, a change for each suspension still open, and the
 * person's words as the answer to each stop of that kind. a write that lost a race is never made again
 * @param said - the person's words
 * @param by.verb - the command that took them, which the log names
 * @returns the grant as it goes on, or why it can't, with nothing written
 */
export async function resumeErrandGrant({ errand, standing }: RunToResume, said: PersonsWords,
  by: { readonly store: Store; readonly verb: string; readonly now: () => Date; readonly random: () => number }): Promise<RunRefusal | ResumedRun> {
  const suspended = readSuspended(standing, errand);
  if ("outcome" in suspended) return suspended;
  const { grant, logged, facts } = suspended, draw = { at: by.now(), random: by.random };
  const stops = facts.unansweredStops.filter(({ kind }) => kind === "suspension").map(({ id }) => id), suspensions = logged.map(({ id }) => id);
  const entries: AutonomyEntry[] = [
    ...stops.map(to => ({ type: "answer" as const, to, choice: "resume" as const, ...said })),
    ...suspensions.map(answers => ({ type: "change" as const, kind: "resumed" as const, grant: grant.id, verb: by.verb, reason: "Everything the grant was given for is as it was, so the run goes on.", answers })),
  ];
  let log = standing.records.log?.content ?? null, generation = grant.generation;
  for (const entry of entries) {
    const added = addAutonomyEntry(log, entry, draw);
    if (added.status === "refused") return refuse("words-too-long", `What the person said does not fit in one entry of the log. ${added.condition}`, "Shorten it to what they decided, then retry.", errand);
    ({ log, id: generation } = added);
  }
  if (log === null) throw new Error("A suspended grant has no log");
  const next = { ...grant, generation };
  const written = await replaceAutonomyGrant(by.store, errand.owner, { grant: next, log, standing: standing.records }, { verb: "autonomy-set", lifecycleAction: "resume" });
  if (written.status === "moved-on") return refuseChanged(errand);
  return written.status === "refused" ? refuseForStore(written.refusal, errand) : { outcome: "resumed", errand, grant: next, suspensions, stops, owed: owedAfter(log), log };
}

/** the grant with what a resume has to answer, or why it can't go on as it is */
function readSuspended(standing: ReadAutonomyStanding, errand: HeldErrand): RunRefusal | { readonly grant: AutonomyGrant; readonly logged: readonly LoggedSuspension[]; readonly facts: AutonomyLogFacts } {
  const unreadable = refuseUnreadable(standing, errand), { slug } = errand.record, { run, owed, records: { grant } } = standing;
  if (unreadable !== null) return unreadable;
  if (standing.state === "in-conflict") return { outcome: "refused", reason: "in-conflict", condition: standing.condition, remedy: standing.remedy, errand };
  if (standing.state !== "suspended" || grant.status !== "whole" || owed.status !== "whole")
    return refuse("not-suspended", `The run of Errand ${slug} is not suspended, so there is nothing to resume.`, "Run arc autonomy set merge-ready to ask for a run.", errand);
  if (run?.here !== true) return refuse("other-clone", `The run of Errand ${slug} is in the clone ${grant.grant.clone} and not in this one.`, `Go on with the run there. ${BRING_THE_RUN_HERE}`, errand);
  return standing.changed.length === 0 ? { grant: grant.grant, logged: standing.logged, facts: owed }
    : refuse("still-changed", `The run of Errand ${slug} can't go on as it is, since this is not as it was when it was approved: ${standing.changed.map(name => COORDINATE_NAMES[name]).join(", ")}.`,
      "Put that back, or run arc autonomy set merge-ready to approve the run as things are now.", errand);
}

function owedAfter(log: string): AutonomyLogFacts {
  const owed = readAutonomyLog(log);
  if (owed.status !== "whole") throw new Error("The autonomy log can't be read with the entries just added to it");
  return owed;
}

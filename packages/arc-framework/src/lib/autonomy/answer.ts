/** record what a person said to a stop or a provisional decision, and say what the run does next */
import { parseAutonomyLog, type AutonomyAnswer, type LoggedEntry } from "../store/kinds/autonomy-log/index.js";
import { unreadRecordRemedy } from "../store/unread-record-remedy.js";
import { findReversedAsks } from "./correction-cover.js";
import type { HeldErrand } from "./errand-in-hand.js";
import { logRunEnd } from "./grant-change.js";
import { readAutonomyLog, type AutonomyLogFacts } from "./log-reading.js";
import { releasesMerge } from "./merge-release.js";
import { isFixAsk, listWaiting, offerAnswers, type AnswerableEntry, type AnswerChoice, type OfferedAnswer, type WaitingEntry } from "./offered-answers.js";
import { canResume, resumeErrandGrant } from "./resume.js";
import { addToLog, refuseTooLong, withRunLog, writeRunLog, type OpenRunLog, type RunLogInput } from "./run-log.js";
import { refuse, refuseChanged, type RunRefusal } from "./run-refusal.js";
import { knownFacts, type GrantState } from "./standing.js";

/** what a person said, and to what */
export interface PersonAnswer {
  /** the ID of the stop or the decision */
  readonly entry: string;
  /** the choice as it was given, which the entry has to offer */
  readonly choice: string;
  /** the person's own words */
  readonly words: string;
  /** whether the answer changes where the work was going */
  readonly changedDirection: boolean;
  /** what the person said they had not expected, or null */
  readonly surprise: string | null;
  /** another complete pass of review that the person chose, in words, or null */
  readonly completePass: string | null;
}

/** why an answer was not recorded, with what the session can answer instead */
export interface AnswerRefusal extends RunRefusal {
  /** each answer that can be recorded instead, where the one given can't be */
  readonly offered?: readonly OfferedAnswer[];
  /** the answers it already has, where it has one */
  readonly answered?: readonly LoggedEntry<AutonomyAnswer>[];
  /** what does wait for an answer, where the entry named does not */
  readonly waiting?: readonly WaitingEntry[];
}

/** what came of an answer */
export type AnswerResult = AnswerRefusal | {
  readonly outcome: "answered";
  readonly errand: HeldErrand;
  readonly answer: LoggedEntry<AutonomyAnswer>;
  /** every entry this wrote, in their stored order. a suspended run that goes on answers each stop that showed a suspension, so there can be more than one answer */
  readonly written: readonly LoggedEntry[];
  /** the grants that this answer ended, the stored one first, or null for an answer that is no end. none where the run had ended already */
  readonly ended: { readonly grants: readonly string[] } | null;
  /** the grant at the generation this gave it, or null where its record was left as it was */
  readonly grant: { readonly id: string; readonly generation: string } | null;
  /** the generation an act can run under now, or null where nothing is released */
  readonly generation: string | null;
  /** what the session does next */
  readonly next: string;
  /** what still waits for an answer */
  readonly waiting: readonly WaitingEntry[];
};

/** the command a log entry names as what ended a grant */
const VERB = "arc autonomy answer";

/**
 * record one answer on the run in hand
 * @returns what was written and what comes next, or why nothing was written. a failure of Git or of a file is thrown
 */
export async function answerOnRun(input: RunLogInput, said: PersonAnswer): Promise<AnswerResult> {
  return withRunLog<AnswerResult>(input, async (open, bound) => {
    const question = findQuestion(open, said.entry);
    if ("outcome" in question) return question;
    const taken = takeChoice(open, question, said.choice);
    if ("outcome" in taken) return taken;
    if (taken.choice === "end") return endRun(open, bound, question, said);
    return taken.choice === "resume" ? resumeRun(open, bound, question, said) : recordAnswer(open, bound, question, { ...said, choice: taken.choice });
  });
}

type Question = LoggedEntry<AnswerableEntry>;

/** find the stop or the decision that an ID names, or say what does wait for an answer */
function findQuestion({ errand, facts, text }: OpenRunLog, id: string): Question | AnswerRefusal {
  const { entries, unknown } = parseAutonomyLog(text), entry = entries.find(each => each.id === id), waiting = listWaiting(facts);
  if (entry?.type === "stop" || entry?.type === "deviation" && entry.kind === "provisional") return entry;
  if (unknown.some(each => each.id === id)) return refuse("entry-unknown", `This version of ARC can't read the entry ${id}, so it can't say which answers it takes.`, unreadRecordRemedy("that entry"), errand);
  const remedy = waiting.length === 0 ? "Nothing in this log waits for an answer." : "Answer one of those that wait.";
  return { ...entry === undefined ? refuse("no-such-entry", `This run's log has no entry ${id}.`, remedy, errand)
    : refuse("takes-no-answer", `The entry ${id} is no stop and no provisional decision, so it takes no answer.`, remedy, errand), waiting };
}

/** take the choice where the entry offers it and has no answer yet */
function takeChoice({ errand, facts, text }: OpenRunLog, question: Question, given: string): { readonly choice: AnswerChoice } | AnswerRefusal {
  const { id } = question;
  // an answer of another kind settles no decision, so the log's own reader says what is still open
  if (![...facts.unansweredStops, ...facts.owedDecisions].some(open => open.id === id)) {
    const answered = parseAutonomyLog(text).entries.filter(entry => entry.type === "answer").filter(({ to }) => to === id);
    return { ...refuse("already-answered", `The entry ${id} has its answer already, and an answer is never changed.`, "Go by the answer that is there. Where the person has changed their mind, do what they say now and log it as a note.", errand), answered };
  }
  const offered = offerAnswers(question), taken = offered.find(({ choice }) => choice === given);
  if (taken === undefined) return { ...refuse("not-offered", `The entry ${id} does not take the answer ${given}.`, `It takes ${offered.map(({ choice }) => choice).join(" or ")}.`, errand), offered };
  return taken;
}

type Ending = Extract<AutonomyAnswer, { choice: "end" }>;
/** what every answer's entry holds beside its choice */
function answerOf({ id }: Question, { words, changedDirection, surprise, completePass }: PersonAnswer): Omit<Ending, "choice" | "grant"> {
  return { type: "answer", to: id, text: words, changedDirection, surprise, ...completePass === null ? {} : { completePass } };
}
function textsOf({ words, surprise, completePass }: PersonAnswer): Record<string, string> { return { "--words": words, "--surprise": surprise ?? "", "--complete-pass": completePass ?? "" }; }

async function recordAnswer(open: OpenRunLog, input: RunLogInput, question: Question, said: PersonAnswer & { readonly choice: Exclude<AnswerChoice, "end"> }): Promise<AnswerResult | "moved-on"> {
  const { errand, standing } = open;
  const added = addToLog(open.text, { ...answerOf(question, said), choice: said.choice }, { at: input.now(), random: input.random }, { texts: textsOf(said), errand });
  if ("outcome" in added) return added;
  const written = await writeRunLog(input, open, added, "answer");
  return written === "written" ? answered(open, question, said, { log: added.log, state: standing.state, generation: standing.release?.generation ?? null }) : written;
}

/**
 * let the run go on. a suspended grant is resumed. where the one in force is not suspended, the stop is left from a
 * suspension that holds nothing any more, so the answer is logged alone. neither is decided again after a lost race: by then
 * the grant can be suspended, and the same answer would hand over authority that nobody was asked about
 */
async function resumeRun(open: OpenRunLog, input: RunLogInput, question: Question, said: PersonAnswer): Promise<AnswerResult> {
  const { errand, standing } = open;
  if (standing.state === "in-force") {
    const recorded = await recordAnswer(open, input, question, { ...said, choice: "resume" });
    return recorded === "moved-on" ? refuseChanged(errand) : recorded;
  }
  const { text, changedDirection, surprise, completePass } = answerOf(question, said), { store, now, random } = input;
  const resumed = await resumeErrandGrant({ errand, standing }, { text, changedDirection, surprise, ...completePass === undefined ? {} : { completePass } }, { store, verb: VERB, now, random });
  if (resumed.outcome === "resumed") {
    const { log, grant: { id, generation } } = resumed;
    return answered(open, question, said, { log, state: "in-force", generation, grant: { id, generation } });
  }
  return refuseResume(resumed, open, question, said);
}

/** say why a suspended run can't go on, with each answer that works now and the one that works after a new run is approved */
function refuseResume(refused: RunRefusal, { errand, standing }: OpenRunLog, question: Question, said: PersonAnswer): AnswerRefusal {
  if (refused.reason === "words-too-long") return refuseTooLong(refused.condition, textsOf(said), errand);
  // one that could go on was held up by something that running this again can settle
  if (canResume(standing)) return refused;
  const answers = offerAnswers(question), offered = answers.filter(({ choice }) => choice !== "resume");
  if (refused.reason !== "still-changed") return { ...refused, offered };
  // a new run settles no stop, so the person approves it first and then answers this one too
  const later = answers.filter(({ choice }) => choice === "resume").map(({ command }) => command.join(" ")).join("");
  return { ...refused, remedy: { ...refused.remedy, text: `${refused.remedy.text} After a new run is approved, this stop still takes its own answer: ${later}` }, offered };
}

/** record the answer together with the end of the grant, where one still stands */
async function endRun(open: OpenRunLog, input: RunLogInput, question: Question, said: PersonAnswer): Promise<AnswerResult | "moved-on"> {
  const { errand, standing, facts, text } = open, { grant: stored } = standing.records, draw = { at: input.now(), random: input.random };
  const entry = { ...answerOf(question, said), choice: "end", grant: stored.status === "whole" ? stored.grant.id : lastGrantNamed(text) } as const;
  const added = addToLog(text, entry, draw, { texts: textsOf(said), errand });
  if ("outcome" in added) return added;
  // a run that has ended can still owe an answer, and then the answer is all there is to write
  const end = stored.status !== "whole" || standing.state === "none" ? null
    : { ...await logRunEnd(input.store, stored, { log: added.log, facts }, { verb: VERB, reason: `A person ended the run in answer to ${question.id}.` }, draw), stood: stored.grant };
  const log = end?.log ?? added.log, grant = end === null ? null : { ...end.stood, generation: end.generation };
  const written = await writeRunLog(input, open, { log, grant }, "answer");
  if (written !== "written") return written;
  return answered(open, question, said, { log, state: "none", generation: null, ended: { grants: end?.grants ?? [] }, ...grant === null ? {} : { grant: { id: grant.id, generation: grant.generation } } });
}

/** the grant that the log names last, for a log whose grant has no record any more */
function lastGrantNamed(text: string | null): string {
  const named = parseAutonomyLog(text).entries.flatMap(entry => entry.type === "change" ? [entry.grant] : []).at(-1);
  if (named === undefined) throw new Error("A run's log names the grant it was given");
  return named;
}

/** what an answer left behind: the log as it is now, what has become of the grant, and the generation that grant has */
interface After {
  readonly log: string;
  readonly state: State;
  readonly generation: string | null;
  readonly grant?: NonNullable<Extract<AnswerResult, { outcome: "answered" }>["grant"]>;
  readonly ended?: { readonly grants: readonly string[] };
}

function answered({ errand, text, standing: { records } }: OpenRunLog, question: Question, { completePass }: PersonAnswer, { log, state, generation, grant, ended }: After): AnswerResult {
  const before = new Set(parseAutonomyLog(text).entries.map(({ id }) => id)), written = parseAutonomyLog(log).entries.filter(({ id }) => !before.has(id));
  const answer = written.find((entry): entry is LoggedEntry<AutonomyAnswer> => entry.type === "answer" && entry.to === question.id);
  if (answer === undefined) throw new Error("The log does not hold the answer just added to it");
  const owed = readAutonomyLog(log), waits = knownFacts(owed), released = waits.unansweredStops.length === 0 ? generation : null;
  const inForce = grant === undefined && records.grant.status === "whole" ? `${records.grant.grant.id}${released === null ? "" : `, at its generation ${released}`}` : null;
  return { outcome: "answered", errand, answer, written, ended: ended ?? null, grant: grant ?? null, waiting: listWaiting(waits), generation: released,
    next: [leadOf({ state, question, choice: answer.choice, endedBefore: ended?.grants.length === 0, inForce, releases: question.type === "stop" && question.kind === "merge" ? releasesMerge(log, question.request) : null }),
      ...completePass === null ? [] : ["The person chose another complete pass, which the log now holds for the next look."],
      ...ended === undefined ? holdsOf(state, owed.status) : [], ...waitsOf(waits), ...answer.choice === "reverse" ? mergeAfterReversal(waits) : [], ...state === "none" ? correctionAfter(log, answer) : []].join(" ") };
}

type State = GrantState["state"];
/**
 * the first thing the session does after an answer
 * @param inForce - the grant that this answer left as it was, in words, or null where it changed the grant or none is stored
 * @param releases - whether the one merge its question asks for can go ahead on this answer, or null where it asks for no merge
 */
function leadOf({ state, question, choice, endedBefore, inForce, releases }: { state: State; question: Question; choice: AnswerChoice; endedBefore: boolean; inForce: string | null; releases: boolean | null }): string {
  if (choice === "end") return `The run ${endedBefore ? "had ended already" : "has ended"}. The Errand goes on at the stops it has with no grant.`;
  if (choice === "resume") return `The run goes on under ${inForce === null ? "the same grant" : `the grant in force, ${inForce}`}. Ask again where it stopped.`;
  if (choice === "confirm") return "The decision stands, and nothing more is owed on it.";
  if (choice === "reverse") return `Make the correction before anything else. Then log it with arc autonomy note, as a correction with reverses set to ${question.id}. `
    + "This answer gives no merge and no promotion. Each is asked for again after the correction, in an ask that leads with what was done.";
  if (releases !== null) return leadOfMerge(choice === "approve" && releases);
  if (choice === "approve") return approvedLead(state, question);
  if (state === "in-force") return "Do what the person said, then go on under the same grant.";
  return state === "none" ? "Do what the person said, then go on at the stops this Errand has with no grant." : "Do what the person said.";
}

/** what an approval lets the session do: make the fixes a look asked for, or the one act that was held */
function approvedLead(state: State, question: Question): string {
  if (question.type === "stop" && isFixAsk(question)) return `The person approved the fixes. ${nextForFixes(state, question.head)}`;
  return "The person approved this act, at the head that its stop records. Ask the same boundary again, and it names the command.";
}

/** where approved fixes go: one commit that the answer covers where no grant stands, and otherwise whatever the grant and the settings say of each act */
function nextForFixes(state: State, head: string): string {
  if (state === "none") return makeInOneCommit("them", head);
  return state === "in-force" ? "Make them, then go on under the same grant. Their commit, its review and its publication each go by that grant and the settings." : "Make them once the run can go on.";
}

function makeInOneCommit(what: string, head: string): string { return `Make ${what} in one commit on top of ${head}. This answer covers that commit, the review it owes and its publication. A second commit is asked about.`; }

function leadOfMerge(releases: boolean): string {
  return releases ? "The person approved this exact merge request, and no later one. Ask the merge boundary again, and it names the command."
    : "This answer gives no merge. Do what the person said first, a correction or another pass of review among it. Then ask the merge boundary again, which asks for the merge as it is by then.";
}

/** what still holds the run whatever this answer was */
function holdsOf(state: State, log: "whole" | "holds-unknown"): string[] {
  return [
    ...state === "suspended" || state === "in-conflict" ? [`The grant is ${state === "suspended" ? "suspended" : "in conflict"}, so nothing is released until the person answers for that too.`] : [],
    ...log === "holds-unknown" ? ["The log holds an entry this version of ARC can't read, so nothing is released: update ARC first."] : [],
  ];
}

/** what the merge ask that a reversal came in reply to still takes, since nothing can be committed before it has an answer */
function mergeAfterReversal({ unansweredStops }: Pick<AutonomyLogFacts, "unansweredStops">): string[] {
  const asks = unansweredStops.filter(({ kind }) => kind === "merge").map(({ id }) => id);
  return asks.length === 0 ? [] : [`The merge ask ${asks.join(", ")} takes its own answer before the correction can be committed. Record go-on there, unless the person ends the run. After this reversal no answer to it gives a merge.`];
}

/** where the correction goes, once a reply to a merge ask has both its answers and one of them reversed a decision. each answer may come first, and the last stop is the one a reversal came in reply to */
function correctionAfter(log: string, { to, choice }: AutonomyAnswer): string[] {
  const about = choice === "reverse" ? parseAutonomyLog(log).entries.filter(({ type }) => type === "stop").at(-1)?.id : to;
  return findReversedAsks(log).filter(ask => ask.id === about).map(({ head }) => makeInOneCommit("the correction", head));
}

function waitsOf({ unansweredStops: { length: stops }, owedDecisions: { length: decisions } }: Pick<AutonomyLogFacts, "unansweredStops" | "owedDecisions">): string[] {
  return [
    ...stops === 0 ? [] : [stops === 1 ? "Another stop waits, and nothing is released before the other stop has its answer." : `${stops} other stops wait, and nothing is released before each has its answer.`],
    ...decisions === 0 ? [] : [`${decisions === 1 ? "A provisional decision still waits" : `${decisions} provisional decisions still wait`} for the person's word, and no merge goes ahead before then.`],
  ];
}

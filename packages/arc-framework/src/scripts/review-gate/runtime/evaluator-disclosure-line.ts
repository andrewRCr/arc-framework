/** what the Owner is shown about what reached a local review's evaluator */

import {
  completeEvaluatorDisclosure,
  deriveEvaluatorLabel,
  type CompleteEvaluatorDisclosure,
  type CompleteEvaluatorStatements,
  type EvaluatorDisclosure,
  type EvaluatorStatements,
  type RecordedEvaluatorDisclosure,
} from "../core/evaluator-disclosure.js";

type Answer<K extends keyof EvaluatorStatements> = EvaluatorStatements[K];
type Named = Exclude<Answer<"otherReviews">, "cannot-say" | undefined>[number];

function answered<T>(answer: T | "cannot-say" | undefined, render: (value: T) => string): string {
  if (answer === undefined) return "not answered";
  return answer === "cannot-say" ? "cannot say" : render(answer);
}

function listOr(items: readonly string[], empty: string): string {
  return items.length === 0 ? empty : items.join(", ");
}

function renderName(entry: Named): string {
  const origins = entry.origins.join(", ");
  const run = entry.samePassRunId === undefined ? "" : `, run ${entry.samePassRunId}`;
  const note = entry.note === undefined ? "" : `: ${JSON.stringify(entry.note)}`;
  return `${entry.name} (${origins}${run}${note})`;
}

function renderStatements(label: string, statements: EvaluatorStatements): string {
  const parts = [
    `Session files: ${answered(statements.sessionFiles, files => listOr(files.map(renderName), "none"))}`,
    `Other reviews: ${answered(statements.otherReviews, reviews => listOr(reviews.map(renderName), "none"))}`,
    `Worked in: ${answered(statements.workedIn, places => listOr(places, "nowhere named"))}`,
    `Given: ${answered(statements.given, given => listOr(given.map(item =>
      "note" in item ? `${item.kind} (${JSON.stringify(item.note)})` : item.kind), "nothing"))}`,
  ];
  if (statements.workedOnChange !== false) {
    parts.push(`Worked on the change: ${answered(statements.workedOnChange, () => "yes")}`);
  }
  return `${label}. ${parts.join(". ")}.`;
}

function renderAccounts(heading: string, disclosure: EvaluatorDisclosure): string {
  return [
    renderStatements(heading, disclosure.statements),
    ...(disclosure.contributors ?? []).map(({ reviewRunId, statements }) => renderStatements(
      `Contributor ${reviewRunId}: ${deriveEvaluatorLabel({ statements }) ?? "no label"}`, statements)),
  ].join("\n");
}

const GIVEN_REASONING: Record<string, string> = {
  "author-conclusions": "the author's conclusions",
  "preferred-fixes": "the author's preferred fixes",
  "self-verification-claims": "the author's claims about its own checks",
  "suspected-weak-spots": "the author's suspected weak spots",
};

function joined(items: readonly string[], lastSeparator = " and "): string {
  return items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")}${lastSeparator}${items.at(-1)}`;
}

/** an instruction file says how to work, not what the author thinks; anything else unmarked is shown */
function isInstructionFile({ name }: Named): boolean {
  return / \(instructions\)$/u.test(name) || /(?:^|[\\/\s])(?:AGENTS|CLAUDE)\.md$/u.test(name);
}

/** one sentence for what an evaluator read that the review did not give it, or null when there is nothing to weigh */
function exposureSentence(subject: string, { sessionFiles, otherReviews, given }: CompleteEvaluatorStatements): string | null {
  const directed = [...sessionFiles, ...otherReviews].filter(({ origins }) => origins.includes("caller"));
  const unassigned = ({ origins }: Named): boolean => !origins.includes("caller") && !origins.includes("assigned");
  const files = sessionFiles.filter(file => unassigned(file) && !isInstructionFile(file)).map(({ name }) => name);
  const reviews = otherReviews.filter(unassigned).map(({ name }) => name);
  const reasoning = given.flatMap(item =>
    "note" in item ? [`${GIVEN_REASONING[item.kind] ?? item.kind} (${JSON.stringify(item.note)})`] : []);
  const clauses = [
    ...directed.map(({ name, note }) => `was directed to ${name} by the session that launched it (${JSON.stringify(note)})`),
    ...(reasoning.length === 0 ? [] : [`was given ${joined(reasoning)}`]),
    ...(files.length === 0 ? [] : [`read ${joined(files)}, which may hold the author's notes`]),
    ...(reviews.length === 0 ? [] : [`read ${reviews.length === 1 ? "a review" : "reviews"} it was not assigned (${joined(reviews)})`]),
  ];
  return clauses.length === 0 ? null : `${subject} ${joined(clauses, ", and ")}.`;
}

/** the sentences worth the Owner's attention, across the evaluator and every contributor */
function exposureSentences(disclosure: CompleteEvaluatorDisclosure): string[] {
  return [exposureSentence("The reviewer", disclosure.statements),
    ...(disclosure.contributors ?? []).map(({ reviewRunId, statements }) => exposureSentence(`Contributor ${reviewRunId}`, statements)),
  ].filter(sentence => sentence !== null);
}

/**
 * render a disclosure attest has not recorded, as a stop shows it
 *
 * @param disclosure - the disclosure as its evaluator returned it, if it returned one
 * @returns one line for the evaluator and one for each contributor; a separation failure first says in plain words what
 * reached the evaluator
 */
export function renderEvaluatorDisclosureLine(disclosure: EvaluatorDisclosure | undefined): string {
  if (disclosure === undefined) return "no disclosure";
  const label = deriveEvaluatorLabel(disclosure);
  const accounts = renderAccounts(label ?? "no label", disclosure);
  const complete = label === "separation-failure" ? completeEvaluatorDisclosure(disclosure) : null;
  return complete === null ? accounts : [exposureSentences(complete).join(" "), accounts].join("\n");
}

/**
 * render what a receipt's disclosure gives the Owner to weigh, as a recorded result shows it
 *
 * @param disclosure - the receipt's member, absent from a receipt recorded before evaluators disclosed
 * @returns plain sentences, or null when the evaluator read nothing beyond instruction files and what it was assigned
 */
export function renderRecordedDisclosureLine(disclosure: RecordedEvaluatorDisclosure | undefined): string | null {
  if (disclosure === undefined) return "disclosure not recorded";
  const { statements, contributors, acceptance } = disclosure;
  const sentences = exposureSentences({ statements, ...(contributors === undefined ? {} : { contributors }) });
  if (acceptance !== undefined) sentences.push(`${acceptance.acceptedBy} accepted this result at ${acceptance.acceptedAt}.`);
  return sentences.length === 0 ? null : sentences.join(" ");
}

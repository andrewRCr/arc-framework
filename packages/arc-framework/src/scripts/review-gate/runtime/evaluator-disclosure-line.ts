/** The line that shows the Owner what reached a local review's evaluator. */

import {
  deriveEvaluatorLabel,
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

/**
 * Render a disclosure attest has not recorded, as a stop shows it.
 *
 * @param disclosure - The disclosure as its evaluator returned it, if it returned one
 * @returns One line for the evaluator and one for each contributor
 */
export function renderEvaluatorDisclosureLine(disclosure: EvaluatorDisclosure | undefined): string {
  if (disclosure === undefined) return "no disclosure";
  return renderAccounts(deriveEvaluatorLabel(disclosure) ?? "no label", disclosure);
}

/**
 * Render a receipt's disclosure, as a recorded result shows it.
 *
 * @param disclosure - The receipt's member, absent from a receipt recorded before evaluators disclosed
 * @returns One line for the evaluator and one for each contributor
 */
export function renderRecordedDisclosureLine(disclosure: RecordedEvaluatorDisclosure | undefined): string {
  if (disclosure === undefined) return "disclosure not recorded";
  const accepted = disclosure.acceptance === undefined ? ""
    : `, accepted by ${disclosure.acceptance.acceptedBy} at ${disclosure.acceptance.acceptedAt}`;
  return renderAccounts(`${disclosure.label}${accepted}`, disclosure);
}

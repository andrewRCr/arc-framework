/** Canonical commit-message validation entry point. */

import { prepareCommitCheckContext } from "./context.js";
import { parseCommitMessage } from "./parser.js";
import { validateFooter, validateSubjectAndBody } from "./policy.js";
import type {
  CommitCheckContext,
  CommitCheckFinding,
  CommitCheckOutcome,
  CommitCheckPolicy,
  CommitCheckRepositoryState,
} from "./types.js";

// the plainest comes first in each list, so a project that asks for less is shown less. the last subject is for a
// limit too short for the others.
const EXAMPLE_SUBJECTS = ["Add setup instructions", "docs: add setup instructions", "docs: typo"];
const EXAMPLE_FOOTERS = ["", "\n\nContext: standalone (documentation)", "\n\nContext: contribution (setup instructions)"];

async function findingsFor(
  message: string,
  policy: CommitCheckPolicy,
  repository: CommitCheckRepositoryState,
): Promise<CommitCheckFinding[]> {
  const parsed = parseCommitMessage(message);
  return [...validateSubjectAndBody(parsed, policy), ...(await validateFooter(parsed, policy, repository))];
}

/** first built-in example with no finding at all; a project's own pattern can refuse every one */
async function findAcceptedExample(
  policy: CommitCheckPolicy,
  repository: CommitCheckRepositoryState,
): Promise<string | undefined> {
  for (const subject of EXAMPLE_SUBJECTS) {
    for (const footer of EXAMPLE_FOOTERS) {
      const message = `${subject}${footer}`;
      if ((await findingsFor(message, policy, repository)).length === 0) return message;
    }
  }
  return undefined;
}

/**
 * Validate one decoded commit message against shared policy and repository facts.
 *
 * @param message - Decoded message text
 * @param context - Normalized shared validation context
 * @returns Typed skipped or three-valued validation outcome
 */
export async function validateCommitMessage(
  message: string,
  context: CommitCheckContext,
): Promise<CommitCheckOutcome> {
  const prepared = prepareCommitCheckContext(context);
  if (prepared.kind === "outcome") return prepared.outcome;

  const findings = await findingsFor(message, prepared.policy, prepared.repository);
  const errors = findings.filter(({ severity }) => severity === "error").length;
  if (errors === 0) return { kind: "validated", verdict: findings.length > 0 ? "pass-with-warnings" : "pass", findings };

  const example = await findAcceptedExample(prepared.policy, prepared.repository);
  return { kind: "validated", verdict: "fail", findings, ...(example === undefined ? {} : { example }) };
}

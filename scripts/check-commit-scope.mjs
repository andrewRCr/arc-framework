/**
 * Refuse a commit subject that uses the `(arc)` scope outside an ARC lifecycle ceremony.
 *
 * Usage: node scripts/check-commit-scope.mjs <commit-message-file>
 *
 * Everything in this repository is ARC, so `(arc)` names no locus. A subject may use it only in the form lifecycle
 * ceremonies emit: `chore(arc): <ceremony verb> ...`.
 */
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const CEREMONY_VERBS = [
  "archive", "export", "graduate", "handoff", "integrate", "re-export", "record", "refresh", "remove", "start", "verify",
];
const ARC_SCOPE = /^[a-z]+\(arc\)!?:/u;
const CEREMONY = new RegExp(`^chore\\(arc\\): (?:${CEREMONY_VERBS.join("|")})(?![\\w-])`, "u");

/**
 * Explain why a subject's `(arc)` scope is refused.
 * @param {string} subject - The commit subject line
 * @returns {string | undefined} The refusal, or undefined when the subject is allowed
 */
export function arcScopeProblem(subject) {
  if (!ARC_SCOPE.test(subject) || CEREMONY.test(subject)) return undefined;
  return `Commit subject uses the (arc) scope outside a lifecycle ceremony: ${subject}\n`
    + "In this repository (arc) marks only ceremony commits: "
    + `chore(arc): ${CEREMONY_VERBS.join(" | ")} ...\n`
    + "Name the narrowest locus instead, such as fix(hook), feat(check), fix(strategy), fix(method) or chore(backlog), "
    + "or omit the scope for a change with no narrower home, then retry the commit.";
}

/**
 * Read the subject from a commit message: its first line that is neither blank nor a Git comment.
 * @param {string} message - The commit message file's text
 * @returns {string} The subject, or an empty string
 */
export function commitSubject(message) {
  return message.split(/\r?\n/u).find(line => line.trim() !== "" && !line.startsWith("#")) ?? "";
}

if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const file = process.argv[2];
  if (file === undefined) {
    console.error("Usage: node scripts/check-commit-scope.mjs <commit-message-file>");
    process.exitCode = 2;
  } else {
    const problem = arcScopeProblem(commitSubject(readFileSync(file, "utf8")));
    if (problem !== undefined) {
      console.error(problem);
      process.exitCode = 1;
    }
  }
}

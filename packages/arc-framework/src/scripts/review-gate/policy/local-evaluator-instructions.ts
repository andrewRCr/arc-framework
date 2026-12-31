/** What every local evaluator is told about its place in the review, beside the rubric it applies. */

import type { EvaluatorDisclosure } from "../core/evaluator-disclosure.js";

const SHAPE_EXAMPLE: EvaluatorDisclosure = {
  statements: {
    sessionFiles: [{ name: "name of a file (instructions)", origins: ["harness"] }],
    otherReviews: [{ name: "name of a report", origins: ["assigned"], samePassRunId: "its-writers-run-id" }],
    workedIn: ["review-root"],
    given: [{ kind: "procedure-assigned" }, { kind: "review-scope" }],
    workedOnChange: false,
  },
};

const DISCLOSURE = [
  "### What to disclose",
  "Return a `disclosure` with your result: five statements about what you loaded beyond the reviewed source and these "
    + "instructions. Answer every one, with an empty list where there is nothing to name. Where you no longer know, as "
    + "after a compaction, answer `\"cannot-say\"` in place of that statement's value.",
  [
    "- `sessionFiles`: every author-side session file you loaded, or your harness loaded for you: session context, "
      + "working memory, what a recovery page had you read, the harness's memory and its global instruction files. End "
      + "the `name` of an instruction file with ` (instructions)`: an `AGENTS.md` or `CLAUDE.md`, whoever it belongs to, "
      + "or a rules file one of them sent you to. Notes, session context, working memory and memory never take that mark.",
    "- `otherReviews`: every report or record of another review that you read. On a report of this same pass, "
      + "`samePassRunId` gives its writer's `reviewRunId`; a report of an earlier pass never has it.",
    "- `workedIn`: every checkout or directory you worked in: `review-root` for the review root, any other by its path.",
    "- `given`: the kind of each thing you were given beyond these instructions, at launch or afterwards.",
    "- `workedOnChange`: `true` if you worked on the change under review or continue a conversation that did, as a fork "
      + "of the authoring session does; otherwise `false`.",
  ].join("\n"),
  "Each entry of `sessionFiles` and `otherReviews` has a `name` and its `origins`, every way it reached you: `found` by "
    + "you, loaded by your `harness`, `assigned` by the review procedure, or `caller` where the session that launched you "
    + "directed you to it. Another evaluator's report or findings that the procedure has that session pass on to you "
    + "unedited, such as the earlier findings a fix check re-examines, are `assigned` and not also `caller`; a summary "
    + "that session wrote is `caller`. A governing document that session named for you to read, such as an `AGENTS.md` "
    + "or a rules file, is `governing-documents` under `given`: list it in `sessionFiles` only where it also reached you "
    + "another way, and without `caller`. Notes, session context and working memory are never governing documents: one "
    + "that session directed you to is `caller`. An entry whose `origins` include `caller` has a one-line `note` saying "
    + "what you read there, and no other entry has one.",
  "Each entry of `given` has one `kind`:",
  [
    "- `procedure-assigned`: what the review procedure assigns your role, such as another evaluator's report as returned.",
    "- `method-text`: the review method's own prompt text.",
    "- `review-scope`: which source or scope to read.",
    "- `governing-documents`: which governing documents to read.",
    "- `partition-and-coverage`: how a chunked pass is divided and what it covers.",
    "- `fix-locations`: where fixes were made.",
    "- `author-conclusions`, `preferred-fixes`, `self-verification-claims` or `suspected-weak-spots`: the author's "
      + "reasoning. These four, and no other kind, have a one-line `note` saying what you were told.",
  ].join("\n"),
  "The change's own commit messages and pull request description are part of the reviewed source, even where they "
    + "explain its reasons or answer earlier findings: check what they claim against the code, and do not list them under "
    + "`given`. The author's reasoning in your brief, or sent to you later, is given, even where a commit message says the "
    + "same.",
  "The shape, with placeholders for your own answers:",
  `\`\`\`json\n${JSON.stringify(SHAPE_EXAMPLE, null, 2)}\n\`\`\``,
  "In a chunked review, each chunk or seam evaluator puts its `reviewRunId` beside its `statements` in its report. The "
    + "aggregate evaluator lists those, as returned, in `contributors` beside its own `statements`.",
  "Report a `reviewRunId` unique to this run: a letter or digit, then at most 127 letters, digits and `._:/-`. Each "
    + "finding's `evidenceUrlOrId` is the `reviewRunId` of the run whose report explains it, never a path.",
].join("\n\n");

const AFTER_COMPACTION = [
  "### After a compaction",
  "Continue this review from these instructions. Every ARC command is refused in the review root, and recovery and "
    + "session entry do not apply there. If a recovery marker is pending, clear it with the command the recovery text "
    + "printed, and continue whether or not that succeeds.",
].join("\n\n");

/** name the target an evaluator returns with its result, which attest compares with the review it records */
export function renderReviewTargetInstructions(targetId: string): string {
  return [
    "### Which target to name",
    `Return this \`targetId\` with your result, copied exactly: \`${targetId}\`. It names the change these instructions are for.`
      + " In a chunked review, the aggregate evaluator returns it.",
  ].join("\n\n");
}

/**
 * Render where an evaluator works, what it discloses and how it continues after a compaction.
 *
 * @param reviewRoot - The checkout this review's preparation returns
 * @returns Instructions that hold nothing the authoring session wrote
 */
export function renderLocalEvaluatorInstructions(reviewRoot: string): string {
  return [
    "### Where to work",
    `Work in the review root, \`${reviewRoot}\`. A separate session starts there.`,
    DISCLOSURE,
    AFTER_COMPACTION,
  ].join("\n\n");
}

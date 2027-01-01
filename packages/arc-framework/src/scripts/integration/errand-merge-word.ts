/** an Errand's merge by an approval a person gave ahead: its request, the approval it finds in the Errand's log, and its answers where none can be gone by */
import { z } from "zod";
import { mergeWordAskArgv, mergeWordWithdrawArgv } from "../../lib/merge-word/command-lines.js";
import { findStandingWord, type LoggedWord, type UnreadLogCause, type WordFailure } from "../../lib/merge-word/standing-word.js";
import { formatConflictToken } from "../../lib/status/conflict-token.js";
import { unreadRecordRemedy } from "../../lib/store/unread-record-remedy.js";
import { listFew, readForHold } from "../review-gate/host-hold.js";
import { errandResultFrame, exactRetry, type AskedErrandMerge, type ErrandMergeRun } from "./errand-merge-host.js";
import type { CurrentErrandLog, ErrandWordLog } from "./errand-merge-word-log.js";
import {
  answerErrandMerge, closeLandedMerge, ErrandMergeRequestSchema, ErrandMergeResultSchema, observationFailureResult, readApprovedMerge,
  requireOwnBranch, type ApprovedErrandMerge, type ErrandMergeDependencies, type ErrandMergeRequest, type ErrandMergeResult,
} from "./errand-merge.js";
import type { FailedCondition, UnreadCondition } from "./given-ahead-answers.js";
import { commandLine, spineRemedy } from "./spine-refusal.js";

const { identity, approvedTarget, lane } = ErrandMergeRequestSchema.shape;

/** strict input for a merge that goes by a stored approval. it names no method, and nothing in it says that an approval exists. */
export const GivenAheadMergeRequestSchema = z.strictObject({
  schemaVersion: z.literal(1), kind: z.literal("given-ahead"), identity, approvedTarget, lane,
}).superRefine(requireOwnBranch);
export type GivenAheadMergeRequest = z.infer<typeof GivenAheadMergeRequestSchema>;

/** what a merge given ahead needs beside what every merge does */
export interface GivenAheadMergeDependencies extends ErrandMergeDependencies {
  readWordLog(): Promise<ErrandWordLog>;
}

/** the approval that stands, with the log it was found in, or the answer where there is none to go by */
type FoundWord = { readonly answer: ErrandMergeResult } | { readonly answer?: undefined; readonly word: LoggedWord; readonly log: CurrentErrandLog };

const NOTHING_READ = { observedTarget: null, observedBaseOid: null };

/** merge an Errand by the approval its log holds, and never without one */
export async function mergeErrandGivenAhead(requestInput: GivenAheadMergeRequest, dependencies: GivenAheadMergeDependencies): Promise<ErrandMergeResult> {
  const submitted = GivenAheadMergeRequestSchema.parse(requestInput);
  let landed: ErrandMergeResult | undefined;
  try {
    landed = await closeLandedMerge({ submitted }, dependencies);
  } catch (error) {
    return observationFailureResult({ submitted }, error, "provider-operation-failed", null, null);
  }
  if (landed !== undefined) return landed;
  const found = await findWord({ submitted }, dependencies);
  if (found.answer !== undefined) return found.answer;
  const run = { submitted, completed: completeRequest(submitted, found.word) };
  return answerErrandMerge(run, dependencies, async observing => {
    const read = await readApprovedMerge(run, observing);
    return read.stopped ?? stopBeforeConditions(run, read);
  });
}

/** the exact merge an approval covers, by the method and the policy it was given under */
function completeRequest({ identity: errand, approvedTarget: target, lane: reviewed }: GivenAheadMergeRequest, { method, policy }: LoggedWord): ErrandMergeRequest {
  return ErrandMergeRequestSchema.parse({ schemaVersion: 1, identity: errand, approvedTarget: target, lane: reviewed,
    mergeMethod: { method, policyFingerprint: policy } });
}

/** stop where the conditions belong: their check, the entry that admits the merge, and the merge itself take this stop's place */
function stopBeforeConditions(run: ErrandMergeRun, { merge: { target, final } }: ApprovedErrandMerge): ErrandMergeResult {
  return conditionsUnread(run, [{ condition: "conditions", reason: "not-built", detail: "This build of ARC can't check what a merge given ahead has to meet.",
    repair: "Update this checkout's ARC CLI to a build that checks it." }], { observedTarget: target, observedBaseOid: final.baseOid });
}

/** find the approval that stands for this merge. a log that may not be whole is answered first, since what it lacks could be what stops the approval. */
async function findWord(asked: AskedErrandMerge, dependencies: GivenAheadMergeDependencies): Promise<FoundWord> {
  const { value: log, unread } = await readForHold("the Errand's log", () => dependencies.readWordLog());
  if (log === null) return { answer: conditionsUnread(asked, unread.map(detail => ({ condition: "word", reason: "log-unread", detail,
    repair: "Resolve the failure that is named." }))) };
  if (log.status === "unread") return { answer: conditionsUnread(asked, log.conditions) };
  if (log.status === "read-source") return { answer: approvalNeeded(asked, [{ condition: "word", reason: "read-source",
    detail: `This clone also reads state from ${log.remotes.join(", ")}, which it never merges, so its log can lack an entry that stops an approval.` }]) };
  const { headSha: head, headRef: branch, baseRef: base } = asked.submitted.approvedTarget, conflicts = log.observed.expected?.conflicts ?? [];
  const answer = findStandingWord({ log: log.log, conflicted: conflicts.length > 0, clone: log.clone, merge: { head, branch, base } });
  if (answer.status === "stands") return { word: answer.word, log };
  if (answer.status === "no-verdict") return { answer: conditionsUnread(asked, answer.causes.map(cause => ({ condition: "word", reason: cause.cause,
    ...describeUnreadLog(cause, log, asked) }))) };
  return { answer: approvalNeeded(asked, answer.failed.map(reason => ({ condition: "word", reason, detail: describeWordFailure(reason, asked) }))) };
}

/** say what in the log can't be gone by, and what repairs it */
function describeUnreadLog(cause: UnreadLogCause, { observed }: CurrentErrandLog, { submitted }: AskedErrandMerge): { detail: string; repair: string } {
  const repair = unreadRecordRemedy("the Errand's log");
  const few = (items: readonly string[]): string => listFew(items, count => `${count} more`).join(", ");
  switch (cause.cause) {
    case "unreadable": return { detail: `The Errand's log can't be read. ${cause.reason}`, repair };
    case "unknown-entry": return { repair,
      detail: `The Errand's log holds an entry this build does not know: ${few(cause.entries.map(({ id }) => id ?? "one without a readable ID"))}.` };
    case "malformed-entry": return { repair,
      detail: `The Errand's log holds a malformed entry: ${few(cause.entries.map(({ title, reason }) => `${title} (${reason})`))}.` };
    case "missing-ending": return { detail: `The approval lists an entry the Errand's log no longer holds: ${few(cause.endings)}.`,
      repair: `Take the approval back with \`${commandLine({ argv: mergeWordWithdrawArgv(submitted.identity.slug) })}\`, then ask for the merge as usual.` };
    case "open-conflict": {
      const views = (observed.expected?.conflicts ?? []).map(conflict => `\`arc status --conflicts ${formatConflictToken(conflict)}\``);
      return { detail: "The Errand's log has an open conflict, so what it says is not settled.",
        repair: `Read each version with ${few(views)}, then settle the conflict as that view says.` };
    }
  }
}

function describeWordFailure(reason: WordFailure, { submitted: { approvedTarget: { headSha, headRef, baseRef } } }: AskedErrandMerge): string {
  switch (reason) {
    case "no-word": return "The Errand's log holds no merge approval given ahead.";
    case "other-clone": return "The log holds an entry of another clone or identity, and an approval counts only where this one wrote every entry.";
    case "unlisted-ending": return "The person was asked something else, or took the approval back, and the approval does not know of it.";
    case "other-head": return `The approval covers another commit than ${headSha}.`;
    case "other-branch": return `The approval covers another branch than ${headRef}.`;
    case "other-base": return `The approval covers a merge into another branch than ${baseRef}.`;
  }
}

/** the answer that the merge has to be asked for, whose step first ends every approval given before */
function approvalNeeded(run: AskedErrandMerge, conditions: readonly FailedCondition[]): ErrandMergeResult {
  return ErrandMergeResultSchema.parse({
    ...errandResultFrame(run), state: "approval-needed", nextAction: "request-approval", conditions, coordinates: NOTHING_READ,
    detail: "This merge can't go by an approval given ahead, so the person has to be asked for it.",
    continuation: { kind: "remedy", remedy: spineRemedy("A merge that can't go by an approval given ahead needs the person's own answer.",
      "Record that the person is being asked, then ask for the merge as usual", mergeWordAskArgv(run.submitted.identity.slug, "other")) },
  });
}

/** the answer that something could not be read, which ends no approval and asks nobody */
function conditionsUnread(run: AskedErrandMerge, conditions: readonly UnreadCondition[], coordinates: object = NOTHING_READ): ErrandMergeResult {
  return ErrandMergeResultSchema.parse({
    ...errandResultFrame(run), state: "conditions-unread", nextAction: "retry", conditions, coordinates,
    detail: "Something this merge depends on could not be read, so nothing was sent and nobody has to be asked.",
    continuation: exactRetry(run, "An approval given ahead outlives a read that failed.", "Make each repair that is named, then run the same request again"),
  });
}

/** what holds one exact merge of work that has had a grant: no level releases a merge, so only a person's logged answer to the ask for it does */
import { canonicalize } from "../kernel/canonical/canonical-json.js";
import type { AutonomyGrant } from "../store/kinds/autonomy/index.js";
import { parseAutonomyLog, type AutonomyStop, type LoggedEntry } from "../store/kinds/autonomy-log/index.js";
import type { Remedy } from "../store/refusal.js";
import { readAutonomyLog, type AutonomyReversal } from "./log-reading.js";
import { knownFacts } from "./standing.js";
import { oneCloneWrote } from "./stop-report.js";

type MergeStop = Extract<AutonomyStop, { kind: "merge" }>;
type MergeRequest = MergeStop["request"];

/** why a merge can't go ahead yet, and what comes first */
export interface MergeHold {
  readonly reason: "decision-owed" | "correction-owed" | "merge-not-approved";
  readonly condition: string;
  readonly remedy: Remedy;
}

/**
 * say what holds one exact merge, by the log alone. it holds whatever has become of the grant since. work that never had one
 * owes this log nothing but its decisions, so its merge is left to the approval its command takes today
 * @param hasGrant - whether a grant is stored, for a log that does not show the change that gave it
 * @returns what holds the merge, or null where the log releases it or has no say in it
 */
export function findMergeHold(log: string | null, request: MergeRequest, hasGrant: boolean): MergeHold | null {
  const { owedDecisions: owed, reversals, showsGrant } = knownFacts(readAutonomyLog(log)), listed = (ids: readonly string[]) => ids.join(", ");
  if (owed.length > 0) return { reason: "decision-owed", condition: `${owed.length === 1 ? "A provisional decision has" : `${owed.length} provisional decisions have`} no answer: ${listed(owed.map(({ id }) => id))}.`,
    remedy: { text: `Log the person's word on ${owed.length === 1 ? "it" : "each"} with arc autonomy answer, then retry.` } };
  if (!showsGrant && !hasGrant) return null;
  const undone = listed(reversals.filter(({ done }) => done.length === 0).map(({ of }) => of));
  if (undone !== "") return { reason: "correction-owed", condition: `A decision the person reversed has no correction logged: ${undone}.`,
    remedy: { text: `Make the correction, and log it with arc autonomy note as a correction with reverses set to ${undone}. Then ask the boundary, which asks for the merge as it is by then.` } };
  return releasesMerge(log, request) ? null : { reason: "merge-not-approved", condition: `The log has no answer that approves this exact merge: change request #${request.pullRequest} in ${request.repository} at ${request.head}, into ${request.base} by ${request.method}.`,
    remedy: { text: "Ask the boundary, which asks the person for it." } };
}

/**
 * whether a person's answer in the log approves this exact merge. a request that differs in any member is another merge. an
 * approval is none where its ask was answered with an end too, or with another pass of review that the person wants first
 */
export function releasesMerge(log: string | null, request: MergeRequest): boolean {
  const { entries } = parseAutonomyLog(log), { reversals } = knownFacts(readAutonomyLog(log)), asked = canonicalize(request);
  return entries.filter(entry => entry.type === "stop").some(stop => stop.kind === "merge" && canonicalize(stop.request) === asked
    && isApproved(stop, entries) && showedReversals(stop, entries, reversals));
}

function isApproved({ id }: LoggedEntry<MergeStop>, entries: readonly LoggedEntry[]): boolean {
  const answers = entries.filter(entry => entry.type === "answer").filter(({ to }) => to === id);
  return answers.length > 0 && answers.every(({ choice, completePass }) => choice === "approve" && completePass === undefined);
}

/**
 * whether an ask came after every reversal and what was done about it, so that its answer was given knowing both. where a
 * second clone could have written, no entry's place says what came first. there an ask that carried no decision is taken to
 * have come after them all, and one that carried any is put once more
 */
function showedReversals(stop: LoggedEntry<MergeStop>, entries: readonly LoggedEntry[], reversals: readonly AutonomyReversal[]): boolean {
  if (reversals.length === 0) return true;
  if (!oneCloneWrote(entries)) return !stop.decision;
  const before = new Set(entries.slice(0, entries.findIndex(({ id }) => id === stop.id)).map(({ id }) => id));
  return reversals.every(({ answers, done }) => [...answers, ...done].every(({ id }) => before.has(id)));
}

/**
 * say how a merge is not of the change request that the grant names, which no record in a clone shows by itself
 * @returns what differs, or null where nothing does or the grant names no change request yet
 */
export function describeOtherRequest({ coordinates: { publication } }: AutonomyGrant, { repository, pullRequest }: Pick<MergeRequest, "repository" | "pullRequest">): string | null {
  const { changeRequest } = publication;
  if (changeRequest === null || changeRequest === pullRequest && publication.repository.toLowerCase() === repository.toLowerCase()) return null;
  return `The grant names pull request #${changeRequest} in ${publication.repository}, and this merge is of #${pullRequest} in ${repository}.`;
}

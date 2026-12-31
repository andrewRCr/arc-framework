/** CLI boundary for the one read that a review of the project inbox asks a person from */
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import { ProjectReviewResultSchema, readProjectReview, refuseReview, type ProjectReviewResult } from "../lib/inbox/project-review.js";
import { refuseDirectionListing } from "../lib/inbox/direction-refusals.js";
import { failure } from "../lib/inbox/refusals.js";
import { readReviewAfterDays } from "../lib/inbox/settings.js";
import type { InboxContext } from "../lib/inbox/types.js";
import type { InboxOptions } from "./inbox.js";
import { projectReviewText } from "./inbox-review-text.js";
import { finishInboxRead, inboxOutput, openInboxRuntime, type InboxHandlerPorts } from "./inbox-runtime.js";
import { malformedText, warningText } from "./inbox-text.js";

/**
 * print the project entries that a person has not answered about for the review period, in the order to take them
 *
 * malformed entries, and what could not be read, go to standard error beside the result and leave the exit code at 0.
 * @param list - the inbox asked for; only the project one is reviewed
 * @param options - the options of the other reads, none of which goes with a review, and the output mode
 * @param interaction - interaction policy
 * @param ports - optional store and output binding
 */
export async function handleInboxReview(list: string, options: InboxOptions & { triage?: boolean }, interaction?: InteractionContext, ports: InboxHandlerPorts = {}): Promise<void> {
  const context = await openInboxRuntime({ name: "inbox", list, read: "review" }, options.json === true, interaction, ports);
  if (context === null) return;
  const result = ProjectReviewResultSchema.parse(await finishInboxRead(context, () => review(list, options, context), refuseReview));
  const output = inboxOutput(ports);
  output.exit(result.state === "refused" ? 1 : 0);
  if (options.json) output.stdout(`${JSON.stringify(result)}\n`);
  else if (result.state === "refused") output.stderr(`Error [${result.code}]: ${result.reason} ${result.remedy.text}\n`);
  else {
    output.stdout(projectReviewText(result));
    output.stderr(`${warningText(result.warnings)}${malformedText(result.malformed)}`);
  }
}

async function review(list: string, options: InboxOptions & { triage?: boolean }, context: InboxContext): Promise<ProjectReviewResult> {
  const misplaced = refuseDirectionListing(list), other = otherRead(list, options);
  if (misplaced !== null) return refuseReview(misplaced.refusal);
  if (other !== null) return refuseReview(failure("invalid-input", other.reason, `Use arc inbox project --review by itself${other.instead}.`).refusal);
  return readProjectReview({ reviewAfterDays: await readReviewAfterDays(context) }, context);
}

/** find what asks for another read than the review, with the command that makes that one */
function otherRead(list: string, { target, area, kind, triage }: InboxOptions & { triage?: boolean }): { reason: string; instead: string } | null {
  if (triage === true) return { reason: "A review and a triage are two reads.", instead: ", and arc inbox personal --triage for the triage" };
  if (target !== undefined) return { reason: "A review takes no design-unit target.", instead: ", or arc inbox personal --target <slug> for the entries that name one" };
  if (area !== undefined || kind !== undefined) return { reason: "A review covers the whole project inbox, whatever the area or kind.", instead: ", or arc inbox project with --area <name>, --kind <kind>, or both, to narrow the view" };
  return list === "project" ? null : { reason: "Only the project inbox is reviewed.", instead: `, or arc inbox ${list} to list that one` };
}

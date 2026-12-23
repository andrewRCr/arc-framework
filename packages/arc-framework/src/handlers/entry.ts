/** CLI boundary for the entry commands */
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import { EntryRemovalsResultSchema, findEntryRemovals, type EntryRemovalsResult } from "../lib/inbox/past-removals.js";
import { localCalendarDate } from "../lib/local-calendar-date.js";
import { inboxOutput, openInboxRuntime, type InboxHandlerPorts } from "./inbox-runtime.js";

type Searched = Extract<EntryRemovalsResult, { state: "searched" }>;

/**
 * find why entries were removed, by their IDs or since a date
 *
 * what could not be searched goes to standard error, beside the results, and leaves the exit code at 0.
 * @param ids - entry IDs, empty when a date is given
 * @param options - the start date and the output mode
 * @param interaction - interaction policy
 * @param ports - optional store and output binding
 */
export async function handleEntryRemovals(ids: readonly string[], options: { since?: string; json?: boolean },
  interaction?: InteractionContext, ports: InboxHandlerPorts = {}): Promise<void> {
  const context = await openInboxRuntime({ name: "entry removals" }, options.json === true, interaction, ports);
  if (context === null) return;
  const result = EntryRemovalsResultSchema.parse(await findEntryRemovals({ ids, since: options.since }, context));
  const output = inboxOutput(ports);
  output.exit(result.state === "refused" ? 1 : 0);
  if (options.json) output.stdout(`${JSON.stringify(result)}\n`);
  else if (result.state === "refused") output.stderr(`Error [${result.code}]: ${result.reason} ${result.remedy.text}\n`);
  else {
    output.stdout(removalLines(result, options.since).map(line => `${line}\n`).join(""));
    output.stderr(searchWarnings(result).map(line => `${line}\n`).join(""));
  }
}

function removalLines({ removals, notFound }: Searched, since?: string): string[] {
  if (since !== undefined && removals.length === 0) return [`No recorded removal since ${since} was found.`];
  return [...removals.flatMap(({ id, title, kind, reason, removedAt, removedBy, capturedBy, from, kept }) => [
    `${id} ${title}`,
    `  ${kind} on ${localCalendarDate(new Date(removedAt))} by ${removedBy}, from ${from.list}${capturedBy === undefined ? "" : `, captured by ${capturedBy}`}`,
    `  Reason: ${reason}`,
    ...kept ? [`  Kept: ${kept.list}:${kept.id}`] : [],
  ]), ...notFound.map(id => `${id}: no recorded removal was found. An entry deleted by hand leaves no record of why.`)];
}

function searchWarnings({ unitsWithoutHistory, unread, personalSearched }: Searched): string[] {
  const count = unitsWithoutHistory.length;
  return [
    ...count ? [`Warning [history-absent]: This clone does not hold the history of ${count === 1 ? "an ended design unit" : `${String(count)} ended design units`},`
      + ` so removals from ${count === 1 ? "its list" : "their lists"} are not shown: ${unitsWithoutHistory.map(({ name }) => name).join(", ")}.`
      + " Search in a clone that holds it, or fetch refs/arc/history/work/<uid> from the state remote; --json gives each UID."] : [],
    ...unread.map(({ condition, remedy }) => `Warning [removals-unread]: ${condition} ${remedy.text}`),
    ...personalSearched ? [] : ["Warning [identity-missing]: No ARC identity is configured, so no personal inbox was searched. Configure your identity, then search again."],
  ];
}

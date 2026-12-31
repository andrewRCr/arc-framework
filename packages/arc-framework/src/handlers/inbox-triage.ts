/** CLI boundary for the one read that a triage of the personal inbox plans from */
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import { refuseDirectionListing } from "../lib/inbox/direction-refusals.js";
import { failure } from "../lib/inbox/refusals.js";
import { readReviewAfterDays } from "../lib/inbox/settings.js";
import { InboxTriageResultSchema, readInboxTriage, refuseTriage, type InboxTriageResult } from "../lib/inbox/triage.js";
import type { InboxContext } from "../lib/inbox/types.js";
import { localCalendarDate } from "../lib/local-calendar-date.js";
import { describeQueueConflict } from "./errand-queue.js";
import type { InboxOptions } from "./inbox.js";
import { finishInboxRead, inboxOutput, openInboxRuntime, type InboxHandlerPorts } from "./inbox-runtime.js";
import { describeHome, describeRemoval, describeSetApart, warningText } from "./inbox-text.js";

type TriageRead = Extract<InboxTriageResult, { state: "read" }>;
type Reason = TriageRead["setApart"][number]["reasons"][number];

/**
 * print what a triage of the personal inbox plans from
 *
 * what could not be read goes to standard error, beside the result, and leaves the exit code at 0.
 * @param list - the inbox asked for; only the personal one is triaged
 * @param options - the filters of the other listings, none of which goes with a triage, and the output mode
 * @param interaction - interaction policy
 * @param ports - optional store and output binding
 */
export async function handleInboxTriage(list: string, options: InboxOptions, interaction?: InteractionContext, ports: InboxHandlerPorts = {}): Promise<void> {
  const context = await openInboxRuntime({ name: "inbox", list, read: "triage" }, options.json === true, interaction, ports);
  if (context === null) return;
  const result = InboxTriageResultSchema.parse(await finishInboxRead(context, () => triage(list, options, context), refuseTriage));
  const output = inboxOutput(ports);
  output.exit(result.state === "refused" ? 1 : 0);
  if (options.json) output.stdout(`${JSON.stringify(result)}\n`);
  else if (result.state === "refused") output.stderr(`Error [${result.code}]: ${result.reason} ${result.remedy.text}\n`);
  else {
    output.stdout(triageLines(result).map(line => `${line}\n`).join(""));
    output.stderr(warningText(result.warnings));
  }
}

async function triage(list: string, { target, area, kind }: InboxOptions, context: InboxContext): Promise<InboxTriageResult> {
  const misplaced = refuseDirectionListing(list);
  if (misplaced !== null) return refuseTriage(misplaced.refusal);
  if (list !== "personal" || [target, area, kind].some(filter => filter !== undefined)) return refuseTriage(failure("invalid-input", "Only the whole personal inbox is triaged.", "Use arc inbox personal --triage.").refusal);
  return readInboxTriage({ reviewAfterDays: await readReviewAfterDays(context) }, context);
}

function triageLines(result: TriageRead): string[] {
  return [
    `Undecided: ${result.undecided.length}`,
    ...result.undecided.flatMap(entry => [`  ${entry.id} ${entry.version} ${entry.title}${entry.held ? " (Hold)" : ""}`,
      ...entry.pastRemovals.map(removal => `    Removed before: ${describeRemoval(removal)}`)]),
    `Set apart: ${result.setApart.length}`,
    ...result.setApart.map(entry => `  ${entry.id === undefined ? "" : `${entry.id} `}${entry.title}: ${entry.reasons.map(describeReason).join("; ")}`),
    ...queueLines(result.queue, localCalendarDate(new Date(result.removalsSince))),
    `Units named: ${result.units.length}`,
    ...result.units.flatMap(unitLines),
  ];
}

function describeReason(reason: Reason): string {
  return reason.kind === "queued" ? "in your Errand queue" : describeSetApart(reason);
}

function queueLines(queue: TriageRead["queue"], since: string): string[] {
  const conflicts = (queue.conflicts ?? []).map(conflict => `  ${describeQueueConflict(conflict)}`);
  if (queue.state === "refused") return [`Queue: it cannot be read, so no entry is known to be queued. ${queue.reason} ${queue.remedy.text}`, ...conflicts];
  return [`Queue: ${queue.members.length}${queue.version === null ? "" : `, at version ${queue.version}`}`,
    ...queue.members.map(({ inbox, id, title, gone }) => `  ${inbox}:${id} ${title}${gone === undefined ? "" : ` (gone: ${describeGone(id, gone, since)})`}`), ...conflicts];
}

function unitLines({ name, entries, state, items }: TriageRead["units"][number]): string[] {
  const none = { open: "", "not-open": "no open work has this name", unknown: "some open work cannot be read, so whether this is open is not known" }[state];
  return [`  ${name}, named by ${entries.join(", ")}${none === "" ? "" : `: ${none}`}`, ...items.map(item => `    ${describeItem(item)}`)];
}

function describeItem({ type, name, owner, state, scopeWindow, ask, unread }: TriageRead["units"][number]["items"][number]): string {
  const kind = { "work-unit": "design unit", cohort: "cohort", errand: "Errand", "partial-errand": "partial Errand" }[type];
  const facts = [...(owner === null ? [] : [`owned by ${owner}`]), ...(state === undefined ? [] : [state]),
    ...(scopeWindow === undefined ? [] : [`scope window ${scopeWindow.window ?? "unknown"}: ${scopeWindow.reason}`]),
    ...(ask === undefined ? [] : [`ask ${ask}`]), ...(unread === undefined ? [] : [`its record cannot be read: ${unread}`])];
  return `${kind} ${name}${facts.length === 0 ? "" : ` (${facts.join("; ")})`}`;
}

function describeGone(id: string, { moved, removals }: NonNullable<Extract<TriageRead["queue"], { state: "listed" }>["members"][number]["gone"]>, since: string): string {
  const known = [...(moved === undefined ? [] : [`moved to ${describeHome(moved.home)} on ${localCalendarDate(new Date(moved.at))}`]), ...removals.map(removal => `removed, ${describeRemoval(removal)}`)];
  return known.length === 0 ? `nothing found since ${since} says where it went; run arc entry removals ${id} to find an older removal` : known.join("; ");
}

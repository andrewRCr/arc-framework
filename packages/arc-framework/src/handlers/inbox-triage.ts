/** CLI boundary for the one read that a triage of the personal inbox plans from */
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import type { EntryHome } from "../lib/inbox/open-work-lookup.js";
import { failure } from "../lib/inbox/refusals.js";
import { readReviewAfterDays } from "../lib/inbox/settings.js";
import { InboxTriageResultSchema, readInboxTriage, refuseTriage, type InboxTriageResult } from "../lib/inbox/triage.js";
import type { InboxContext } from "../lib/inbox/types.js";
import { localCalendarDate } from "../lib/local-calendar-date.js";
import { describeQueueConflict } from "./errand-queue.js";
import { finishInboxRead, inboxOutput, openInboxRuntime, type InboxHandlerPorts } from "./inbox-runtime.js";

type TriageRead = Extract<InboxTriageResult, { state: "read" }>;
type Reason = TriageRead["setApart"][number]["reasons"][number];
type Removal = TriageRead["undecided"][number]["pastRemovals"][number];

/**
 * print what a triage of the personal inbox plans from
 *
 * what could not be read goes to standard error, beside the result, and leaves the exit code at 0.
 * @param list - the inbox asked for; only the personal one is triaged
 * @param options - the target filter, which does not go with a triage, and the output mode
 * @param interaction - interaction policy
 * @param ports - optional store and output binding
 */
export async function handleInboxTriage(list: string, options: { target?: string; json?: boolean }, interaction?: InteractionContext, ports: InboxHandlerPorts = {}): Promise<void> {
  const context = await openInboxRuntime({ name: "inbox", list, triage: true }, options.json === true, interaction, ports);
  if (context === null) return;
  const result = InboxTriageResultSchema.parse(await finishInboxRead(context, () => triage(list, options.target, context), refuseTriage));
  const output = inboxOutput(ports);
  output.exit(result.state === "refused" ? 1 : 0);
  if (options.json) output.stdout(`${JSON.stringify(result)}\n`);
  else if (result.state === "refused") output.stderr(`Error [${result.code}]: ${result.reason} ${result.remedy.text}\n`);
  else {
    output.stdout(triageLines(result).map(line => `${line}\n`).join(""));
    output.stderr((result.warnings ?? []).map(({ code, reason }) => `Warning [${code}]: ${reason}\n`).join(""));
  }
}

async function triage(list: string, target: string | undefined, context: InboxContext): Promise<InboxTriageResult> {
  if (list !== "personal" || target !== undefined) return refuseTriage(failure("invalid-input", "Only the whole personal inbox is triaged.", "Use arc inbox personal --triage.").refusal);
  return readInboxTriage({ reviewAfterDays: await readReviewAfterDays(context) }, context);
}

function triageLines(result: TriageRead): string[] {
  return [
    `Undecided: ${result.undecided.length}`,
    ...result.undecided.flatMap(entry => [`  ${entry.id} ${entry.version} ${entry.title}${entry.held ? " (Hold)" : ""}`,
      ...entry.pastRemovals.map(removal => `    Removed before: ${describeRemoval(removal)}`)]),
    `Set apart: ${result.setApart.length}`,
    ...result.setApart.map(entry => `  ${entry.id === undefined ? "" : `${entry.id} `}${entry.title}: ${entry.reasons.map(describeReason).join("; ")}`),
    ...queueLines(result.queue),
    `Units named: ${result.units.length}`,
    ...result.units.flatMap(unitLines),
  ];
}

function describeReason(reason: Reason): string {
  switch (reason.kind) {
    case "queued": return "in your Errand queue";
    case "in-flight": return `in flight in partial Errand ${reason.errand}`;
    case "survivor": return `edited after it moved to ${describeHome(reason.home)}`;
    case "conflict": return `in conflict. ${reason.reason}`;
    case "malformed": return `malformed. ${reason.reason}`;
  }
}

function queueLines(queue: TriageRead["queue"]): string[] {
  const conflicts = (queue.conflicts ?? []).map(conflict => `  ${describeQueueConflict(conflict)}`);
  if (queue.state === "refused") return [`Queue: it cannot be read, so no entry is known to be queued. ${queue.reason} ${queue.remedy.text}`, ...conflicts];
  return [`Queue: ${queue.members.length}${queue.version === null ? "" : `, at version ${queue.version}`}`,
    ...queue.members.map(({ inbox, id, title, gone }) => `  ${inbox}:${id} ${title}${gone === undefined ? "" : ` (gone: ${describeGone(gone)})`}`), ...conflicts];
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

function describeGone({ moved, removals }: NonNullable<Extract<TriageRead["queue"], { state: "listed" }>["members"][number]["gone"]>): string {
  const known = [...(moved === undefined ? [] : [`moved to ${describeHome(moved.home)} on ${localCalendarDate(new Date(moved.at))}`]), ...removals.map(removal => `removed, ${describeRemoval(removal)}`)];
  return known.length === 0 ? "nothing records where it went" : known.join("; ");
}

function describeHome({ list, identity, name, type, state }: EntryHome): string {
  if (list === "project") return "the project inbox";
  if (list === "personal") return `the personal inbox of ${identity ?? "another person"}`;
  if (name !== undefined) return `${type === "errand" ? "Errand" : "design unit"} ${name}`;
  return `${list}, ${state === "ended" ? "which has ended" : "whose record cannot be read"}`;
}

function describeRemoval({ kind, removedAt, removedBy, from, reason }: Removal): string {
  return `${kind} on ${localCalendarDate(new Date(removedAt))} by ${removedBy}, from ${from.list}: ${reason}`;
}

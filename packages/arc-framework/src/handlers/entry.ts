/** CLI boundary for the entry commands */
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import { editEntries, EntryEditResultSchema, readEntryEdits, type EntryEdit, type EntryEditResult } from "../lib/inbox/edit.js";
import { pickEntryOptions, type EntryOptions } from "../lib/inbox/entry-options.js";
import { refusedRequest } from "../lib/inbox/entry-set-result.js";
import { failure } from "../lib/inbox/refusals.js";
import { InboxRowSchema, type InboxContext, type InboxOutcome, type InboxWarning } from "../lib/inbox/types.js";
import { EntryRemovalsResultSchema, findEntryRemovals, type EntryRemovalsResult } from "../lib/inbox/past-removals.js";
import { EntrySplitResultSchema, splitEntry, type EntrySplitResult } from "../lib/inbox/split.js";
import { localCalendarDate } from "../lib/local-calendar-date.js";
import { inboxOutput, openInboxRuntime, readInboxCommandInput, type InboxHandlerPorts } from "./inbox-runtime.js";

type Searched = Extract<EntryRemovalsResult, { state: "searched" }>;

/** one entry's edit by its own options, `text` naming the file that holds its new text; or the file that holds several edits */
export interface EntryEditOptions extends EntryOptions { in?: string; expectedVersion?: string; clear?: string[]; text?: string; file?: string; json?: boolean }

/**
 * change one entry where it is, or each entry a request file names
 *
 * entries that were left go to standard error, beside those that changed, and make the exit code 1.
 * @param id - the entry's ID, absent with a request file
 * @param options - its list and version, the change, the request file and the output mode
 * @param interaction - interaction policy
 * @param ports - optional store, request and output binding
 */
export async function handleEntryEdit(id: string | undefined, options: EntryEditOptions, interaction?: InteractionContext, ports: InboxHandlerPorts = {}): Promise<void> {
  const context = await openInboxRuntime({ name: "entry edit" }, options.json === true, interaction, ports);
  if (context === null) return;
  const result = EntryEditResultSchema.parse(await runEdit(id, options, context, ports)), output = inboxOutput(ports);
  output.exit(result.state === "refused" || result.entries.some(({ outcome }) => outcome === "left") ? 1 : 0);
  if (options.json) output.stdout(`${JSON.stringify(result)}\n`);
  else printEdit(result, output);
}

async function runEdit(id: string | undefined, options: EntryEditOptions, context: InboxContext, ports: InboxHandlerPorts): Promise<EntryEditResult> {
  const edits = options.file === undefined ? await oneEdit(id, options, ports) : await editsInFile(id, { ...options, file: options.file }, ports);
  return edits.status === "refused" ? { ...refusedRequest(edits.refusal), mode: "entry-edit" } : editEntries(edits.result, context);
}

async function oneEdit(id: string | undefined, { in: list, expectedVersion, clear = [], text: file, ...rest }: EntryEditOptions, ports: InboxHandlerPorts): Promise<InboxOutcome<EntryEdit[]>> {
  if (!list || !isListedEntry(id, expectedVersion)) {
    return failure("invalid-input", "An edit requires an entry ID, --in and --expected-version, or --file alone.",
      LIST_FIRST);
  }
  const text = file === undefined ? null : await readCommandFile(file, ports);
  if (text?.status === "refused") return text;
  return { status: "ok", result: [{ id: id ?? "", in: list, expectedVersion: expectedVersion ?? "", ...pickEntryOptions(rest),
    ...(clear.length === 0 ? {} : { clear }), ...(text === null ? {} : { text: text.result }) }] };
}

async function editsInFile(id: string | undefined, { in: list, expectedVersion, clear = [], text, file, ...rest }: EntryEditOptions & { file: string }, ports: InboxHandlerPorts): Promise<InboxOutcome<EntryEdit[]>> {
  if (id !== undefined || list !== undefined || expectedVersion !== undefined || text !== undefined || clear.length > 0 || Object.keys(pickEntryOptions(rest)).length > 0) {
    return failure("invalid-input", "--file takes every entry and its changes from the request, so it goes with no other option but --json.", "Put the entry in the request, or leave out --file.");
  }
  const read = await readCommandFile(file, ports);
  return read.status === "refused" ? read : readEntryEdits(read.result);
}

/** the entry to split, where it is and at which version, and the file that holds its parts */
export interface EntrySplitOptions { in: string; expectedVersion: string; file: string; json?: boolean }

/**
 * put the parts a file holds in one entry's place
 * @param id - the entry's ID
 * @param options - its list and version, the parts' file and the output mode
 * @param interaction - interaction policy
 * @param ports - optional store, request and output binding
 */
export async function handleEntrySplit(id: string, options: EntrySplitOptions, interaction?: InteractionContext, ports: InboxHandlerPorts = {}): Promise<void> {
  const context = await openInboxRuntime({ name: "entry split" }, options.json === true, interaction, ports);
  if (context === null) return;
  const result = EntrySplitResultSchema.parse(await runSplit(id, options, context, ports)), output = inboxOutput(ports);
  output.exit(result.state === "refused" ? 1 : 0);
  if (options.json) output.stdout(`${JSON.stringify(result)}\n`);
  else if (result.state === "refused") output.stderr(`Error [${result.code}]: ${result.reason} ${result.remedy.text}\n`);
  else {
    output.stdout([`Split ${result.list}:${id} into ${result.entries.length} entries:`, ...result.entries.map(part => `  ${part.id} ${part.title}, at version ${part.version}`)].map(line => `${line}\n`).join(""));
    output.stderr(warningLines(result.warnings));
  }
}

async function runSplit(id: string, { in: list, expectedVersion, file }: EntrySplitOptions, context: InboxContext, ports: InboxHandlerPorts): Promise<EntrySplitResult> {
  const named = isListedEntry(id, expectedVersion) ? await readCommandFile(file, ports) : failure("invalid-input", "A split requires an entry ID and its exact version.", LIST_FIRST);
  return named.status === "refused" ? { ...refusedRequest(named.refusal), mode: "entry-split" } : splitEntry({ id, list, expectedVersion, parts: named.result }, context);
}

const LIST_FIRST = "List the entry with `arc inbox <list> --json`, then pass the ID and version it reports.";

function isListedEntry(id: string | undefined, version: string | undefined): boolean {
  return InboxRowSchema.shape.id.safeParse(id).success && InboxRowSchema.shape.version.safeParse(version).success;
}

/** read the file a command names, or standard input for `-` */
async function readCommandFile(file: string, ports: InboxHandlerPorts): Promise<InboxOutcome<string>> {
  try { return { status: "ok", result: await readInboxCommandInput(file, ports) }; }
  catch (error) {
    return failure("input-unavailable", error instanceof Error ? error.message : String(error), "Name a readable file, or - for standard input, then retry.");
  }
}

function printEdit(result: EntryEditResult, output: ReturnType<typeof inboxOutput>): void {
  if (result.state === "refused") { output.stderr(`Error [${result.code}]: ${result.reason} ${result.remedy.text}\n`); return; }
  for (const entry of result.entries) {
    if (entry.outcome === "left") output.stderr(`Left ${entry.list}:${entry.id} [${entry.code}]: ${entry.reason} ${entry.remedy.text}\n`);
    else output.stdout(`${entry.outcome === "edited" ? "Edited" : "No change to"} ${entry.list}:${entry.id}, at version ${entry.version}.\n`);
  }
  output.stderr(warningLines(result.warnings));
}

function warningLines(warnings: readonly InboxWarning[] = []): string {
  return warnings.map(({ code, reason }) => `Warning [${code}]: ${reason}\n`).join("");
}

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

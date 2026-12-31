/** CLI boundary for atomic entry routing, of one entry or several, and insertion. */
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import { pickPlaceOptions, type PlaceOptions } from "../lib/inbox/direction-place.js";
import { pickEntryOptions, type EntryOptions } from "../lib/inbox/entry-options.js";
import { refusedRequest } from "../lib/inbox/entry-set-result.js";
import { failure } from "../lib/inbox/refusals.js";
import { routeEntries, routeEntry, RouteResultSchema, type RouteEntryInput, type RouteResult } from "../lib/inbox/route.js";
import { readMoveRequests } from "../lib/inbox/route-request.js";
import type { InboxContext } from "../lib/inbox/types.js";
import { readCommandFile } from "./command-file.js";
import { openInboxRuntime, readInboxCommandInput, inboxOutput, type InboxHandlerPorts } from "./inbox-runtime.js";
/** Source/version are supplied for a move; insertion reads the entry from stdin; a template request reads nothing. */
export interface RouteOptions extends EntryOptions, PlaceOptions { from?: string; expectedVersion?: string; homeVersion?: string; to: string; section?: string; template?: boolean }
/** Move or insert an entry after the store capability flips.
 * @param entryId - Existing entry identity, absent for insertion.
 * @param options - Source, observed version, and destination.
 * @param interaction - Interaction policy.
 * @param ports - Optional store, request, identity and output binding.
 */
export async function handleRoute(entryId: string | undefined, options: RouteOptions, interaction?: InteractionContext, ports: InboxHandlerPorts = {}): Promise<void> {
  const context = await openInboxRuntime({ name: "route" }, true, interaction, ports);
  if (context === null) return;
  let content: string | undefined;
  try { content = entryId === undefined && options.template !== true ? await readInboxCommandInput("-", ports) : undefined; }
  catch (error) {
    emitRoute({ schemaVersion: 1, mode: "route", state: "refused", code: "input-unavailable", reason: error instanceof Error ? error.message : String(error), remedy: { text: "Supply the entry on stdin or repair the reported input failure, then retry." } }, ports);
    return;
  }
  emitRoute(RouteResultSchema.parse(await routeEntry(routeInput(entryId, options, content), context)), ports);
}

/** the file that holds a set of moves, with whatever else was given on the command line, none of which goes with it */
export interface RouteFileOptions extends Partial<RouteOptions> { file: string; entryId?: string }

/**
 * move each entry a request file names, in one write
 *
 * an entry that was left makes the exit code 1, beside those that moved.
 * @param options - the request file, and the options that the other forms take
 * @param interaction - interaction policy
 * @param ports - optional store, request and output binding
 */
export async function handleRouteFile(options: RouteFileOptions, interaction?: InteractionContext, ports: InboxHandlerPorts = {}): Promise<void> {
  const context = await openInboxRuntime({ name: "route" }, true, interaction, ports);
  if (context !== null) emitRoute(RouteResultSchema.parse(await routeFile(options, context, ports)), ports);
}

async function routeFile({ file, ...rest }: RouteFileOptions, context: InboxContext, ports: InboxHandlerPorts): Promise<RouteResult> {
  const alone = Object.values<unknown>(rest).every(value => value === undefined);
  const read = alone ? await readCommandFile(file, ports)
    : failure("invalid-input", "--file takes every entry, its destination and its options from the request, so it goes with no other option.", "Put the entry in the request, or leave out --file.");
  const moves = read.status === "refused" ? read : readMoveRequests(read.result);
  return moves.status === "refused" ? { ...refusedRequest(moves.refusal), mode: "route" } : routeEntries(moves.result, context);
}

function routeInput(entryId: string | undefined, { from, expectedVersion, homeVersion, to, section, template, ...rest }: RouteOptions, content: string | undefined): RouteEntryInput {
  return { entryId, from, expectedVersion, homeVersion, to, section, template, content, options: pickEntryOptions(rest), place: pickPlaceOptions(rest) };
}

function emitRoute(result: RouteResult, ports: InboxHandlerPorts): void {
  const output = inboxOutput(ports);
  output.exit(result.state === "refused" || (result.state === "settled" && result.entries.some(({ outcome }) => outcome === "left")) ? 1 : 0);
  output.stdout(`${JSON.stringify(result)}\n`);
}

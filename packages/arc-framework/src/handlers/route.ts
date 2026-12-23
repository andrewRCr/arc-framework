/** CLI boundary for atomic entry routing and insertion. */
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import { pickEntryOptions, type EntryOptions } from "../lib/inbox/entry-options.js";
import { routeEntry, RouteResultSchema, type RouteEntryInput, type RouteResult } from "../lib/inbox/route.js";
import { openInboxRuntime, readInboxCommandInput, inboxOutput, type InboxHandlerPorts } from "./inbox-runtime.js";
/** Source/version are supplied for a move; insertion reads the entry from stdin; a template request reads nothing. */
export interface RouteOptions extends EntryOptions { from?: string; expectedVersion?: string; homeVersion?: string; to: string; section?: string; template?: boolean }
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

function routeInput(entryId: string | undefined, { from, expectedVersion, homeVersion, to, section, template, ...rest }: RouteOptions, content: string | undefined): RouteEntryInput {
  return { entryId, from, expectedVersion, homeVersion, to, section, template, content, options: pickEntryOptions(rest) };
}

function emitRoute(result: RouteResult, ports: InboxHandlerPorts): void {
  const output = inboxOutput(ports);
  output.exit(result.state === "refused" ? 1 : 0);
  output.stdout(`${JSON.stringify(result)}\n`);
}

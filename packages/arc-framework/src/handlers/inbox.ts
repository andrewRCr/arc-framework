/** CLI boundary for store-backed inbox listings. */
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import { InboxResultSchema, type InboxResult } from "../lib/inbox/types.js";
import { listInbox, refuseInboxListing } from "../lib/inbox/listing.js";
import { withProvenance } from "../lib/inbox/refusals.js";
import { openInboxRuntime, inboxOutput, type InboxHandlerPorts } from "./inbox-runtime.js";
/** Inbox listing options. */
export interface InboxOptions { target?: string; json?: boolean }
/** List one semantic inbox once the store capability flips.
 * @param list - Personal, project, or a work-item name.
 * @param options - Target filter and output mode.
 * @param interaction - Interaction policy.
 * @param ports - Optional service and output binding.
 */
export async function handleInbox(list: string, options: InboxOptions, interaction?: InteractionContext, ports: InboxHandlerPorts = {}): Promise<void> {
  const context = await openInboxRuntime({ name: "inbox", list, ...(options.target === undefined ? {} : { target: options.target }) },
    options.json === true, interaction, ports);
  if (context === null) return;
  const result = InboxResultSchema.parse(await finishInboxListing({ list, target: options.target }, context));
  const output = inboxOutput(ports);
  output.exit(result.state === "refused" ? 1 : 0);
  if (options.json) output.stdout(`${JSON.stringify(result)}\n`);
  else if (result.state === "refused") output.stderr(`Error [${result.code}]: ${result.reason} ${result.remedy.text}\n`);
  else output.stdout(result.entries.length ? `${result.entries.map((row) => `${row.id} ${row.version} ${row.title}${row.survivor === undefined ? "" : ` (survivor: ${row.survivor.home.list})`}`).join("\n")}\n${result.retriage?.text ?? ""}` : "No inbox entries.\n");
}

async function finishInboxListing(input: Parameters<typeof listInbox>[0],
  context: NonNullable<Awaited<ReturnType<typeof openInboxRuntime>>>): Promise<InboxResult> {
  const listed = await listInbox(input, context).then(result => ({ result }), (error: unknown) => ({ error }));
  const moved = await context.close?.().catch((error: unknown) => { throw "error" in listed ? listed.error : error; });
  if (moved) return refuseInboxListing(input.list, withProvenance(moved));
  if ("error" in listed) throw listed.error;
  return listed.result;
}

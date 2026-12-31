/** CLI boundary for store-backed inbox listings. */
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import { InboxResultSchema, type InboxContext, type InboxResult } from "../lib/inbox/types.js";
import { listInbox, refuseInboxListing } from "../lib/inbox/listing.js";
import { namesDirection } from "../lib/inbox/direction-name.js";
import { failure } from "../lib/inbox/refusals.js";
import { handleProjectInbox } from "./inbox-project.js";
import { finishInboxRead, openInboxRuntime, inboxOutput, type InboxHandlerPorts } from "./inbox-runtime.js";
import { malformedText } from "./inbox-text.js";
/** Inbox listing options. An area and a kind narrow the project inbox alone. */
export interface InboxOptions { target?: string; area?: string; kind?: string; json?: boolean }
/** List one semantic inbox once the store capability flips.
 * @param list - Personal, project, or a work-item name.
 * @param options - Filters and output mode.
 * @param interaction - Interaction policy.
 * @param ports - Optional service and output binding.
 */
export async function handleInbox(list: string, options: InboxOptions, interaction?: InteractionContext, ports: InboxHandlerPorts = {}): Promise<void> {
  // the plain listing refuses a target for any inbox but the personal one
  if (list === "project" && options.target === undefined) return handleProjectInbox(options, interaction, ports);
  const context = await openInboxRuntime({ name: "inbox", list, ...(options.target === undefined ? {} : { target: options.target }) },
    options.json === true, interaction, ports);
  if (context === null) return;
  const result = InboxResultSchema.parse(await finishInboxRead(context, () => readList(list, options, context), refusal => refuseInboxListing(list, refusal)));
  const output = inboxOutput(ports);
  output.exit(result.state === "refused" ? 1 : 0);
  if (options.json) output.stdout(`${JSON.stringify(result)}\n`);
  else if (result.state === "refused") output.stderr(`Error [${result.code}]: ${result.reason} ${result.remedy.text}\n`);
  else {
    output.stdout(listedText(result));
    if (result.malformed !== undefined) output.stderr(malformedText(result.malformed));
  }
}

async function readList(list: string, { target, area, kind }: InboxOptions, context: InboxContext): Promise<InboxResult> {
  if ((area !== undefined || kind !== undefined) && !namesDirection(list)) return refuseInboxListing(list, failure("invalid-input", "Only the project inbox is narrowed by area or kind.",
    "Use arc inbox project with --area <name>, --kind <kind>, or both.").refusal);
  return listInbox({ list, target }, context);
}

// set-aside entries keep a list from reading as empty; the warnings name them
function listedText(result: Exclude<InboxResult, { state: "refused" }>): string {
  if (result.entries.length) return `${result.entries.map((row) => `${row.id} ${row.version} ${row.title}${row.survivor === undefined ? "" : ` (survivor: ${row.survivor.home.list})`}`).join("\n")}\n${result.retriage?.text ?? ""}`;
  if (result.malformed === undefined) return "No inbox entries.\n";
  return result.retriage === undefined ? "" : `${result.retriage.text}\n`;
}

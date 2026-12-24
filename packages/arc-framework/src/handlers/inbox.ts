/** CLI boundary for store-backed inbox listings. */
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import { InboxResultSchema, type InboxResult } from "../lib/inbox/types.js";
import { listInbox, refuseInboxListing } from "../lib/inbox/listing.js";
import { ProjectInboxResultSchema, readProjectInbox, type ProjectInboxResult } from "../lib/inbox/project-inbox.js";
import { readReviewAfterDays } from "../lib/inbox/settings.js";
import type { InboxContext } from "../lib/inbox/types.js";
import { describeMalformedEntry, MALFORMED_ENTRY_REMEDY } from "../lib/store/kinds/entry-list.js";
import { finishInboxRead, openInboxRuntime, inboxOutput, type InboxHandlerPorts } from "./inbox-runtime.js";
/** Inbox listing options. */
export interface InboxOptions { target?: string; json?: boolean }
/** List one semantic inbox once the store capability flips, and the project's with what its view adds to each entry.
 * @param list - Personal, project, or a work-item name.
 * @param options - Target filter and output mode.
 * @param interaction - Interaction policy.
 * @param ports - Optional service and output binding.
 */
export async function handleInbox(list: string, options: InboxOptions, interaction?: InteractionContext, ports: InboxHandlerPorts = {}): Promise<void> {
  const context = await openInboxRuntime({ name: "inbox", list, ...(options.target === undefined ? {} : { target: options.target }) },
    options.json === true, interaction, ports);
  if (context === null) return;
  const result = await finishInboxRead<InboxResult | ProjectInboxResult>(context, () => readList(list, options.target, context), refusal => refuseInboxListing(list, refusal));
  const output = inboxOutput(ports);
  output.exit(result.state === "refused" ? 1 : 0);
  if (options.json) output.stdout(`${JSON.stringify(result)}\n`);
  else if (result.state === "refused") output.stderr(`Error [${result.code}]: ${result.reason} ${result.remedy.text}\n`);
  else {
    output.stdout(listedText(result));
    if ("warnings" in result && result.warnings !== undefined) output.stderr(result.warnings.map(({ code, reason }) => `Warning [${code}]: ${reason}\n`).join(""));
    if (result.malformed !== undefined) output.stderr(`${result.malformed.map((entry) => `Warning [record-malformed]: ${describeMalformedEntry(entry)}: ${entry.reason}`).join("\n")}\n${MALFORMED_ENTRY_REMEDY}\n`);
  }
}

async function readList(list: string, target: string | undefined, context: InboxContext): Promise<InboxResult | ProjectInboxResult> {
  // a target goes with the personal inbox alone, which the plain listing says
  if (list !== "project" || target !== undefined) return InboxResultSchema.parse(await listInbox({ list, target }, context));
  return ProjectInboxResultSchema.parse(await readProjectInbox({ reviewAfterDays: await readReviewAfterDays(context) }, context));
}

// set-aside entries keep a list from reading as empty; the warnings name them
function listedText(result: Exclude<InboxResult | ProjectInboxResult, { state: "refused" }>): string {
  const retriage = "retriage" in result ? result.retriage?.text : undefined;
  if (result.entries.length) return `${result.entries.map((row) => `${row.id} ${row.version} ${row.title}${row.survivor === undefined ? "" : ` (survivor: ${row.survivor.home.list})`}`).join("\n")}\n${retriage ?? ""}`;
  if (result.malformed === undefined) return "No inbox entries.\n";
  return retriage === undefined ? "" : `${retriage}\n`;
}

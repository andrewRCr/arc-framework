/** CLI boundary for the project inbox's view */
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import { refuseInboxListing } from "../lib/inbox/listing.js";
import { ProjectInboxResultSchema, readProjectInbox, type ProjectInboxFilter } from "../lib/inbox/project-inbox.js";
import { readAreas, readReviewAfterDays } from "../lib/inbox/settings.js";
import type { InboxContext, InboxWarning } from "../lib/inbox/types.js";
import { projectInboxText } from "./inbox-project-text.js";
import { finishInboxRead, inboxOutput, openInboxRuntime, type InboxHandlerPorts } from "./inbox-runtime.js";
import { malformedText, warningText } from "./inbox-text.js";

/**
 * print what is ready in the project inbox, what waits, what needs a person and what is set apart
 *
 * malformed entries, and what could not be read, go to standard error beside the view and leave the exit code at 0.
 * @param options - an area and a kind to narrow the view to, and the output mode
 * @param interaction - interaction policy
 * @param ports - optional store and output binding
 */
export async function handleProjectInbox({ area, kind, json }: ProjectInboxFilter & { json?: boolean }, interaction?: InteractionContext, ports: InboxHandlerPorts = {}): Promise<void> {
  const context = await openInboxRuntime({ name: "inbox", list: "project" }, json === true, interaction, ports);
  if (context === null) return;
  const result = ProjectInboxResultSchema.parse(await finishInboxRead(context,
    async () => readProjectInbox({ reviewAfterDays: await readReviewAfterDays(context), area, kind }, context), refusal => refuseInboxListing("project", refusal)));
  const output = inboxOutput(ports);
  output.exit(result.state === "refused" ? 1 : 0);
  if (json) { output.stdout(`${JSON.stringify(result)}\n`); return; }
  if (result.state === "refused") { output.stderr(`Error [${result.code}]: ${result.reason} ${result.remedy.text}\n`); return; }
  const { areas, warnings } = await listAreas(context);
  output.stdout(projectInboxText(result, { areas, area, kind }));
  output.stderr(`${warningText([...result.warnings ?? [], ...warnings])}${malformedText(result.malformed)}`);
}

/** a list of areas that cannot be read stops no view, which then groups entries as if there were none */
async function listAreas(context: InboxContext): Promise<{ areas: string[]; warnings: InboxWarning[] }> {
  const areas = await readAreas(context);
  if (areas.status === "ok") return { areas: areas.result, warnings: [] };
  const { code, condition, remedy } = areas.refusal;
  return { areas: [], warnings: [{ code, reason: `${condition} ${remedy.text}` }] };
}

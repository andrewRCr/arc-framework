/** CLI boundary for the project's order and a person's own */
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import { readNameCheck, refuseNameCheck, renderNameCheck, NameCheckResultSchema } from "../lib/direction/name-check.js";
import { confirmDirection, ConfirmResultSchema } from "../lib/direction/confirm.js";
import { renderWholeDirection } from "../lib/direction/render.js";
import { chooseDirection } from "../lib/direction/read-direction.js";
import { DirectionResultSchema, readDirectionResult, refuseDirection } from "../lib/direction/result.js";
import { describeNotUpdated } from "../lib/direction/own-change.js";
import { needsRepair, renderTidied, tidyDirections, TidyResultSchema } from "../lib/direction/tidy.js";
import { finishInboxRead, inboxOutput, openInboxRuntime, type InboxHandlerPorts } from "./inbox-runtime.js";
import { warningText } from "./inbox-text.js";

/**
 * print the whole order, with the IDs and versions that its changes take
 *
 * an order that nobody has written is said to be so and leaves the exit code at 0. one that cannot be read makes it 1.
 * @param options - whether to print the person's own order in place of the project's, and the output mode
 * @param interaction - interaction policy
 * @param ports - optional store, clock and output binding
 */
export async function handleDirection({ personal = false, json }: { personal?: boolean; json?: boolean }, interaction?: InteractionContext, ports: InboxHandlerPorts = {}): Promise<void> {
  const context = await openInboxRuntime({ name: "direction" }, json === true, interaction, ports);
  if (context === null) return;
  const { store, now, checkout, identity } = context, choice = chooseDirection(personal, identity);
  const read = () => choice.status === "refused" ? Promise.resolve(refuseDirection(choice.refusal)) : readDirectionResult(choice.result, { store, cwd: checkout.root, now: now() });
  const result = DirectionResultSchema.parse(await finishInboxRead(context, read, refuseDirection)), output = inboxOutput(ports);
  output.exit(result.state === "refused" ? 1 : 0);
  if (json) output.stdout(`${JSON.stringify(result)}\n`);
  else if (result.state === "refused") output.stderr(`Error [${result.code}]: ${result.reason} ${result.remedy.text}\n`);
  else output.stdout(`${renderWholeDirection(result.direction, personal ? "personal" : "project")}\n`);
}

/**
 * say what the records show about a name on a `Work` line, and the edit that repairs it in each entry
 *
 * an answer leaves the exit code at 0, whether or not it offers an edit. records that cannot be read make it 1.
 * @param name - the name as the line gives it
 * @param options - whether to look in the person's own order in place of the project's, and the output mode
 * @param interaction - interaction policy
 * @param ports - optional store and output binding
 */
export async function handleDirectionCheck(name: string, { personal = false, json }: { personal?: boolean; json?: boolean }, interaction?: InteractionContext, ports: InboxHandlerPorts = {}): Promise<void> {
  const context = await openInboxRuntime({ name: "direction check" }, json === true, interaction, ports);
  if (context === null) return;
  const choice = chooseDirection(personal, context.identity);
  const read = () => choice.status === "refused" ? Promise.resolve(refuseNameCheck(choice.refusal)) : readNameCheck(context.store, name, choice.result);
  const result = NameCheckResultSchema.parse(await finishInboxRead(context, read, refuseNameCheck)), output = inboxOutput(ports);
  output.exit(result.state === "refused" ? 1 : 0);
  if (json) output.stdout(`${JSON.stringify(result)}\n`);
  else if (result.state === "refused") output.stderr(`Error [${result.code}]: ${result.reason} ${result.remedy.text}\n`);
  else output.stdout(`${renderNameCheck(result, personal ? "personal" : "project")}\n`);
}

/**
 * record today as the day that a person stood behind the order that they were shown, the project's or their own
 *
 * a document that has changed since makes the exit code 1, as every other refusal does, and nothing is written.
 * @param options - whether it is the person's own order, the document's version as `arc direction` showed it, and the output mode
 * @param interaction - interaction policy
 * @param ports - optional store, clock and output binding
 */
export async function handleDirectionConfirm({ personal = false, expectedVersion, json }: { personal?: boolean; expectedVersion: string; json?: boolean }, interaction?: InteractionContext, ports: InboxHandlerPorts = {}): Promise<void> {
  const context = await openInboxRuntime({ name: "direction confirm" }, json === true, interaction, ports);
  if (context === null) return;
  const result = ConfirmResultSchema.parse(await confirmDirection({ document: personal ? "personal" : "project", expectedVersion }, context)), output = inboxOutput(ports);
  output.exit(result.state === "refused" ? 1 : 0);
  if (json) output.stdout(`${JSON.stringify(result)}\n`);
  else if (result.state === "refused") output.stderr(`Error [${result.code}]: ${result.reason} ${result.remedy.text}\n`);
  else {
    output.stdout(`${personal ? "Your own" : "The project's"} order is confirmed as of ${result.date}. The document is now at version ${result.version}.\n`);
    output.stderr(warningText(result.warnings));
  }
}

/**
 * take each entry whose work has all shipped out of the project's order and the person's own, and say why each other entry that
 * names work stays
 *
 * a document that was not updated goes to standard error, and makes the exit code 1 as an entry that could not go does.
 * @param options - the output mode
 * @param interaction - interaction policy
 * @param ports - optional store and output binding
 */
export async function handleDirectionTidy({ json }: { json?: boolean }, interaction?: InteractionContext, ports: InboxHandlerPorts = {}): Promise<void> {
  const context = await openInboxRuntime({ name: "direction tidy" }, json === true, interaction, ports);
  if (context === null) return;
  const result = TidyResultSchema.parse(await tidyDirections(context)), output = inboxOutput(ports);
  output.exit(result.state === "refused" || needsRepair(result) ? 1 : 0);
  if (json) { output.stdout(`${JSON.stringify(result)}\n`); return; }
  if (result.state === "refused") { output.stderr(`Error [${result.code}]: ${result.reason} ${result.remedy.text}\n`); return; }
  for (const document of result.documents) {
    if (document.state === "tidied") output.stdout(`${renderTidied(document)}\n`);
    else output.stderr(`Error [${document.code}]: ${describeNotUpdated(document)}\n`);
  }
  output.stderr(warningText(result.warnings));
}

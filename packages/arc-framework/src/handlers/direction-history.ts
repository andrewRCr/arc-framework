/** CLI boundary for the history of the project's order and of a person's own */
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import { readDirectionHistory, refuseHistory } from "../lib/direction/history.js";
import { DirectionHistoryResultSchema } from "../lib/direction/history-schema.js";
import { renderDirectionHistory } from "../lib/direction/history-text.js";
import { chooseDirection } from "../lib/direction/read-direction.js";
import { finishInboxRead, inboxOutput, openInboxRuntime, type InboxHandlerPorts } from "./inbox-runtime.js";

/**
 * print what changed in an order, newest first
 *
 * an order that nobody has written has no history and leaves the exit code at 0. a history that cannot be read, or an ID
 * that no version held, makes it 1.
 * @param id - the one item to follow, or undefined for the whole order
 * @param options - whether to follow the person's own order in place of the project's, and the output mode
 * @param interaction - interaction policy
 * @param ports - optional store, clock and output binding
 */
export async function handleDirectionHistory(id: string | undefined, { personal = false, json }: { personal?: boolean; json?: boolean }, interaction?: InteractionContext, ports: InboxHandlerPorts = {}): Promise<void> {
  const context = await openInboxRuntime({ name: "direction history" }, json === true, interaction, ports);
  if (context === null) return;
  const choice = chooseDirection(personal, context.identity);
  const read = () => choice.status === "refused" ? Promise.resolve(refuseHistory(choice.refusal)) : readDirectionHistory(context.store, { ...choice.result, id });
  const result = DirectionHistoryResultSchema.parse(await finishInboxRead(context, read, refuseHistory)), output = inboxOutput(ports);
  output.exit(result.state === "refused" ? 1 : 0);
  if (json) output.stdout(`${JSON.stringify(result)}\n`);
  else if (result.state === "refused") output.stderr(`Error [${result.code}]: ${result.reason} ${result.remedy.text}\n`);
  else output.stdout(`${renderDirectionHistory(result, personal ? "personal" : "project")}\n`);
}

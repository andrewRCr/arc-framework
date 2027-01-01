/** the file a command names for its request, read the same way for every command that takes one */
import { failure } from "../lib/inbox/refusals.js";
import type { InboxOutcome } from "../lib/inbox/types.js";
import { readInboxCommandInput, type InboxHandlerPorts } from "./inbox-runtime.js";

/** read the file a command names, or standard input for `-`
 * @param file - as the command line gives it
 * @param ports - optional input binding
 * @returns its text, or an `input-unavailable` refusal
 */
export async function readCommandFile(file: string, ports: InboxHandlerPorts): Promise<InboxOutcome<string>> {
  try { return { status: "ok", result: await readInboxCommandInput(file, ports) }; }
  catch (error) {
    return failure("input-unavailable", error instanceof Error ? error.message : String(error), "Name a readable file, or - for standard input, then retry.");
  }
}

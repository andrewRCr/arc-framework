/** render the explicit personal answer command */

import { runStorePersonal, type StorePersonalResult } from "../lib/store/personal-command.js";
import { renderStoreCommand, storeCommandDependencies, type StoreCommandDependencies } from "./store-output.js";

/** inspect or answer for the clone's current personal publication address */
export async function handleStorePersonal(choice: string | undefined, options: { to?: string },
  overrides: Partial<StoreCommandDependencies> = {}): Promise<StorePersonalResult> {
  const io = await storeCommandDependencies(overrides);
  const result = await runStorePersonal(io.ports, { choice, to: options.to });
  if (result.status === "ok") {
    const { identity, remote, address, answer } = result.result;
    const destination = remote === undefined ? "" : ` to ${remote} (${address})`;
    io.write(`Personal publication for ${identity}${destination}: ${answer}.\n`);
    io.setExitCode(0);
  } else renderStoreCommand(result, false, io);
  return result;
}

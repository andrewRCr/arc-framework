/** Capability selection and exact ID removal for the drain's inbox command. */
import { z } from "zod";
import { createStore, createDefaultStorePorts } from "../lib/store/index.js";
import { resolveIdentity } from "../lib/git/index.js";
import { createGitExec } from "../lib/io-context.js";
import { removeInboxEntry } from "../lib/inbox/removal.js";
import { inboxOutput, type InboxHandlerPorts } from "./inbox-runtime.js";
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import { UserInboxRemoveInputSchema, type UserInboxRemoveOptions } from "./user-inbox-remove-input.js";
import { inboxRemoveByIdStep } from "../lib/store/pre-flip-steps.js";
/** Remove an off-branch entry by its ID and exact version, or refuse the command on the in-repo backend.
 * @param opts - ID and entry version.
 * @param interaction - Invocation subprocess policy.
 * @param ports - Optional backend and output boundary.
 * @returns Whether this arm emitted the result.
 */
export async function handleStoreInboxRemove(opts: UserInboxRemoveOptions, interaction: InteractionContext | undefined, ports: InboxHandlerPorts): Promise<boolean> {
  const cwd = ports.cwd ?? process.cwd(), exec = createGitExec(interaction?.subprocess);
  const store = ports.store ?? createStore(createDefaultStorePorts({ checkoutRoot: cwd, exec }));
  if (!store.capabilities.stateOffBranch) return refuseInRepoRemoval(ports);
  const output = inboxOutput(ports);
  const parsed = UserInboxRemoveInputSchema.safeParse(opts);
  if (!parsed.success) {
    output.stderr(`${z.prettifyError(parsed.error)}\n`);
    output.stderr("Use arc user inbox-remove --id <id> --expected-version <version>; read arc inbox personal.\n"); output.exit(1); return true;
  }
  const identity = ports.identity ?? await resolveIdentity({ exec }) ?? "";
  const result = await removeInboxEntry({ list: "personal", ...parsed.data }, { store, identity, now: ports.now ?? (() => new Date()) });
  output.stdout(`${JSON.stringify(result)}\n`); output.exit(result.status === "ok" ? 0 : 1); return true;
}

function refuseInRepoRemoval(ports: InboxHandlerPorts): true {
  const output = inboxOutput(ports);
  output.stderr(`ID removal requires stateOffBranch. ${inboxRemoveByIdStep()}\n`); output.exit(1); return true;
}

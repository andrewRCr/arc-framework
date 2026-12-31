/** bind copy authority to the move's effective publication address */

import type { RefBackendContext } from "./context.js";
import { normalizePersonalAddress } from "../personal-answer.js";
import type { PersonalMoveAuthority } from "../personal-move.js";
import { displayRemoteAddress } from "../remote-address.js";
import { MigrationRefusal } from "./migrate-refusal.js";

/** a copy that awaits a personal publication answer or a fresh destination */
export class PersonalMoveRefusal extends MigrationRefusal {}

/** confirm a captured move and read its destination again after an interactive answer */
export async function confirmPersonalMove<T extends { destination: { pushUrl: string } }>(
  context: RefBackendContext, initial: T, capture: () => Promise<T>, authority: PersonalMoveAuthority | undefined): Promise<T> {
  if (authority?.publish === "publish") return initial;
  const address = normalizePersonalAddress(initial.destination.pushUrl, context.checkoutRoot);
  const shown = displayRemoteAddress(address);
  if (!await authority?.ask?.(shown)) {
    throw new PersonalMoveRefusal({ code: "personal-answer-required", class: "recoverable",
      condition: `Confirm copying published state for everyone to ${shown}.`,
      remedy: { text: "Confirm the copy interactively or run the same command with --personal publish." } });
  }
  await context.operationScope?.refresh();
  const fresh = await capture();
  if (normalizePersonalAddress(fresh.destination.pushUrl, context.checkoutRoot) !== address) {
    throw new PersonalMoveRefusal({ code: "personal-answer-required", class: "recoverable",
      condition: "The move's state push address changed while the question was open.",
      remedy: { text: "Run the same command again to confirm the current address." } });
  }
  return fresh;
}

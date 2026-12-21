/** the review cleanup dependency bound by terminal command handlers */
import type { GitExec } from "../git/exec.js";
import type { Store } from "./contract.js";
import type { OwnerIdentity } from "./identity.js";

/** run cleanup in the surviving checkout, returning any notice for the exact terminal owner */
export type TerminalReviewCleanup = (input: {
  store: Store; exec: GitExec; cwd: string; owner?: OwnerIdentity; projectId?: () => Promise<string>;
  lineageEnded?: boolean;
}) => Promise<string | undefined>;

/** isolate cleanup failure from an already completed terminal act */
export async function runTerminalReviewCleanup(clean: TerminalReviewCleanup | undefined,
  input: Parameters<TerminalReviewCleanup>[0]): Promise<string | undefined> {
  if (clean === undefined || !input.store.capabilities.stateOffBranch) return;
  try {
    return await clean(input);
  } catch {
    const owner = input.owner;
    if (owner?.type === "work-item" && owner.uid !== undefined) {
      return `Review cleanup could not finish for ${owner.name} (${owner.uid}). Its remaining clone-local review state was kept, blocks nothing and needs no action.`;
    }
  }
}

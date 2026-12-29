/** carry exact Errand retirement authority to clone-local review cleanup */
import type { GitExec } from "../git/exec.js";
import { sameOwner, type OwnerIdentity } from "../store/identity.js";
import type { ErrandRuntimeStorageOptions } from "../store/errand-runtime-transactions.js";
import { runTerminalReviewCleanup, type TerminalReviewCleanup } from "../store/terminal-review-cleanup.js";
import type { TerminalOperationOutcome } from "./terminal-result.js";

/** optional review dependency at the terminal runtime boundary */
export interface ErrandTerminalReviewOptions {
  readonly cleanReview?: TerminalReviewCleanup;
  readonly cleanupCwd?: string;
}

/** sweep only on success, with owner authority from retirement or an exact replay of the same act */
export async function cleanTerminalErrandReview(input: ErrandRuntimeStorageOptions & ErrandTerminalReviewOptions & {
  exec: GitExec; outcome: TerminalOperationOutcome; primary: string | null; retiredOwner?: OwnerIdentity;
  operation: "close" | "abandon";
}): Promise<string | undefined> {
  const { outcome, store, cleanReview } = input;
  const cwd = input.primary ?? input.cleanupCwd;
  if ((outcome.outcome !== "applied" && outcome.outcome !== "idempotent")
    || !store?.capabilities.stateOffBranch || cleanReview === undefined || cwd === undefined) return;
  const owner = input.retiredOwner ?? await readExactRetirement(input, input.operation).catch(() => undefined);
  return runTerminalReviewCleanup(cleanReview, { store, cwd, exec: input.exec, owner, projectId: input.projectId });
}

async function readExactRetirement(input: ErrandRuntimeStorageOptions, operation: "close" | "abandon"): Promise<OwnerIdentity | undefined> {
  const { store, selectedRecord: selected } = input;
  const owner = selected?.reference.owner;
  if (store === undefined || selected?.reference.kind !== "work-item/record" || selected.placement?.kind !== "completed"
    || owner?.type !== "work-item" || owner.uid === undefined || input.operand !== owner.uid) return;
  const current = await store.read({ reference: selected.reference });
  if (current.status !== "ok" || current.result.version !== selected.version || current.result.placement?.kind !== "completed"
    || current.result.conflicts.length > 0 || !sameOwner(owner, current.result.reference.owner)) return;
  const history = await store.history({ reference: selected.reference });
  if (history.status !== "ok") return;
  const basis = history.result.find(entry => entry.version === selected.version)?.provenance;
  if (basis !== undefined && "verb" in basis && basis.lifecycleAction === "retire"
    && (basis.verb === `errand-${operation}` || (operation === "close" && basis.verb === "errand"))) return owner;
}

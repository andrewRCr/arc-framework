/** Recoverable physical operations around one atomic lifecycle record batch. */
import { IncompleteWorktreePreparationError } from "./incomplete-worktree-preparation.js";
import { quoteShellArgument } from "../release/commit-message-retry.js";
import type { StoreResult, StoreRefusal } from "../store/refusal.js";
import type { BatchResult } from "../store/write.js";
import type { LifecycleGitStep, LifecycleGitContinuation, LifecycleRollbackRecovery } from "./store-transition-types.js";

/** Atomic write outcome, retaining physical recovery independently of record persistence. */
export type LifecycleWriteSequence =
  | { status: "written"; batch: BatchResult; continuation?: LifecycleGitContinuation }
  | { status: "refused"; refusal: StoreRefusal; rollbackFailure?: string; recovery?: LifecycleRollbackRecovery }
  | { status: "failed"; reason: string; recovery?: LifecycleRollbackRecovery };
type FailedPreparation = Extract<LifecycleWriteSequence, { status: "failed" }>;

/** Run supplied steps on the declared side, undoing preparation when persistence refuses.
 * @param input - The atomic write and the edge's physical ordering.
 * @returns The landed record result or the exact refusal and unfinished physical operation.
 */
export async function sequenceLifecycleWrite(input: {
  write: () => Promise<StoreResult<BatchResult>>;
  side: "none" | "before" | "after";
  steps: readonly LifecycleGitStep[];
}): Promise<LifecycleWriteSequence> {
  const prepared = input.side === "before" ? input.steps : [];
  const failed = await prepareLifecycleSteps(prepared);
  if (failed !== undefined) return failed;
  let result: StoreResult<BatchResult>;
  try { result = await input.write(); }
  catch (error) {
    return failedPreparation(error, prepared);
  }
  if (result.status === "refused") {
    const recovery = await rollback(prepared);
    return { ...result, ...(recovery === undefined ? {} : { recovery, rollbackFailure: describeRecovery(recovery) }) };
  }
  if (input.side === "after") return finishSteps(input.steps, result.result);
  return { status: "written", batch: result.result };
}

/** Run physical steps in order, undoing every step begun when one fails.
 * @param steps - Steps to run, each with its own inverse.
 * @returns The failure with any unfinished rollback, or `undefined` once every step has run.
 */
export async function prepareLifecycleSteps(steps: readonly LifecycleGitStep[]): Promise<FailedPreparation | undefined> {
  const begun: LifecycleGitStep[] = [];
  try {
    for (const step of steps) {
      begun.push(step);
      await step.run();
    }
    return undefined;
  } catch (error) {
    return failedPreparation(error, begun);
  }
}

async function failedPreparation(error: unknown, steps: readonly LifecycleGitStep[]): Promise<FailedPreparation> {
  const recovery = await rollback(steps, error instanceof IncompleteWorktreePreparationError ? error : undefined);
  return { status: "failed", reason: `${String(error)}${recovery === undefined ? "" : `; rollback failed: ${describeRecovery(recovery)}`}`,
    ...(recovery === undefined ? {} : { recovery }) };
}
async function rollback(steps: readonly LifecycleGitStep[], incomplete?: IncompleteWorktreePreparationError): Promise<LifecycleRollbackRecovery | undefined> {
  const failures: { step: string; reason: string }[] = [];
  const retries = new Map<string, readonly string[]>();
  if (incomplete !== undefined) {
    const step = steps.at(-1);
    failures.push({ step: step?.name ?? "checkout-preparation", reason: incomplete.recoveryReason });
    if (step !== undefined) retries.set(JSON.stringify(step.retryCommand), [...step.retryCommand]);
  }
  for (const step of [...steps].reverse()) {
    try { await step.rollback?.(); } catch (error) {
      failures.push({ step: step.name, reason: String(error) });
      retries.set(JSON.stringify(step.retryCommand), [...step.retryCommand]);
    }
  }
  return failures.length === 0 ? undefined : { kind: "rollback", failures,
    inspect: [["arc", "locus", "--json"], ["git", "worktree", "list", "--porcelain"]],
    repair: "Have the checkout owner inspect the stored design-unit state, checkout paths, branch, local edits, "
      + "and ownership claim. Preserve all work and changed marker generations. The owner must restore the "
      + "pre-operation checkout/branch/claim or finish the conflicting work before retrying.",
    retryAfterRepair: [...retries.values()] };
}
function describeRecovery(recovery: LifecycleRollbackRecovery): string {
  const command = (argv: readonly string[]): string => argv.map(quoteShellArgument).join(" ");
  return `${recovery.failures.map((failure) => `${failure.step}: ${failure.reason}`).join("; ")}\n`
    + `Physical rollback is incomplete. Inspect: ${recovery.inspect.map(command).join("; ")}\n`
    + `${recovery.repair}\nRetry only after the owner repairs the physical state: ${recovery.retryAfterRepair.map(command).join("; ")}`;
}

async function finishSteps(steps: readonly LifecycleGitStep[], batch: BatchResult): Promise<LifecycleWriteSequence> {
  for (const step of steps) {
    try { await step.run(); }
    catch (error) {
      return { status: "written", batch, continuation: {
        kind: "git-step", step: step.name, reason: String(error), argv: [...step.retryCommand],
      } };
    }
  }
  return { status: "written", batch };
}

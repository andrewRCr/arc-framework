/** the exact-generation close a landed Errand merge runs, through the close verb's own runtime */
import { readConfigSettings } from "../lib/config/status-reader.js";
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import { createUserIOContext } from "../lib/io-context.js";
import type { ConfirmedErrandLanding, ErrandMergeDependencies, ErrandMergeRequest } from "../scripts/integration/errand-merge.js";
import type { ReviewCheckoutReads } from "../scripts/review-gate/runtime/command-reads.js";
import { readRuntimeErrand } from "../lib/store/errand-runtime-transactions.js";
import { selectErrandTerminalSubject } from "./errand-terminal-store.js";

type CloseAnswer = Awaited<ReturnType<NonNullable<ErrandMergeDependencies["closeGeneration"]>>>;

/** read whether the approved claim has no live Errand left to close */
export async function readErrandGenerationClosed(reads: Pick<ReviewCheckoutReads, "exec" | "live">, identity: string,
  generation: ErrandMergeRequest["identity"], interaction?: InteractionContext): Promise<boolean> {
  const { execInput } = createUserIOContext(interaction?.subprocess);
  if (execInput === undefined) return false;
  const observed = await readRuntimeErrand({ store: reads.live }, { exec: reads.exec, execInput, identity },
    generation.slug, "origin", generation.claimId);
  return observed.kind === "idempotent" && observed.value === null;
}

/**
 * close the merged generation, confirming exactly it, from the checkout the merge ran in; it reads through the merge's
 * own store and Git executor, and takes the merge's confirmed landing as the host's truth
 */
export async function closeMergedErrandGeneration(reads: Pick<ReviewCheckoutReads, "exec" | "store">, cwd: string,
  identity: string, generation: ErrandMergeRequest["identity"], landed: ConfirmedErrandLanding,
  interaction?: InteractionContext): Promise<CloseAnswer> {
  const { settings } = await readConfigSettings(cwd);
  const io = { ...createUserIOContext(interaction?.subprocess), exec: reads.exec };
  if (io.execInput === undefined) return { outcome: "refused", detail: "The stdin Git boundary is unavailable." };
  const selected = await selectErrandTerminalSubject(reads.store, generation.slug, "errand-close");
  if (selected.kind === "stop") {
    // a finalized Errand no longer selects, so a replay after its close finds nothing left to close
    return selected.result.outcome === "refused" && selected.result.reason === "not-found" ? { outcome: "idempotent" }
      : { outcome: selected.result.outcome === "error" ? "error" : "refused", detail: selected.result.recommendedPromptText };
  }
  const { closeFullProtectionErrand } = await import("./errand.js");
  let notice: string | undefined;
  const closed = await closeFullProtectionErrand({ cwd, base: settings["branch.base"].trim(), identity, io, store: reads.store,
    execInput: io.execInput, operand: generation.slug, selected, confirmForeignGeneration: generation.generation,
    onNotice: text => { notice = text; }, landed: { repository: landed.target.repository, baseRef: landed.target.baseRef, headRef: landed.target.headRef,
      headSha: landed.target.headSha, mergeCommitSha: landed.mergeCommitSha } });
  if (closed.outcome === "applied" || closed.outcome === "idempotent") {
    return { outcome: closed.outcome, ...(notice === undefined ? {} : { notice }), ...(closed.finished === undefined ? {} : { finished: closed.finished }) };
  }
  return { outcome: closed.outcome, detail: closed.recommendedPromptText };
}

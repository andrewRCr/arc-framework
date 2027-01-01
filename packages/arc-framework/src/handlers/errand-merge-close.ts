/** the exact-generation close a landed Errand merge runs, through the close verb's own runtime */
import { tellRunEnd, type RunEndNews } from "../lib/autonomy/run-end.js";
import { readConfigSettings } from "../lib/config/status-reader.js";
import type { InteractionContext } from "../lib/command-input/interaction-context.js";
import type { ErrandTerminalResult } from "../lib/errand/terminal-result.js";
import { createUserIOContext } from "../lib/io-context.js";
import { MAX_LOCUS_OPAQUE_CHARS } from "../lib/locus/schema/limits.js";
import type { ConfirmedErrandLanding, ErrandMergeDependencies, ErrandMergeRequest, ErrandMergeResult } from "../scripts/integration/errand-merge.js";
import type { ReviewCheckoutReads, ReviewCommandReads } from "../scripts/review-gate/runtime/command-reads.js";
import { readRuntimeErrand } from "../lib/store/errand-runtime-transactions.js";
import { bindStoreSyncPort, type StoreSyncPort } from "../lib/store/operational-sync.js";
import { selectErrandTerminalSubject } from "./errand-terminal-store.js";

type CloseAnswer = Awaited<ReturnType<NonNullable<ErrandMergeDependencies["closeGeneration"]>>>;

/**
 * say what stopped a close, and what it had left for a person by then. an error's prompt reads the same for every cause,
 * so its own message names the cause, and only the prompt carries the notice already.
 */
export function closeStopDetail(result: ErrandTerminalResult, notice?: string): string {
  if (result.outcome !== "error") return result.recommendedPromptText;
  // a long error is cut so that the notice after it still fits the result
  return notice === undefined ? result.error.message : `${result.error.message.slice(0, 2_048)}\n${notice}`;
}

/** read whether the approved claim has no live Errand left to close */
export async function readErrandGenerationClosed(reads: Pick<ReviewCheckoutReads, "exec" | "live">, identity: string,
  generation: ErrandMergeRequest["identity"], interaction?: InteractionContext): Promise<boolean> {
  const { execInput } = createUserIOContext(interaction?.subprocess);
  if (execInput === undefined) return false;
  const observed = await readRuntimeErrand({ store: reads.live }, { exec: reads.exec, execInput, identity },
    generation.slug, "origin", generation.claimId);
  return observed.kind === "idempotent" && observed.value === null;
}

/** run a merge over the command's reads, keeping the landing it confirmed when only the reads' own end fails */
export async function keepErrandLanding(command: Pick<ReviewCommandReads, "run">,
  merge: () => Promise<ErrandMergeResult>): Promise<ErrandMergeResult> {
  let landed: ErrandMergeResult | undefined;
  try {
    return await command.run(async () => {
      const result = await merge();
      if (result.state === "merged") landed = result;
      return result;
    });
  } catch (error) {
    if (landed === undefined) throw error;
    return landed;
  }
}

/** pull with no capture open, so the next read takes the state as the pull leaves it instead of refusing one that changed */
function pullAfterLanding(reads: Pick<ReviewCheckoutReads, "live" | "withLiveReads">): StoreSyncPort {
  const live = bindStoreSyncPort(reads.live);
  return { ...live, pull: refs => reads.withLiveReads(() => live.pull(refs)) };
}

/**
 * close the merged generation, confirming exactly it, from the checkout the merge ran in. it reads through the merge's
 * own store and Git executor, and takes the merge's confirmed landing as the host's truth. another session's save cannot
 * undo that landing, so a save made since the merge began does not stop the close.
 */
export async function closeMergedErrandGeneration(reads: Pick<ReviewCheckoutReads, "exec" | "live" | "store" | "withLiveReads">, cwd: string,
  identity: string, generation: ErrandMergeRequest["identity"], landed: ConfirmedErrandLanding,
  interaction?: InteractionContext): Promise<CloseAnswer> {
  const { settings } = await readConfigSettings(cwd);
  const io = { ...createUserIOContext(interaction?.subprocess), exec: reads.exec };
  if (io.execInput === undefined) return { outcome: "refused", detail: "The stdin Git boundary is unavailable." };
  const selected = await selectErrandTerminalSubject(reads.store, generation.slug, "errand-close");
  if (selected.kind === "stop") {
    // a finalized Errand no longer selects, so a replay after its close finds nothing left to close
    return selected.result.outcome === "refused" && selected.result.reason === "not-found" ? { outcome: "idempotent" }
      : { outcome: selected.result.outcome === "error" ? "error" : "refused", detail: closeStopDetail(selected.result) };
  }
  const { closeFullProtectionErrand } = await import("./errand.js");
  let notice: string | undefined, news: RunEndNews | undefined;
  const closed = await closeFullProtectionErrand({ cwd, base: settings["branch.base"].trim(), identity, io, store: reads.store, sync: pullAfterLanding(reads),
    execInput: io.execInput, operand: generation.slug, selected, confirmForeignGeneration: generation.generation,
    onNotice: text => { notice = text; }, onRunEnd: told => { news = told; }, landed: { repository: landed.target.repository, baseRef: landed.target.baseRef, headRef: landed.target.headRef,
      headSha: landed.target.headSha, pullRequest: landed.target.pullRequest, mergeCommitSha: landed.mergeCommitSha } });
  if (closed.outcome === "applied" || closed.outcome === "idempotent") {
    if (news !== undefined) notice = tellRunEnd(notice ?? "", news, MAX_LOCUS_OPAQUE_CHARS);
    return { outcome: closed.outcome, ...(notice === undefined ? {} : { notice }), ...(closed.finished === undefined ? {} : { finished: closed.finished }) };
  }
  return { outcome: closed.outcome, detail: closeStopDetail(closed, notice) };
}

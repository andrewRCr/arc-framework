/** failed-open reports grounded in what provisioning and the return actually did */
import { SlugSchema } from "../kernel/index.js";
import { createErrandOperationResult, type ErrandOperationResult } from "./operation-result.js";
import type { CapturedOpenEntry, OpenClaimRollback } from "./open-rollback.js";

/** result of trying to undo a claim after provisioning fails */
export type OpenRollback = Exclude<OpenClaimRollback, { kind: "generation-mismatch" }>
  | { kind: "retained"; residue: string } | { kind: "failed"; message: string };

const RESTORE_AND_OPEN = "Fix the start problem and restore what failed, then open the same Errand again with";

/** tell the caller where a captured entry ended up and how to get the Errand running */
export function reportFailedOpenEntry(result: ErrandOperationResult, rollback: OpenRollback,
  slug: string, captured: CapturedOpenEntry | undefined, spawned: boolean): ErrandOperationResult {
  if ((result.outcome !== "error" && result.outcome !== "refused") || "condition" in result) return result;
  if (rollback.kind === "failed") return result;
  if (captured === undefined) return reportStandingClaim(result, rollback);
  const refused = result.outcome === "refused" ? `${result.recommendedPromptText} ` : "";
  const { entry, leftQueue } = captured;
  if (rollback.kind === "rolled-back") {
    if (!rollback.returned?.includes(entry.split(":")[1] ?? "")) return result;
    const next = leftQueue ? " It left the queue. Fix the start problem, then queue it again with arc errand queue set and start from the offer."
      : ` Fix the start problem, then retry \`arc errand open ${slug} --from-inbox ${entry}\`.`;
    return createErrandOperationResult({ ...result, entryRecovery: { entry, disposition: "returned", leftQueue },
      recommendedPromptText: `${refused}Entry ${entry} is back in its inbox.${next}` });
  }
  const errand = SlugSchema.parse(slug);
  const retained = `Errand ${errand} keeps entry ${entry}.`;
  if (rollback.kind === "retained") {
    const retry = `Open the same Errand again with \`arc errand open ${errand}${spawned ? " --isolate" : ""}\`.`;
    return createErrandOperationResult({ ...result, entryRecovery: { entry, errand, disposition: "retained", residue: rollback.residue },
      recommendedPromptText: `${refused}${retained} Fix the setup problem. ${retry}` });
  }
  if (rollback.kind === "undo-failed") {
    const condition = sentence(rollback.condition);
    return createErrandOperationResult({ ...result, entryRecovery: { entry, errand, disposition: "retained",
      returnRefusal: { reason: rollback.kind, condition } },
      recommendedPromptText: `The start could not be undone. ${condition} ${retained} ${RESTORE_AND_OPEN} \`arc errand open ${errand}\`.` });
  }
  const { code, condition, foundVersion } = rollback.refusal;
  return createErrandOperationResult({ ...result, entryRecovery: { entry, errand, disposition: "retained",
    returnRefusal: { reason: code, condition, foundVersion } },
    recommendedPromptText: `The entry could not go back. ${condition} ${retained} Fix the start problem first. Open the same Errand again with \`arc errand open ${errand}\`.` });
}

/** add to a failed start that took no entry why it could not be undone, when it could not, and what to do */
function reportStandingClaim(result: ErrandOperationResult, rollback: Exclude<OpenRollback, { kind: "failed" }>): ErrandOperationResult {
  if (result.outcome !== "error" || (rollback.kind !== "return-refused" && rollback.kind !== "undo-failed")) return result;
  const undo = rollback.kind === "return-refused" ? `${rollback.refusal.condition} ${rollback.refusal.remedy.text}`
    : `The start could not be undone. ${sentence(rollback.condition)} ${RESTORE_AND_OPEN} the options this start had.`;
  return { ...result, error: { ...result.error, message: `${result.error.message} ${undo}` } };
}

/** end a reason with a period, as one from Git or the store may not */
function sentence(reason: string): string {
  return /[.!?]$/u.test(reason.trim()) ? reason.trim() : `${reason.trim()}.`;
}

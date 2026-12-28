/** failed-open reports grounded in what provisioning and the return actually did */
import { SlugSchema } from "../kernel/index.js";
import { createErrandOperationResult, type ErrandOperationResult } from "./operation-result.js";
import type { CapturedOpenEntry, OpenClaimRollback } from "./open-rollback.js";

/** result of trying to undo a claim after provisioning fails */
export type OpenRollback = Exclude<OpenClaimRollback, { kind: "generation-mismatch" }>
  | { kind: "retained"; residue: string } | { kind: "failed"; message: string };

/** tell the caller where a captured entry ended up and how to get the Errand running */
export function reportFailedOpenEntry(result: ErrandOperationResult, rollback: OpenRollback,
  slug: string, captured: CapturedOpenEntry | undefined, spawned: boolean): ErrandOperationResult {
  if ((result.outcome !== "error" && result.outcome !== "refused") || "condition" in result) return result;
  if (rollback.kind === "failed") return result;
  if (captured === undefined) {
    if (rollback.kind !== "return-refused" || result.outcome !== "error") return result;
    const { condition, remedy } = rollback.refusal;
    return { ...result, error: { ...result.error, message: `${result.error.message} ${condition} ${remedy.text}` } };
  }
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
  const { code, condition, foundVersion } = rollback.refusal;
  return createErrandOperationResult({ ...result, entryRecovery: { entry, errand, disposition: "retained",
    returnRefusal: { reason: code, condition, foundVersion } },
    recommendedPromptText: `The entry could not go back. ${condition} ${retained} Fix the start problem first. Open the same Errand again with \`arc errand open ${errand}\`.` });
}

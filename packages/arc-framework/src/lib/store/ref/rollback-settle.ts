/** Decide whether saves are lost, and let go of the ones a person restored or set aside. */

import { updateRefTransaction } from "../../git/ref-transaction.js";
import { readRefTips } from "./batch-read.js";
import type { RefBackendContext } from "./context.js";
import { isUnavailableGraphFailure } from "./history-graph.js";
import { isStateRef } from "./state-refs.js";
import { KEPT_SAVES_ROOT } from "./rollback-refs.js";

/**
 * Whether any commit of the earlier tips is in none of the current ones, which may be refs that don't exist. A graph
 * Git can't read counts as a loss, since nothing shows that a ref still keeps those saves.
 */
export async function losesSaves(context: RefBackendContext, earlier: readonly string[], current: readonly string[]): Promise<boolean> {
  try {
    const stdout = await context.execInput(["rev-list", "--ignore-missing", "--max-count=1", "--stdin"],
      [...earlier, ...current.map((tip) => `^${tip}`), ""].join("\n"),
      { cwd: context.checkoutRoot, objectAccess: "local-only", diagnosticLocale: "stable" });
    return stdout.trim() !== "";
  } catch (error) {
    if (!await isUnavailableGraphFailure(context, error)) throw error;
    return true;
  }
}

/** Read every tip that keeps a save: state, retained history, and versions set aside. */
export async function readHoldingTips(context: RefBackendContext): Promise<string[]> {
  const tips = await readRefTips(context, { includeHistory: true, setAside: true });
  return [...tips].flatMap(([ref, tip]) => isStateRef(ref) || ref.startsWith(KEPT_SAVES_ROOT) ? [tip] : []);
}

/**
 * Drop the lost-saves refs whose saves some ref keeps again, and return the ones still lost.
 * @param pins - each lost-saves ref and the commit it holds
 */
export async function releaseSettledSaves(context: RefBackendContext, pins: ReadonlyMap<string, string>,
  holding: readonly string[]): Promise<Map<string, string>> {
  const lost = new Map<string, string>();
  for (const [ref, expected] of pins) {
    if (await losesSaves(context, [expected], holding)) lost.set(ref, expected);
    else await updateRefTransaction(context, [{ ref, delete: true, expected }], { cwd: context.checkoutRoot });
  }
  return lost;
}

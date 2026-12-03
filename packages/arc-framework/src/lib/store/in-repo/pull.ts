/** Report the in-repo store's pull configuration. */
import type { PullResult } from "../sync.js";
import type { InRepoContext } from "./context.js";

/** Check identity and remote configuration without fetching state.
 * @param context - Explicit identity and remote dependencies.
 * @returns Independent configuration states and an empty pull list.
 */
export async function pullInRepo(context: InRepoContext): Promise<PullResult> {
  const [identity, remote] = await Promise.all([context.ports.identity(), context.ports.remote()]);
  const states: PullResult["states"] = remote === null ? [{ status: "no-remote" }] : [];
  if (identity === null) states.push({ status: "no-identity", families: ["personal"],
    remedy: { text: "Set arc.identity, then pull again." } });
  return { states, pulls: [] };
}

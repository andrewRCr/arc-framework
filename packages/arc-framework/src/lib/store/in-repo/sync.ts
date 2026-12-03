/** Publish the in-repo store's transient identity refs. */
import { PushResultSchema, type PushResult } from "../sync.js";
import type { InRepoContext } from "./context.js";
import { transientPublish } from "./sync-outcomes.js";

/** Publish the work-item and claims families without pushing the checkout's branch.
 * @param context - Explicit backend dependencies.
 * @returns Configuration states and a transient publish outcome when configured.
 */
export async function pushInRepo(context: InRepoContext): Promise<PushResult> {
  const [identity, remote] = await Promise.all([context.ports.identity(), context.ports.remote()]);
  const states: PushResult["states"] = remote === null ? [{ status: "no-remote" }] : [];
  if (identity === null) {
    states.push({ status: "no-identity", families: ["work-item", "claims"], remedy: { text: "Set arc.identity, then sync again." } });
    return { states, pulls: [], publishes: [] };
  }
  if (remote === null) return { states, pulls: [], publishes: [] };
  const { reconcileErrandPush } = await import("../../errand/merge.js");
  const { exec, execInput, checkoutRoot } = context.ports;
  const transientStarted = context.ports.clock().getTime();
  const outcome = await reconcileErrandPush({
    identity,
    exec: (command, args, options) => exec(command, args, { cwd: checkoutRoot, ...options }),
    execInput: (args, content, options) => execInput(args, content, { cwd: checkoutRoot, ...options }),
  });
  const transient = transientPublish(outcome, elapsed(context, transientStarted));
  return PushResultSchema.parse({ states, pulls: [], publishes: [transient] });
}
function elapsed(context: InRepoContext, started: number): number { return Math.max(0, context.ports.clock().getTime() - started); }

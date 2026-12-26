/** remove captured folders that an ended command left behind, once nothing can still use them */
import { tmpdir } from "node:os";
import { isAdvisoryHolderAbandoned } from "../../advisory-lock.js";
import { NATIVE_LEASE_PROCESS } from "../../lease-process.js";
import { listLabelledCaptures, readCapturePlan, removeLabelledCapture, type CapturePlan, type LabelledCapture } from "./capture-labels.js";
import { isRunnerPlanSettled } from "./plan-status.js";

const CONCURRENT_QUESTIONS = 4;

/** the configured adapter command, where to run it, and when its command is ready to finish */
export interface CaptureSweepInput {
  readonly adapter: readonly string[];
  readonly cwd: string;
  readonly signal: AbortSignal;
}

/** temporary folder, owner liveness, adapter question and starting plan boundaries */
export interface CaptureSweepIO {
  readonly root: string;
  readonly isProcessAlive?: (pid: number) => boolean;
  readonly settled: typeof isRunnerPlanSettled;
  readonly random?: () => number;
}

/** a folder whose owner has ended; one without a plan never reached an adapter, or was already being removed */
interface AbandonedCapture { readonly directory: string; readonly plan: CapturePlan | undefined }

interface AbandonedPlan { readonly plan: CapturePlan; readonly directories: string[] }

/**
 * remove abandoned folders that no adapter can use, and those whose adapter reports their plan settled.
 *
 * only a folder whose owner is provably gone is considered. a plan is asked about only through the same adapter
 * command that ran it, since another one could call a plan it never saw settled. everything uncertain stays, and no
 * trouble here affects the caller's checks. an aborted signal ends open questions and starts no new removal.
 */
export async function sweepAbandonedCaptures(input: CaptureSweepInput,
  io: CaptureSweepIO = { root: tmpdir(), settled: isRunnerPlanSettled }): Promise<void> {
  const observer = { pid: NATIVE_LEASE_PROCESS.pid, processInstance: NATIVE_LEASE_PROCESS.processInstance,
    processScope: await NATIVE_LEASE_PROCESS.resolveProcessScope(),
    ...(io.isProcessAlive === undefined ? {} : { isProcessAlive: io.isProcessAlive }) };
  const captures = await listLabelledCaptures(io.root).catch((): LabelledCapture[] => []);
  const abandoned = await withPlans(captures.filter(capture => isAdvisoryHolderAbandoned(capture.owner, observer)));
  await removeAll(abandoned.filter(capture => capture.plan === undefined).map(capture => capture.directory), input.signal);
  const plans = fromRandomStart([...groupByPlan(abandoned, input.adapter)], io.random ?? Math.random);
  await Promise.all(Array.from({ length: CONCURRENT_QUESTIONS }, async () => {
    for (let next = plans.shift(); next !== undefined && !input.signal.aborted; next = plans.shift()) {
      const settled = await io.settled({ argv: next.plan.adapter, planId: next.plan.planId, cwd: input.cwd, signal: input.signal })
        .catch(() => false);
      if (settled) await removeAll(next.directories, input.signal);
    }
  }));
}

/** read the plans of folders whose owner has ended; a label that cannot be read proves nothing, so its folder stays */
async function withPlans(captures: readonly LabelledCapture[]): Promise<AbandonedCapture[]> {
  const read = await Promise.all(captures.map(async ({ directory }) => {
    try { return { directory, plan: await readCapturePlan(directory) }; }
    catch { return undefined; }
  }));
  return read.filter(capture => capture !== undefined);
}

/** a fixed order would let the same slow answers keep every later plan from being asked about */
function fromRandomStart<T>(items: readonly T[], random: () => number): T[] {
  const start = Math.floor(random() * items.length);
  return [...items.slice(start), ...items.slice(0, start)];
}

function groupByPlan(captures: readonly AbandonedCapture[], adapter: readonly string[]): Iterable<AbandonedPlan> {
  const plans = new Map<string, AbandonedPlan>();
  for (const { directory, plan } of captures) {
    if (plan === undefined || !sameCommand(plan.adapter, adapter)) continue;
    const known = plans.get(plan.planId);
    if (known === undefined) plans.set(plan.planId, { plan, directories: [directory] });
    else known.directories.push(directory);
  }
  return plans.values();
}

function sameCommand(first: readonly string[], second: readonly string[]): boolean {
  return first.length === second.length && first.every((argument, index) => argument === second[index]);
}

async function removeAll(directories: readonly string[], signal: AbortSignal): Promise<void> {
  for (const directory of directories) {
    if (signal.aborted) return;
    // a folder that cannot be removed keeps its labels, so a later command tries again
    await removeLabelledCapture(directory).catch(() => undefined);
  }
}

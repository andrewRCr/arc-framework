/** the run a grant gives an Errand, as one review command reads it: what it releases, and the pass ceiling it was given with */
import { readAutonomyRecords, readAutonomyStanding, type AutonomyStandingInput, type ReadAutonomyStanding } from "../../../lib/autonomy/read-standing.js";
import { everHadGrant } from "../../../lib/autonomy/run-log.js";
import { knownFacts } from "../../../lib/autonomy/standing.js";
import { resolveIdentity } from "../../../lib/git/identity.js";
import type { Store } from "../../../lib/store/contract.js";
import type { OwnerIdentity } from "../../../lib/store/identity.js";
import { StoreRefusalError } from "../../../lib/store/refusal-error.js";
import { resolveConfiguredLanePolicy } from "../policy/lane-policy-config.js";
import type { ReviewCheckoutReads, ReviewCommandReads } from "./command-reads.js";
import type { ReviewInvocationInput } from "./invocation.js";

/** a run as a command found it once. every check, cap and stamp of that command goes by this one reading */
export interface ReviewRun {
  readonly standing: ReadAutonomyStanding;
  /** what the standing was read from, for a check that reads it for itself. it gives the same two records again */
  readonly input: AutonomyStandingInput;
  /** where the command writes to the run's log */
  readonly store: Store;
}

const COMMAND_RUNS = new WeakMap<ReviewCheckoutReads, Map<string, Promise<ReviewRun>>>();

/**
 * read the grant of the change under review, once for each command. an Errand with no grant and no log costs that one read.
 * @returns the reading, or null where the change has no stored work item that could hold a grant
 */
export async function readReviewRun(input: ReviewInvocationInput): Promise<ReviewRun | null> {
  const { store, workItem: owner, reads } = input;
  if (store?.capabilities.stateOffBranch !== true || owner?.type !== "work-item") return null;
  if (reads === undefined) return loadRun({ ...input, store }, owner);
  const key = `${owner.name}/${owner.uid ?? ""}`, runs = COMMAND_RUNS.get(reads) ?? new Map<string, Promise<ReviewRun>>();
  COMMAND_RUNS.set(reads, runs);
  const held = runs.get(key) ?? loadRun({ ...input, store }, owner);
  runs.set(key, held);
  return held;
}

async function loadRun({ store, cwd, exec, reads }: ReviewInvocationInput & { store: Store }, owner: OwnerIdentity): Promise<ReviewRun> {
  const once = readOnce(store), read = await readAutonomyRecords(once, owner);
  if (read.status === "refused") throw new StoreRefusalError(read.refusal, true);
  // the clone's own ID matters only where a grant names one, so nothing looks for it otherwise
  const identity = read.result.records.grant.status !== "whole" ? null
    : await (reads?.identity() ?? resolveIdentity({ exec: (command, args, options) => exec(command, args, { ...options, cwd }) }));
  const input: AutonomyStandingInput = { store: once, owner, checkoutRoot: cwd, exec, identity };
  const standing = await readAutonomyStanding(input);
  if (standing.status === "refused") throw new StoreRefusalError(standing.refusal, true);
  return { standing: standing.result, input, store };
}

/** give the same answer to the same question for as long as a command runs, whatever lock it has come to hold since */
function readOnce(store: AutonomyStandingInput["store"]): AutonomyStandingInput["store"] {
  const { readMany } = store;
  return { read: once(input => store.read(input)), ...(readMany === undefined ? {} : { readMany: once(input => readMany(input)) }) };
}

function once<Input, Answer>(ask: (input: Input) => Promise<Answer>): (input: Input) => Promise<Answer> {
  const answers = new Map<string, Promise<Answer>>();
  return input => {
    const question = JSON.stringify(input), held = answers.get(question) ?? ask(input);
    answers.set(question, held);
    return held;
  };
}

/** the run whose grant releases an act here, as the command read it, or null where the command read none that does */
export async function readCommandRun(reads: ReviewCommandReads | undefined): Promise<ReviewRun & { readonly generation: string } | null> {
  const settled = await Promise.allSettled((reads?.opened() ?? []).flatMap(checkout => [...COMMAND_RUNS.get(checkout)?.values() ?? []]));
  for (const run of settled) {
    if (run.status === "fulfilled" && run.value.standing.release !== null) return { ...run.value, generation: run.value.standing.release.generation };
  }
  return null;
}

/**
 * the lane's sources and how many complete passes it may take. for an Errand with a grant that is the lower of what the
 * grant was given with and what the project has now, and every read of the ceiling for an Errand comes through here
 */
export async function readLanePolicy(input: ReviewInvocationInput, request: Parameters<typeof resolveConfiguredLanePolicy>[0]):
Promise<ReturnType<typeof resolveConfiguredLanePolicy>> {
  const policy = resolveConfiguredLanePolicy(request), run = await readReviewRun(input);
  return run === null ? policy : { ...policy, maxPasses: capPasses(policy.maxPasses, run) };
}

/** whether the Errand was ever handed over, so that each of its acts goes through a boundary, once its run has ended too */
export function wasHandedOver(run: ReviewRun | null): boolean {
  return run !== null && everHadGrant({ facts: knownFacts(run.standing.owed), standing: run.standing });
}

/** the lower of the project's ceiling and the one a standing grant was given with */
export function capPasses(ceiling: number, { standing }: ReviewRun): number {
  const { state, records: { grant } } = standing;
  return state === "none" || grant.status !== "whole" ? ceiling : Math.min(ceiling, grant.grant.passCeiling);
}

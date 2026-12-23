/**
 * the tree each host run at a published head exercised, as the checkpoint states it from the runs it already read.
 *
 * a pull-request run tests the merge of the head into the base it ran against. where the run's pull-request entry
 * names that base and the base is contained in the head, the merge's tree is the head's, so the run exercised the
 * head's tree; anything else leaves the tree unknown, with why. a landing report joins a local check's time to a run
 * by this tree. no host is read here, and Git is read only for a run whose entry names a base.
 *
 * @module
 */
import { z } from "zod";
import type { GitExec } from "../../lib/git/exec.js";
import { isGitProcessError } from "../../lib/git/process-error.js";
import { CanonicalDigestSchema } from "../../lib/kernel/schema/vocabulary.js";
import { landingMeasureIdentity } from "../../lib/landing-measure.js";
import type { RequiredCheck } from "../review-gate/checks-await.js";

const ObjectIdSchema = z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u);
const Id = z.number().int().positive();

export const HostRunTreeSchema = z.strictObject({
  runId: Id,
  workflowId: Id,
  attempt: Id,
  /** the required checks this run reported */
  checks: z.array(z.string().min(1)).min(1),
  baseSha: ObjectIdSchema.nullable(),
  tree: z.discriminatedUnion("state", [
    z.strictObject({ state: z.literal("head"), oid: ObjectIdSchema }),
    z.strictObject({ state: z.literal("unknown"), reason: z.string().trim().min(1) }),
  ]),
  identity: CanonicalDigestSchema,
});
export type HostRunTree = z.infer<typeof HostRunTreeSchema>;

type Witness = NonNullable<RequiredCheck["witness"]>;

/** the eligible runs, one per run and attempt, with the checks each reported */
function eligibleRuns(checks: readonly RequiredCheck[]): { witness: Witness; checks: string[] }[] {
  const runs = new Map<string, { witness: Witness; checks: string[] }>();
  for (const { name, witness } of checks) {
    if (witness === undefined) continue;
    const key = `${witness.runId}:${witness.attempt}`;
    const run = runs.get(key) ?? { witness, checks: [] };
    run.checks.push(name);
    runs.set(key, run);
  }
  return [...runs.values()];
}

async function holds(exec: GitExec, cwd: string, base: string, head: string): Promise<HostRunTree["tree"] | true> {
  try {
    await exec("git", ["merge-base", "--is-ancestor", base, head], { cwd, objectAccess: "local-only" });
    return true;
  } catch (error) {
    return isGitProcessError(error) && error.kind === "nonzero-exit" && error.exitCode === 1
      ? { state: "unknown", reason: `The base the run ran against, ${base}, is not contained in the head, so the merge it tested `
        + "is not the head's tree." }
      : { state: "unknown", reason: `The base the run ran against, ${base}, cannot be read from the local history.` };
  }
}

/**
 * state the tree each eligible host run exercised
 *
 * @param input - the checkpoint's Git binding, the published head, and the required checks with the runs that reported them
 */
export async function observeHostRunTrees(input: { exec: GitExec; cwd: string; headSha: string;
  checks: readonly RequiredCheck[] }): Promise<HostRunTree[]> {
  const { exec, cwd, headSha } = input;
  let headTree: Promise<HostRunTree["tree"]> | undefined;
  const readHeadTree = () => headTree ??= exec("git", ["rev-parse", "--verify", `${headSha}^{tree}`], { cwd, objectAccess: "local-only" })
    .then(({ stdout }) => ({ state: "head" as const, oid: stdout.trim() }),
      () => ({ state: "unknown" as const, reason: `The tree of the head ${headSha} cannot be read from the local history.` }));
  return Promise.all(eligibleRuns(input.checks).map(async ({ witness, checks }) => {
    const { runId, workflowId, attempt, baseSha } = witness;
    const tree: HostRunTree["tree"] = baseSha === undefined
      ? { state: "unknown", reason: "The run's pull-request entry names no base revision, so the merge it tested is not known." }
      : await holds(exec, cwd, baseSha, headSha).then(held => held === true ? readHeadTree() : held);
    return { runId, workflowId, attempt, checks, baseSha: baseSha ?? null, tree,
      identity: landingMeasureIdentity("host-run-tree", { repository: witness.repository.toLowerCase(),
        pullRequest: witness.pullRequest, headSha, runId, attempt }) };
  }));
}

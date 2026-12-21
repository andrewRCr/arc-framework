/** Bind a merge-gate invocation to the commit whose verification is being read. */
import { z } from "zod";
import type { RunDeclaredChecksResult } from "../../handlers/check/run.js";
import type { GitExec } from "../git/exec.js";
import { isGitObjectId } from "../git/object-id.js";

/** Repository and check-execution boundaries for a merge-gate observation. */
export interface HeadMergeGatePort {
  readHeadTree(head: string, observedTree?: string): Promise<string>;
  run(): Promise<RunDeclaredChecksResult>;
}

const ChecksSchema = z.array(z.strictObject({
  id: z.string(),
  outcome: z.enum(["passed", "reused", "skipped", "not selected"]),
}));

/** Evidence displayed by the command that requested the merge gate. */
export const HeadMergeGateEvidenceSchema = z.strictObject({
  state: z.enum(["passed", "none-declared"]),
  tree: z.string().refine(isGitObjectId),
  checks: ChecksSchema,
});

/** Evidence for a successful invocation at the approved commit's tree. */
export type HeadMergeGateEvidence = z.infer<typeof HeadMergeGateEvidenceSchema>;

/** Explain what needs repair before the same command can request the gate again. */
export class HeadMergeGateRefusal extends Error {
  constructor(readonly condition: string, readonly repair: string) {
    super(`${condition} ${repair}`);
    this.name = "HeadMergeGateRefusal";
  }
}

const CLEAN_AND_RERUN = "Commit the intended changes or clean the checkout, then run the merge gate again.";

/** Resolve the named tree only while the checkout is on its expected commit. */
export async function readCheckedOutHeadTree(exec: GitExec, cwd: string, head: string, observedTree?: string): Promise<string> {
  const options = { cwd, objectAccess: "local-only" as const };
  const actual = (await exec("git", ["rev-parse", "--verify", "HEAD"], options)).stdout.trim();
  if (actual !== head) {
    throw new HeadMergeGateRefusal("The checkout moved from the approved head.",
      "Return to the approved head or refresh review, then retry.");
  }
  return observedTree ?? (await exec("git", ["rev-parse", "--verify", `${head}^{tree}`], options)).stdout.trim();
}

/** Request the gate and confirm its reported tree and execution result. */
export async function observeHeadMergeGate(port: HeadMergeGatePort, head: string): Promise<HeadMergeGateEvidence> {
  const tree = await port.readHeadTree(head);
  const outcome = await port.run();
  await port.readHeadTree(head, tree);
  if (outcome.kind !== "result") {
    throw new HeadMergeGateRefusal(`The merge gate could not run. ${outcome.error.message}`, "Repair the reported condition and retry.");
  }
  if (outcome.result.tree !== tree || !isGitObjectId(tree)) {
    throw new HeadMergeGateRefusal("The merge gate did not check the approved head's tree.", CLEAN_AND_RERUN);
  }
  const checks = outcome.result.checks.map(({ id, outcome }) => ({ id, outcome }));
  if (outcome.exitCode !== 0 || !ChecksSchema.safeParse(checks).success) {
    const detail = checks.map(({ id, outcome }) => `${id}: ${outcome}`).join(", ");
    throw new HeadMergeGateRefusal(`The merge gate did not pass. ${detail}`, "Resolve the reported checks and retry.");
  }
  return HeadMergeGateEvidenceSchema.parse({ state: outcome.result.status === "none declared" ? "none-declared" : "passed",
    tree, checks });
}

/** Render the successful gate invocation for an operator. */
export function describeHeadMergeGate(evidence: HeadMergeGateEvidence): string {
  return evidence.state === "none-declared" ? `Merge gate has no checks declared for tree ${evidence.tree}.`
    : `Merge gate passed for tree ${evidence.tree}.`;
}

/**
 * Corrective guidance carried on every integration-spine refusal.
 *
 * A refusal states the invariant it failed and the one command that advances
 * from it. The spine verbs are idempotent, so for an invariant the operator
 * satisfies by hand — composing Completion Notes, explaining a lineage delta —
 * the corrective command is the re-attempt that observes the same resume point,
 * not a verb that pretends to author the missing work.
 *
 * @module
 */

import { z } from "zod";

/** One refusal's failed invariant and the single command that advances from it. */
export const SpineRemedySchema = z.strictObject({
  /** The invariant the refusal enforced, in the operator's terms. */
  invariant: z.string().min(1),
  /** Render-verbatim guidance naming the corrective command. */
  text: z.string().min(1),
  /** The corrective command as argv — executable without shell reconstruction. */
  argv: z.array(z.string().min(1)).min(1),
  /** Exact JSON standard input required by an argv ending in `-`. */
  stdin: z.json().optional(),
});
export type SpineRemedy = z.infer<typeof SpineRemedySchema>;

/** Quote one supplied corrective command argument for shell display. */
export function renderRemedyArgument(argument: string): string {
  if (/^[A-Za-z0-9_./:@+{}-]+$/u.test(argument)) return argument;
  return `'${argument.replaceAll("'", `'"'"'`)}'`;
}

/** the command line a named command runs, its carried stdin piped in */
export function commandLine(command: { readonly argv?: readonly string[]; readonly stdin?: unknown }): string {
  const argv = (command.argv ?? []).map(renderRemedyArgument).join(" ");
  if (command.stdin === undefined) return argv;
  // the carried JSON is always quoted, so no shell expansion can touch it
  const input = JSON.stringify(command.stdin).replaceAll("'", `'"'"'`);
  return `printf '%s\\n' '${input}' | ${argv}`;
}

/**
 * Compose a remedy from its invariant, corrective sentence, and argv.
 *
 * @param invariant - The invariant the refusal enforced.
 * @param correction - What the operator does before re-attempting, as a sentence fragment.
 * @param argv - The corrective command.
 * @returns The validated remedy.
 */
export function spineRemedy(
  invariant: string,
  correction: string,
  argv: readonly string[],
  stdin?: unknown,
): SpineRemedy {
  return SpineRemedySchema.parse({
    invariant,
    text: `${invariant} ${correction}${stdin === undefined ? "" : " with the carried stdin request"}: `
      + `\`${argv.map(renderRemedyArgument).join(" ")}\`.`,
    argv: [...argv],
    ...(stdin === undefined ? {} : { stdin }),
  });
}

/** The idempotent checkpoint re-attempt — the resume point for a hand-satisfied invariant. */
export function checkpointResumeArgv(workUnit: string): readonly string[] {
  return ["arc", "integrate", "checkpoint", workUnit];
}

/** The Candidate re-attestation verb. */
export function attestArgv(workUnit: string): readonly string[] {
  return ["arc", "attest", workUnit];
}

/** The convergence attestation bound to a fresh focused or full verification reference. */
export function attestConvergenceArgv(
  workUnit: string,
  scope: "focused" | "full",
  verificationEvidenceRef: string,
): readonly string[] {
  return [
    "arc", "attest", workUnit, "--scope", scope,
    "--verification-evidence-ref", verificationEvidenceRef, "--json",
  ];
}

/**
 * The deliberate re-rooting invocation.
 *
 * The escape from a delta no approved response explains: a bare re-attestation reads the same
 * unexplained delta and refuses again, so the corrective command has to be the one that establishes a
 * new lineage root over freshly verified content.
 */
export function attestNewRootArgv(workUnit: string): readonly string[] {
  return ["arc", "attest", workUnit, "--new-root"];
}

/** confirm the branch's base before joining histories that share no ancestor */
export function checkpointUnrelatedBaseRemedy(baseOid: string): SpineRemedy {
  return spineRemedy(
    "Base movement can be proved only between revisions with a common ancestor.",
    "Confirm the branch is on the base it belongs to, then give the two one common ancestor and re-run",
    ["git", "merge", "--allow-unrelated-histories", baseOid],
  );
}

/** configured merge-method validation against live host policy */

import { canonicalDigest } from "../../lib/kernel/canonical/canonical-json.js";
import { z } from "zod";
import { CanonicalDigestSchema } from "../../lib/kernel/schema/vocabulary.js";
import {
  SpineRemedySchema,
  spineRemedy,
  type SpineRemedy,
} from "../integration/spine-refusal.js";

export const MergeMethodSchema = z.enum(["merge", "rebase", "squash"]);
export type MergeMethod = z.infer<typeof MergeMethodSchema>;
export const MergeMethodStackPositionSchema = z.enum(["non-delivery", "intermediate", "top"]);
export type MergeMethodStackPosition = z.infer<typeof MergeMethodStackPositionSchema>;

/** read the repository's merge settings and, when named, the target branch's rules */
export interface MergeMethodPolicyPort {
  resolveRepository(): Promise<string>;
  readPolicy(repository: string, baseRef?: string): Promise<Record<MergeMethod, boolean> & { mergeQueue?: true }>;
}

/** compose the resolver command with its stack position and target branch */
export function mergeMethodResolveArgv(stackPosition: MergeMethodStackPosition, baseRef?: string): string[] {
  return [
    "arc", "review", "merge-method", "resolve",
    ...(stackPosition === "non-delivery" ? [] : ["--stack-position", stackPosition]),
    ...(baseRef === undefined ? [] : ["--base", baseRef]),
  ];
}

const MergeMethodResultBaseShape = {
  schemaVersion: z.literal(1),
  mode: z.literal("review-merge-method-resolve"),
  repository: z.string().trim().min(1).nullable(),
  stackPosition: MergeMethodStackPositionSchema,
};

export const MergeMethodResolveResultSchema = z.union([
  z.strictObject({
    ...MergeMethodResultBaseShape,
    state: z.literal("validated"),
    nextAction: z.literal("use-method"),
    method: MergeMethodSchema,
    allowedMethods: z.array(MergeMethodSchema),
    policyFingerprint: CanonicalDigestSchema,
  }),
  z.strictObject({
    ...MergeMethodResultBaseShape,
    state: z.literal("blocked"),
    nextAction: z.literal("stop"),
    reason: z.enum(["invalid-input", "method-disallowed", "policy-unreadable", "merge-queue"]),
    configuredMethod: MergeMethodSchema.nullable(),
    allowedMethods: z.array(MergeMethodSchema),
    policyFingerprint: CanonicalDigestSchema.optional(),
    detail: z.string().trim().min(1).optional(),
    remedy: SpineRemedySchema,
  }),
]);
export type MergeMethodResolveResult = z.infer<typeof MergeMethodResolveResultSchema>;

/**
 * resolve the configured merge method against current host policy and stack position
 *
 * @param configuredMethod - project merge strategy
 * @param port - repository and live host-policy boundary
 * @param expectedRepository - optional caller-pinned repository coordinates
 * @param stackPosition - delivery position that constrains the effective method
 * @returns a validated effective method with a position-bound policy fingerprint, or a closed refusal
 */
export async function resolveMergeMethod(
  configuredMethod: MergeMethod,
  port: MergeMethodPolicyPort,
  expectedRepository?: string,
  stackPosition: MergeMethodStackPosition = "non-delivery",
  baseRef?: string,
): Promise<MergeMethodResolveResult> {
  let repository: string | null = null;
  let policy: Awaited<ReturnType<MergeMethodPolicyPort["readPolicy"]>>;
  try {
    repository = expectedRepository ?? await port.resolveRepository();
    policy = await port.readPolicy(repository, baseRef);
  } catch (error) {
    return {
      schemaVersion: 1,
      mode: "review-merge-method-resolve",
      repository,
      stackPosition,
      state: "blocked",
      nextAction: "stop",
      reason: "policy-unreadable",
      configuredMethod,
      allowedMethods: [],
      detail: error instanceof Error ? error.message : String(error),
      remedy: mergeMethodRemedy(stackPosition, baseRef),
    };
  }
  const allowedMethods = MergeMethodSchema.options.filter((method) => policy[method]);
  const policyFingerprint = canonicalDigest({ repository, allowedMethods, stackPosition });
  if (policy.mergeQueue) {
    const invariant = "This branch merges through a queue.";
    const correction = "Add the pull request to the queue on GitHub and mark it ready first if it is a draft.";
    const close = "After it merges, ARC closes an Errand fully. For a design unit, resume its integration, which confirms the merge.";
    return {
      schemaVersion: 1,
      mode: "review-merge-method-resolve",
      repository,
      stackPosition,
      state: "blocked",
      nextAction: "stop",
      reason: "merge-queue",
      configuredMethod,
      allowedMethods,
      policyFingerprint,
      detail: `${invariant} ${correction} ${close}`,
      remedy: spineRemedy(invariant, `${correction} ${close} To check the policy again, re-run`,
        mergeMethodResolveArgv(stackPosition, baseRef)),
    };
  }
  const method = stackPosition === "intermediate" ? "merge" : configuredMethod;
  if (!allowedMethods.includes(method)) {
    return {
      schemaVersion: 1,
      mode: "review-merge-method-resolve",
      repository,
      stackPosition,
      state: "blocked",
      nextAction: "stop",
      reason: "method-disallowed",
      configuredMethod,
      allowedMethods,
      policyFingerprint,
      ...(stackPosition === "intermediate"
        ? { detail: "Intermediate stack members require merge commits." }
        : {}),
      remedy: mergeMethodRemedy(stackPosition, baseRef),
    };
  }
  return {
    schemaVersion: 1,
    mode: "review-merge-method-resolve",
    repository,
    stackPosition,
    state: "validated",
    nextAction: "use-method",
    method,
    allowedMethods,
    policyFingerprint,
  };
}

function mergeMethodRemedy(stackPosition: MergeMethodStackPosition, baseRef?: string): SpineRemedy {
  return spineRemedy(
    baseRef === undefined ? "The configured merge method must match readable repository policy."
      : "The configured merge method must match readable repository policy and branch rules.",
    baseRef === undefined ? "Align merge.strategy with repository policy, then re-run"
      : "Check the branch rules and align merge.strategy with the allowed methods, then re-run",
    mergeMethodResolveArgv(stackPosition, baseRef),
  );
}

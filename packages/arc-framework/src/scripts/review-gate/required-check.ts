/** one required check, and the pull request head it was read at */

import { z } from "zod";
import { GitObjectIdSchema } from "./core/gate-contract-v2-schema.js";

/** the pull request head whose checks are read */
export const RequiredChecksObservationInputSchema = z.strictObject({
  repository: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/u),
  pullRequest: z.number().int().positive(),
  headSha: GitObjectIdSchema,
});
/** the pull request head whose checks are read */
export type RequiredChecksObservationInput = z.infer<typeof RequiredChecksObservationInputSchema>;

const PullRequestRunWitnessSchema = RequiredChecksObservationInputSchema.extend({
  event: z.literal("pull_request"),
  runId: z.number().int().positive(),
  workflowId: z.number().int().positive(),
  attempt: z.number().int().positive(),
  /** the base revision the run's pull-request entry names, where the host names one */
  baseSha: GitObjectIdSchema.optional(),
});

/** one check's name and state, with the pull request's own run that reported it */
export const RequiredCheckSchema = z.strictObject({
  name: z.string().trim().min(1),
  state: z.enum(["pending", "green", "failed"]),
  witness: PullRequestRunWitnessSchema.optional(),
});
/** one check's name and state, with the pull request's own run that reported it */
export type RequiredCheck = z.infer<typeof RequiredCheckSchema>;

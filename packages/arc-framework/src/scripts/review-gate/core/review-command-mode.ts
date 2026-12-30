/** Public command identities shared by review result and error envelopes. */

import { z } from "zod";

export const ReviewCommandModeSchema = z.enum([
  "review-readiness",
  "review-lane-read",
  "review-adversarial-record",
  "review-resolve",
  "review-chunking-resolve",
  "review-launch",
  "review-stop",
  "review-local-prepare",
  "review-local-attest",
  "review-local-cancel",
  "review-respond",
  "review-report",
  "review-reduce",
  "review-local-resume",
  "review-hosted-request",
  "review-hosted-await",
  "review-hosted-settle",
  "review-hosted-dismiss",
  "review-terminus-accept",
  "review-pre-publication",
]);
export type ReviewCommandMode = z.infer<typeof ReviewCommandModeSchema>;

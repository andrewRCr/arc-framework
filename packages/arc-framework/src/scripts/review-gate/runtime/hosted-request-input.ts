/** caller-supplied launch inputs for the hosted request command */
import { z } from "zod";
import { ReviewLaunchRequestSchema } from "../core/review-launch-command-schema.js";
import { HostedRequestActionSchema, type HostedRequestEnvelope } from "../hosted/request.js";

export const HostedRequestInputSchema = HostedRequestActionSchema.safeExtend({
  launch: ReviewLaunchRequestSchema.optional(),
  launchId: z.uuid().optional(),
}).superRefine((request, context) => {
  if (request.launch === undefined && request.launchId === undefined) return;
  if (request.vehicle?.kind === "delivery-member") {
    context.addIssue({ code: "custom", path: ["launch"], message: "A delivery-member review uses its own admission." });
  }
  if (request.launch !== undefined && request.launchId !== undefined) {
    context.addIssue({ code: "custom", path: ["launchId"], message: "Supply the input for a fresh launch or the ID of the exact launch to resume." });
  }
});

export type HostedLaunchInput = Pick<z.infer<typeof HostedRequestInputSchema>, "launch" | "launchId">;

/** a hosted request as its command takes it on stdin, with any launch it records */
export type HostedRequestCommandInput = HostedRequestEnvelope & HostedLaunchInput;
export const HostedRequestCommandInputSchema: z.ZodType<HostedRequestCommandInput> = HostedRequestInputSchema;

/** the public operands and options for Errand link */
import { z } from "zod";
import { InboxRowSchema } from "../inbox/types.js";
import { SlugSchema } from "../kernel/index.js";

/** options for the `arc errand link` subcommand */
export interface ErrandLinkOptions {
  /** qualified ID of the inbox entry to associate with this Errand */
  fromInbox?: string;
  /** require the entry version the caller saw */
  expectedVersion?: string;
  /** emit the producer-validated mutation result without human decoration */
  json?: boolean;
}

/** validated input for linking an Errand to an inbox entry */
export const ErrandLinkInputSchema = z.object({
  slug: SlugSchema,
  fromInbox: z.string({ error: "Provide --from-inbox <entry>." }).min(1),
  expectedVersion: InboxRowSchema.shape.version.optional(),
  json: z.boolean().optional(),
}).strict();

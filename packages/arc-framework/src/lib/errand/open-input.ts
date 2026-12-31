/** input contract for the ordinary Errand opener */
import { z } from "zod";
import { SlugSchema } from "../kernel/index.js";
import { ERRAND_BRANCH_TYPES } from "./branch-type.js";
import type { EntryRefusal } from "../inbox/left-entry.js";
import { InboxRowSchema } from "../inbox/types.js";

/** options for the Errand opener */
export interface ErrandOpenOptions {
  type?: string;
  intent?: string;
  json?: boolean;
  fromInbox?: string;
  expectedVersion?: string;
  fromOffer?: boolean;
  isolate?: boolean;
}

/** validated input for opening an Errand */
export const ErrandOpenInputSchema = z.object({
  slug: SlugSchema,
  fromInbox: z.string().min(1).optional(),
  expectedVersion: InboxRowSchema.shape.version.optional(),
  fromOffer: z.boolean().optional(),
  type: z.enum(ERRAND_BRANCH_TYPES).optional(),
  intent: z.string().min(1).optional(),
  json: z.boolean().optional(),
  isolate: z.boolean().optional(),
}).strict();

/** explain inconsistent combinations of the entry and offer options */
export function errandOfferInputRefusal(input: z.infer<typeof ErrandOpenInputSchema>): EntryRefusal | null {
  if (input.fromOffer && (input.fromInbox === undefined || input.expectedVersion === undefined)) {
    return { code: "invalid-input", condition: "Supply both --from-inbox and --expected-version with --from-offer.",
      remedy: { text: "Read arc errand next --json for the current entry and version." } };
  }
  return input.expectedVersion !== undefined && input.fromInbox === undefined
    ? { code: "invalid-input", condition: "Supply --from-inbox with --expected-version.",
      remedy: { text: "Read arc inbox personal or arc inbox project for the entry and version." } } : null;
}

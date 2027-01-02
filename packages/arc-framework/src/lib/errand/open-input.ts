/** input contract for the ordinary Errand opener */
import { z } from "zod";
import { SlugSchema } from "../kernel/index.js";
import { ERRAND_BRANCH_TYPES } from "./branch-type.js";
import type { EntryRefusal } from "../inbox/left-entry.js";
import { InboxRowSchema } from "../inbox/types.js";
import { quoteShellArgument } from "../release/commit-message-retry.js";

/** options for the Errand opener */
export interface ErrandOpenOptions {
  type?: string;
  intent?: string;
  json?: boolean;
  fromInbox?: string;
  expectedVersion?: string;
  fromOffer?: boolean;
  onApproval?: boolean;
  isolate?: boolean;
}

/** validated input for opening an Errand */
export const ErrandOpenInputSchema = z.object({
  slug: SlugSchema,
  fromInbox: z.string().min(1).optional(),
  expectedVersion: InboxRowSchema.shape.version.optional(),
  fromOffer: z.boolean().optional(),
  onApproval: z.boolean().optional(),
  type: z.enum(ERRAND_BRANCH_TYPES).optional(),
  intent: z.string().min(1).optional(),
  json: z.boolean().optional(),
  isolate: z.boolean().optional(),
}).strict();

/** an open as its command line asked for it */
export type ErrandOpenInput = z.infer<typeof ErrandOpenInputSchema>;

/** write the command that makes an open again, with each option it had */
export function formatErrandOpenCommand({ slug, type, intent, fromInbox, expectedVersion, fromOffer, onApproval, isolate, json }: ErrandOpenInput): string {
  const valued = [["--type", type], ["--intent", intent], ["--from-inbox", fromInbox], ["--expected-version", expectedVersion]] as const;
  const marks = [["--from-offer", fromOffer], ["--on-approval", onApproval], ["--isolate", isolate], ["--json", json]] as const;
  return ["arc", "errand", "open", slug, ...valued.flatMap(([option, value]) => value === undefined ? [] : [option, value]), ...marks.flatMap(([option, given]) => given ? [option] : [])]
    .map(word => /^[A-Za-z0-9_./:@+-]+$/u.test(word) ? word : quoteShellArgument(word)).join(" ");
}

/** explain inconsistent combinations of the entry and offer options */
export function errandOfferInputRefusal(input: ErrandOpenInput): EntryRefusal | null {
  if (input.onApproval && (!input.fromOffer || input.fromInbox === undefined || input.expectedVersion === undefined)) {
    return { code: "invalid-input", condition: "Supply --from-inbox, --expected-version and --from-offer with --on-approval.",
      remedy: { text: "Run the command that arc errand next --json gives for an entry with an approval. Without one, ask the person, and leave --on-approval out." } };
  }
  if (input.fromOffer && (input.fromInbox === undefined || input.expectedVersion === undefined)) {
    return { code: "invalid-input", condition: "Supply both --from-inbox and --expected-version with --from-offer.",
      remedy: { text: "Read arc errand next --json for the current entry and version." } };
  }
  return input.expectedVersion !== undefined && input.fromInbox === undefined
    ? { code: "invalid-input", condition: "Supply --from-inbox with --expected-version.",
      remedy: { text: "Read arc inbox personal or arc inbox project for the entry and version." } } : null;
}

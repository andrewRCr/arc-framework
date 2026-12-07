/** Input validation for exact personal inbox removal.
 * @module
 */

import { z } from "zod";
import { InboxRemovalIdSchema, InboxRemovalVersionSchema } from "../lib/inbox/removal.js";

/** Options for the `arc user inbox-remove` subcommand. */
export interface UserInboxRemoveOptions {
  id?: string;
  expectedVersion?: string;
}

/** Exact entry ID and version observed in the personal inbox. */
export const UserInboxRemoveInputSchema = z.object({
  id: InboxRemovalIdSchema,
  expectedVersion: InboxRemovalVersionSchema,
}).strict();

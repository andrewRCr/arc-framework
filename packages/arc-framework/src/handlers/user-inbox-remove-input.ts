/** Input validation for exact personal inbox removal.
 * @module
 */

import { z } from "zod";

/** Options for the `arc user inbox-remove` subcommand. */
export interface UserInboxRemoveOptions {
  id?: string;
  expectedVersion?: string;
}

/** Exact entry ID and version observed in the personal inbox. */
export const UserInboxRemoveInputSchema = z.object({
  id: z.string({ error: "Provide --id <id>." }).regex(/^[0-9a-f]{8}$/u),
  expectedVersion: z.string({ error: "Provide --expected-version <version>." }).regex(/^v1:[0-9a-f]{16}$/u),
}).strict();

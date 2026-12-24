/** public schemas for listing, routing, and versioned queue requests */
import type { KernelRegistry } from "../kernel/index.js";
import { EntryEditRequestSchema, EntryEditResultSchema } from "./edit.js";
import { InboxResultSchema } from "./types.js";
import { ProjectInboxResultSchema } from "./project-inbox.js";
import { ProjectReviewResultSchema } from "./project-review.js";
import { InboxTriageResultSchema } from "./triage.js";
import { RouteResultSchema } from "./route.js";
import { RouteRequestSchema } from "./route-request.js";
import { EntrySplitResultSchema } from "./split.js";
import { EntryRemoveRequestSchema, EntryRemoveResultSchema } from "./remove.js";
import { ErrandQueueResultSchema, ErrandQueueSetRequestSchema } from "./queue.js";
/** register the exact producer-owned result and request contracts
 * @param registry - caller-owned schema registry
 * @returns registry extended with the entry-routing command schemas
 */
export function registerInboxSchemas(registry: KernelRegistry): KernelRegistry {
  registry.register(InboxResultSchema, { id: "inbox-result", version: 1, migrationPosture: "strict-current" });
  registry.register(ProjectInboxResultSchema, { id: "project-inbox-result", version: 1, migrationPosture: "strict-current" });
  registry.register(ProjectReviewResultSchema, { id: "inbox-review-result", version: 1, migrationPosture: "strict-current" });
  registry.register(InboxTriageResultSchema, { id: "inbox-triage-result", version: 1, migrationPosture: "strict-current" });
  registry.register(RouteResultSchema, { id: "route-result", version: 1, migrationPosture: "strict-current" });
  registry.register(RouteRequestSchema, { id: "route-request", version: 1, migrationPosture: "strict-current", authored: "request" });
  registry.register(ErrandQueueResultSchema, { id: "errand-queue-result", version: 1, migrationPosture: "strict-current" });
  registry.register(ErrandQueueSetRequestSchema, { id: "errand-queue-set-request", version: 1, migrationPosture: "strict-current", authored: "request" });
  registry.register(EntryEditResultSchema, { id: "entry-edit-result", version: 1, migrationPosture: "strict-current" });
  registry.register(EntryEditRequestSchema, { id: "entry-edit-request", version: 1, migrationPosture: "strict-current", authored: "request" });
  registry.register(EntrySplitResultSchema, { id: "entry-split-result", version: 1, migrationPosture: "strict-current" });
  registry.register(EntryRemoveResultSchema, { id: "entry-remove-result", version: 1, migrationPosture: "strict-current" });
  registry.register(EntryRemoveRequestSchema, { id: "entry-remove-request", version: 1, migrationPosture: "strict-current", authored: "request" });
  return registry;
}

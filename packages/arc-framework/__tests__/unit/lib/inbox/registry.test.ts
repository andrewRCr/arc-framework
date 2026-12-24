/** Public command schemas are discoverable from the production composition. */
import { expect, it } from "vitest";
import { createProductionSchemaRegistry } from "../../../../src/production-schema-registry.js";
import { InboxResultSchema } from "../../../../src/lib/inbox/types.js";
import { ProjectInboxResultSchema } from "../../../../src/lib/inbox/project-inbox.js";
import { ProjectReviewResultSchema } from "../../../../src/lib/inbox/project-review.js";
import { InboxTriageResultSchema } from "../../../../src/lib/inbox/triage.js";
import { RouteResultSchema } from "../../../../src/lib/inbox/route.js";
import { RouteRequestSchema } from "../../../../src/lib/inbox/route-request.js";
import { EntryEditRequestSchema, EntryEditResultSchema } from "../../../../src/lib/inbox/edit.js";
import { EntryRemoveRequestSchema, EntryRemoveResultSchema } from "../../../../src/lib/inbox/remove.js";
import { EntrySplitResultSchema } from "../../../../src/lib/inbox/split.js";
import { ErrandQueueResultSchema, ErrandQueueSetRequestSchema } from "../../../../src/lib/inbox/queue.js";

it("publishes the exact listing, routing, editing, removal and queue contracts", () => {
  const registry = createProductionSchemaRegistry();
  expect(registry.get("inbox-result")).toBe(InboxResultSchema);
  expect(registry.get("project-inbox-result")).toBe(ProjectInboxResultSchema);
  expect(registry.get("inbox-review-result")).toBe(ProjectReviewResultSchema);
  expect(registry.get("inbox-triage-result")).toBe(InboxTriageResultSchema);
  expect(registry.get("route-result")).toBe(RouteResultSchema);
  expect(registry.get("route-request")).toBe(RouteRequestSchema);
  expect(registry.get("entry-edit-request")).toBe(EntryEditRequestSchema);
  expect(registry.get("entry-edit-result")).toBe(EntryEditResultSchema);
  expect(registry.get("entry-split-result")).toBe(EntrySplitResultSchema);
  expect(registry.get("entry-remove-request")).toBe(EntryRemoveRequestSchema);
  expect(registry.get("entry-remove-result")).toBe(EntryRemoveResultSchema);
  expect(registry.get("errand-queue-result")).toBe(ErrandQueueResultSchema);
  expect(registry.get("errand-queue-set-request")).toBe(ErrandQueueSetRequestSchema);
});

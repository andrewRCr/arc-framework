/** Production schema-registry composition shared by public emitters and contract verification. */

import { registerAutonomyBoundarySchemas } from "./lib/autonomy/boundary-request.js";
import { registerAutonomyNoteSchemas } from "./lib/autonomy/note-request.js";
import { registerInboxSchemas } from "./lib/inbox/registry.js";
import { registerEntryRemovalsSchema } from "./lib/inbox/past-removals.js";
import { registerCheckDeclarationSchemas } from "./lib/checks/declaration.js";
import { registerDeliveryAuthoringSchemas } from "./lib/delivery/design-inventory.js";
import { registerDeliveryDomainSchemas } from "./lib/delivery/schema.js";
import { createKernelRegistry, type KernelRegistry } from "./lib/kernel/index.js";
import { registerCutMapSchemas } from "./lib/decompose/cut-map-schema.js";
import { registerSchemaCommandSchemas } from "./lib/schema-command/envelope.js";
import { registerSessionEnvelopeSchemas } from "./lib/session-envelope/registry.js";
import { registerReviewDomainSchemas } from "./scripts/review-gate/core/register-review-schemas.js";
import { registerHandoffWriteSchemas } from "./lib/handoff/write-schema.js";
import { registerReviewRootRepairSchemas } from "./lib/store/review-root-repair-schema.js";
import { registerInstallClaimsSchemas } from "./lib/template/claims-schema.js";

/**
 * Compose every schema family served by the production CLI.
 *
 * @returns A fresh registry containing the complete production schema surface.
 */
export function createProductionSchemaRegistry(): KernelRegistry {
  const registry = registerCheckDeclarationSchemas(registerSchemaCommandSchemas(registerCutMapSchemas(registerSessionEnvelopeSchemas(registerDeliveryAuthoringSchemas(
    registerDeliveryDomainSchemas(registerReviewDomainSchemas(createKernelRegistry())),
  )))));
  return registerAutonomyBoundarySchemas(registerAutonomyNoteSchemas(registerInstallClaimsSchemas(
    registerReviewRootRepairSchemas(registerEntryRemovalsSchema(registerInboxSchemas(registerHandoffWriteSchemas(registry)))),
  )));
}

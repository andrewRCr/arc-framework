/** Public API for semantic ARC layout projection and materialization. */

export { companionArtifactName, companionStoredName, companionKeyForFile, validateCompanionKey } from "./companion-key.js";
export { identifyArcFileAddress, type FileAddressContext } from "./file-identification.js";
export { LayoutError } from "./errors.js";
export type { LayoutErrorCode } from "./errors.js";
export {
  identifyWorkUnitArtifactPath,
  isLegacyCompletedErrandPath,
  isProjectDocumentPath,
  type IdentifiedWorkUnitArtifact,
  type ActiveLayoutContext,
} from "./identification.js";
export { materializeArcPath } from "./materialization.js";
export { LAYOUT_SCHEMA_IDS, createLayoutRegistry } from "./registry.js";
export { inFlightItemOfGroup, projectInFlightGroup, resolveArcPath } from "./projection.js";
export { resolveWorkUnitSpecExportPath } from "./work-unit-export.js";
export {
  PROJECTED_LIFECYCLE_PATTERNS,
  PROJECTED_LIFECYCLE_ROOTS,
  PROJECTED_PERSONAL_PATTERN,
  PROJECTED_PERSONAL_ROOT,
  isProjectedPath,
  isProjectedLifecyclePath,
  projectedRootPaths,
  projectedRootPatterns,
} from "./projected-roots.js";
export {
  TEMPLATE_BINDING_SUFFIX,
  resolveTemplateOutputBindings,
  resolveTemplateOutputPath,
  type TemplateOutputBinding,
} from "./template-output.js";
export {
  ArcLayoutAddressSchema,
  ArcPlacementTierSchema,
  ArchiveQuarterSchema,
  ArchiveSequenceSchema,
  InFlightItemSchema,
  ProcedureFamilySchema,
  ProjectDocumentKindSchema,
  TemplateOutputPathSchema,
  TemplateRelativePathSchema,
  WorkUnitArtifactKindSchema,
  WorkUnitPlacementSchema,
} from "./schema.js";
export type {
  ArcLayoutAddress,
  ArcPlacementTier,
  ArchiveQuarter,
  ArchiveSequence,
  ProcedureFamily,
  ProjectDocumentKind,
  TemplateOutputPath,
  TemplateRelativePath,
  WorkUnitArtifactKind,
  WorkUnitPlacement,
  OwnActiveLocation,
  AnotherActiveLocation,
  InFlightItem,
} from "./schema.js";

/** Structural declarations for the version-3 decomposition machine type used by graduation. */

import { z } from "zod";

import { CanonicalDigestSchema } from "../kernel/schema/vocabulary.js";
import { isManagedPath } from "../kernel/canonical/managed-path.js";
import { SlugSchema, WorkClassSchema } from "../kernel/index.js";
import { isSafeCohortPath, validateCohortPath } from "../active/cohort-path.js";
import { V3DecomposeLocatorSchema } from "./decompose-content.js";

const DecomposeSlugSchema: z.ZodType<string, string> = SlugSchema;
const NonEmptyStringSchema = z.string().refine((value) => value.trim() !== "", "must be non-empty");
const BasenameSchema = z.string().min(1).refine(
  (value) => !value.includes("/") && !value.includes("\\") && value !== "." && value !== ".."
    && !value.includes("\0") && value.normalize("NFC") === value,
  "must be a slash-free NFC basename",
);
const ManagedPathSchema = z.string().refine(
  (value: string): boolean => isManagedPath(value),
  "must be a managed repository-relative path",
);
function isCanonicalCohortPath(value: string, depth?: 1 | 2): boolean {
  if (value !== value.trim() || !isSafeCohortPath(value) || validateCohortPath(value) !== null) return false;
  const segments = value.split("/");
  return (depth === undefined ? segments.length === 1 || segments.length === 2 : segments.length === depth)
    && segments.every((segment) => SlugSchema.safeParse(segment).success);
}

const CohortPathSchema = z.string().refine(
  (value) => isCanonicalCohortPath(value),
  "must be a canonical one- or two-segment cohort path",
);
const TopLevelCohortPathSchema = z.string().refine(
  (value) => isCanonicalCohortPath(value, 1),
  "must be a canonical one-segment cohort path",
);
const NestedCohortPathSchema = z.string().refine(
  (value) => isCanonicalCohortPath(value, 2),
  "must be a canonical two-segment cohort path",
);

const SourceSchema = z.strictObject({
  origin: DecomposeSlugSchema,
  kind: z.enum(["started-planning", "active-origin", "backlog-stub"]),
  logicalBranch: NonEmptyStringSchema,
  ref: NonEmptyStringSchema,
  head: NonEmptyStringSchema,
});
const ResultBaseSchema = z.strictObject({ ref: NonEmptyStringSchema, head: NonEmptyStringSchema });
const PlanningProfileSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("draft"), sourceDesign: z.array(BasenameSchema).max(1) }),
  z.strictObject({ kind: z.literal("single-spec"), sourceDesign: z.tuple([BasenameSchema]) }),
  z.strictObject({ kind: z.literal("paired-spec"), sourceDesign: z.tuple([BasenameSchema, BasenameSchema]) }),
]);
const SourceUnitSchema = z.strictObject({
  sourceId: CanonicalDigestSchema,
  sourcePath: ManagedPathSchema,
  sourceLocator: V3DecomposeLocatorSchema,
  contentDigest: CanonicalDigestSchema,
});
const IncomingEdgeSchema = z.strictObject({
  edgeId: CanonicalDigestSchema,
  dependent: DecomposeSlugSchema,
  currentTargets: z.array(DecomposeSlugSchema),
});
const OutgoingEdgeSchema = z.strictObject({ edgeId: CanonicalDigestSchema, prerequisite: DecomposeSlugSchema });

const MachineSchema = z.strictObject({
  preflightId: CanonicalDigestSchema,
  source: SourceSchema,
  resultBase: ResultBaseSchema,
  planningProfile: PlanningProfileSchema,
  sourceUnits: z.array(SourceUnitSchema),
  incomingEdges: z.array(IncomingEdgeSchema),
  outgoingEdges: z.array(OutgoingEdgeSchema),
});

const PlacementSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("direct-member") }),
  z.strictObject({ kind: z.literal("cohort"), cohort: TopLevelCohortPathSchema }),
  z.strictObject({ kind: z.literal("subcohort"), cohort: NestedCohortPathSchema }),
  z.strictObject({ kind: z.literal("at-cap"), parent: NestedCohortPathSchema }),
]);
const ExistingTargetSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("work-unit"), slug: DecomposeSlugSchema }),
  z.strictObject({ kind: z.literal("draft-block"), slug: DecomposeSlugSchema, locator: V3DecomposeLocatorSchema }),
  z.strictObject({ kind: z.literal("document"), path: ManagedPathSchema }),
]);
const DestinationSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("new-member"),
    destinationId: NonEmptyStringSchema,
    slug: DecomposeSlugSchema,
    workClass: WorkClassSchema,
  }),
  z.strictObject({
    kind: z.literal("existing-home"),
    destinationId: NonEmptyStringSchema,
    target: ExistingTargetSchema,
  }),
  z.strictObject({
    kind: z.literal("cohort-coordination"),
    destinationId: NonEmptyStringSchema,
    cohort: CohortPathSchema,
  }),
]);
const DropSchema = z.strictObject({ kind: z.literal("drop"), reason: NonEmptyStringSchema });
const SourceDispositionSchema = z.discriminatedUnion("kind", [
  z.strictObject({
    kind: z.literal("target"),
    destinationId: NonEmptyStringSchema,
    targetLocator: V3DecomposeLocatorSchema,
  }),
  z.strictObject({ kind: z.literal("retained-origin") }),
  DropSchema,
]);
const IncomingDispositionSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("replace"), replacementTargets: z.array(DecomposeSlugSchema) }),
  DropSchema,
]);
const OutgoingDispositionSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("targets"), targets: z.array(DecomposeSlugSchema) }),
  DropSchema,
]);
const InternalEdgeSchema = z.strictObject({ from: DecomposeSlugSchema, to: DecomposeSlugSchema });
const ExternalEdgeSchema = z.strictObject({ from: DecomposeSlugSchema, to: DecomposeSlugSchema });


const CompletedAuthoringSchema = z.strictObject({
  shape: z.enum(["symmetric", "heterogeneous", "extraction"]),
  placement: PlacementSchema,
  destinations: z.array(DestinationSchema),
  internalEdges: z.array(InternalEdgeSchema),
  externalEdges: z.array(ExternalEdgeSchema),
  sourceAllocations: z.array(z.strictObject({
    sourceId: CanonicalDigestSchema,
    ownership: z.enum(["destination-owned", "cohort-shared"]),
    disposition: SourceDispositionSchema,
  })),
  incomingDispositions: z.array(z.strictObject({
    edgeId: CanonicalDigestSchema,
    disposition: IncomingDispositionSchema,
  })),
  outgoingDispositions: z.array(z.strictObject({
    edgeId: CanonicalDigestSchema,
    disposition: OutgoingDispositionSchema,
  })),
});

export const V3DecomposeCutMapSchema = z.strictObject({
  schemaVersion: z.literal(3),
  machine: MachineSchema,
  authoring: CompletedAuthoringSchema,
});

export type V3DecomposeCutMap = z.infer<typeof V3DecomposeCutMapSchema>;
export type V3DecomposeMachine = V3DecomposeCutMap["machine"];

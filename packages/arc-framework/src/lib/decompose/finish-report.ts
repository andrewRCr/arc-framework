/** closed terminal preview reports without backend placement or checkout implementation details */
import { z } from "zod";
import { CanonicalDigestSchema } from "../kernel/index.js";
import { RecordReferenceSchema } from "../store/identity.js";
import { MutationSchema } from "../store/write.js";
import { LineageRecordSchema } from "../store/kinds/lineage/index.js";
import { CutMapMachineSchema, CutBasenameSchema } from "./cut-map-machine.js";
import { CutLocatorSchema } from "./cut-map-locator.js";
import { sortByCanonicalBytes } from "../kernel/canonical/canonical-json.js";
import { decomposeApplyAuthority } from "./apply-authority.js";
import type { DecomposeRetirementPlan } from "./retirement-plan.js";
import type { DecomposeExtractionPlan } from "./extraction.js";
import type { CutMap } from "./cut-map-schema.js";
import { SplitDirectionPreviewSchema, type SplitDirectionPreview } from "../direction/after-split.js";

/** a source unit the cut drops, located and with the reason its stored map records, shown beside what the cut transfers */
const DecomposeDropSchema = z.strictObject({ sourceId: CanonicalDigestSchema, sourceLocator: CutLocatorSchema, reason: z.string().min(1) });

/** what the split changes in the direction documents once it is stored, shown with a preview for information alone. the authority
 * does not cover it, and it is left out when there is nothing to show. */
const direction = SplitDirectionPreviewSchema.optional();

/** a complete retirement write preview and the authority required to apply it */
export const DecomposeRetirementPreviewSchema = z.strictObject({ kind: z.literal("preview"), mode: z.literal("retirement-finish"),
  origin: CutMapMachineSchema.shape.origin, applyAuthority: CanonicalDigestSchema, lineage: LineageRecordSchema,
  removals: z.array(RecordReferenceSchema), drops: z.array(DecomposeDropSchema), writes: z.array(MutationSchema), direction,
});
/** distribution approval packet for a prepared retirement */
export type DecomposeRetirementPreview = z.infer<typeof DecomposeRetirementPreviewSchema>;

/** exact surviving-origin bytes and mutations shown for distribution approval */
export const DecomposeExtractionPreviewSchema = z.strictObject({ kind: z.literal("preview"), mode: z.literal("extraction-finish"),
  origin: CutMapMachineSchema.shape.origin, applyAuthority: CanonicalDigestSchema,
  artifacts: z.array(z.strictObject({ basename: CutBasenameSchema, reference: RecordReferenceSchema, retainedContent: z.string().nullable() })),
  drops: z.array(DecomposeDropSchema), writes: z.array(MutationSchema), direction,
});
/** distribution approval packet for a prepared extraction */
export type DecomposeExtractionPreview = z.infer<typeof DecomposeExtractionPreviewSchema>;

/** report the exact retained content and only the prepared extraction writes */
export function reportDecomposeExtractionPreview(plan: DecomposeExtractionPlan): DecomposeExtractionPreview {
  const mode = "extraction-finish", origin = plan.input.map.machine.origin;
  return DecomposeExtractionPreviewSchema.parse({ kind: "preview", mode, origin,
    applyAuthority: decomposeApplyAuthority({ mode, origin, records: plan.records, writes: plan.writes }),
    artifacts: plan.thinning.artifacts.map(({ basename, record, retainedContent }) => ({ basename, reference: record.reference, retainedContent })),
    drops: droppedSources(plan.input.map), writes: sortByCanonicalBytes(plan.writes),
  });
}

/** describe the exact terminal mutations, including the primary removal supplied by the executor */
export function reportDecomposeRetirementPreview(plan: DecomposeRetirementPlan): DecomposeRetirementPreview {
  const mode = "retirement-finish", origin = plan.input.map.machine.origin;
  return DecomposeRetirementPreviewSchema.parse({ kind: "preview", mode, origin,
    applyAuthority: decomposeApplyAuthority({ mode, origin, records: plan.records, writes: plan.writes }),
    lineage: plan.lineage.lineage, writes: sortByCanonicalBytes(plan.writes),
    removals: sortByCanonicalBytes(plan.writes.flatMap(write => write.action === "remove" ? [write.reference] : [])),
    drops: droppedSources(plan.input.map),
  });
}

/** show a preview with what the split changes in the direction documents, which its authority is worked out without */
export function withDirection<Preview extends DecomposeRetirementPreview | DecomposeExtractionPreview>(preview: Preview, shown: SplitDirectionPreview | null): Preview {
  return shown === null ? preview : { ...preview, direction: shown };
}

/** read drops from the stored map the preview's authority observes, so approval shows what that authority applies */
function droppedSources(map: CutMap): z.infer<typeof DecomposeDropSchema>[] {
  const locators = new Map(map.machine.sourceUnits.map(unit => [unit.sourceId, unit.sourceLocator]));
  return map.authoring.sourceAllocations.flatMap(({ sourceId, disposition }) => {
    if (disposition.kind !== "drop") return [];
    const sourceLocator = locators.get(sourceId);
    if (sourceLocator === undefined) throw new Error(`The stored cut map drops source ${sourceId}, which none of its source units declares.`);
    return [{ sourceId, sourceLocator, reason: disposition.reason }];
  });
}

/** successful terminal persistence, with independently retryable physical cleanup when needed */
export const DecomposeFinishAppliedSchema = z.strictObject({ kind: z.literal("applied"),
  origin: CutMapMachineSchema.shape.origin, members: LineageRecordSchema.shape.successors, notices: z.array(z.string()),
  continuation: z.strictObject({ kind: z.literal("git-step"), step: z.string(), reason: z.string(), argv: z.array(z.string()).min(1) }).optional(),
});
/** terminal evidence that a cut has already landed, without applying any writes */
export const DecomposeLandedCutSchema = z.strictObject({ kind: z.literal("landed"), mode: z.enum(["retirement-finish", "extraction-finish"]),
  origin: CutMapMachineSchema.shape.origin.partial({ uid: true }), members: LineageRecordSchema.shape.successors,
});
/** a landed cut's origin and recorded successor identities */
export type DecomposeLandedCut = z.infer<typeof DecomposeLandedCutSchema>;

/** closed finish report for preview, successful application, or an already landed cut */
export const DecomposeFinishReportSchema = z.union([DecomposeRetirementPreviewSchema, DecomposeExtractionPreviewSchema,
  DecomposeFinishAppliedSchema, DecomposeLandedCutSchema]);
/** structured finish result without internal preparation or executor objects */
export type DecomposeFinishReport = z.infer<typeof DecomposeFinishReportSchema>;

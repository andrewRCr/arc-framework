/** Runtime authority for the complete recovery-audit report wire shape. */

import { StateVersionSchema } from "../store/identity.js";
import { z } from "zod";

import {
  SessionRecoverEnvelopeObjectSchema,
  SessionRecoverProbeResultSchema,
} from "../../commands/status/schema.js";
import { probe } from "../../commands/status/types.js";
import {
  COMPACTION_SEED_LOCUS_HINT_FIELDS,
  COMPACTION_SEED_SCHEMA_VERSION,
  CompactionSeedLocusHintSchema,
} from "../compaction-seed/schema.js";
import { DerivedLocusFrameSchema } from "../locus/derived-schema.js";
import { RunSummarySchema } from "../autonomy/run-summary.js";
import { LoadSetEntrySizeSchema, LoadSetSizeSchema } from "../load-set/size.js";
import { RecoveryAuditVerdictSchema } from "./audit.js";
import { assertSessionEnvelopeContract } from "../session-envelope/validation.js";

const NON_EMPTY_TEXT = z.string().refine((value) => value.trim().length > 0, "value must not be empty");

/** Compaction-seed identity fields surfaced by recovery reports. */
export const RecoverAuditSeedSummarySchema = z.strictObject({
  schemaVersion: z.literal(COMPACTION_SEED_SCHEMA_VERSION),
  emittedAt: NON_EMPTY_TEXT,
  head: NON_EMPTY_TEXT,
  stateVersion: StateVersionSchema.nullable(),
  branch: NON_EMPTY_TEXT,
  sessionType: z.enum(["planning", "execution", "prepublication", "integration"]).nullable(),
  locus: CompactionSeedLocusHintSchema,
});

/** Derived locus frame as the audit reports it: every registered checkout's row only on request. */
const RecoverAuditDerivedLocusFrameSchema = DerivedLocusFrameSchema.extend({
  roster: DerivedLocusFrameSchema.shape.roster.optional(),
});

type RecoverAuditDerivedLocusFrame = z.infer<typeof RecoverAuditDerivedLocusFrameSchema>;

/**
 * Lean recovery envelope as the audit reports it. With the roster it meets every lean-envelope rule; without it
 * only its shape is checked here, because the producer checks the complete envelope before leaving the roster out.
 */
export const RecoverAuditEnvelopeSchema = SessionRecoverEnvelopeObjectSchema.extend({
  derivedLocusState: probe(RecoverAuditDerivedLocusFrameSchema),
}).superRefine((value, context) => {
  if (value.derivedLocusState.ok && value.derivedLocusState.value.roster === undefined) return;
  const complete = SessionRecoverProbeResultSchema.safeParse(value);
  if (complete.success) return;
  for (const issue of complete.error.issues) {
    context.addIssue({ code: "custom", path: issue.path, message: issue.message });
  }
});

const RecoverAuditReportObjectSchema = z.strictObject({
  mode: z.literal("recover-audit"),
  seedPath: NON_EMPTY_TEXT.nullable(),
  seed: RecoverAuditSeedSummarySchema.nullable(),
  recover: RecoverAuditEnvelopeSchema.nullable(),
  verdict: RecoveryAuditVerdictSchema,
  stateBasis: z.strictObject({ rebuilt: z.boolean(), stateVersion: StateVersionSchema.nullable() }).optional(),
  loadSetSize: LoadSetSizeSchema.extend({ entries: z.array(LoadSetEntrySizeSchema) }).optional(),
  /** the run of the Errand in the recovered checkout, read after the verdict and no part of it */
  autonomy: RunSummarySchema.optional(),
});

/** Complete recovery-audit report with early-stop/live-state coherence. */
export const RecoverAuditReportSchema = RecoverAuditReportObjectSchema.superRefine((value, context) => {
  if (value.seedPath === null && (value.seed !== null || value.recover !== null)) {
    context.addIssue({
      code: "custom",
      path: ["seedPath"],
      message: "seed and recovery state require a resolved seed path",
    });
  }
  if (value.seed === null && value.recover !== null) {
    context.addIssue({
      code: "custom",
      path: ["recover"],
      message: "recovery state requires a valid seed summary",
    });
  }
  if (value.recover === null && value.verdict.status === "ready") {
    context.addIssue({
      code: "custom",
      path: ["recover"],
      message: "ready reports require a recovery envelope",
    });
  }
  if (value.verdict.status === "ready" && value.seed === null) {
    context.addIssue({
      code: "custom",
      path: ["seed"],
      message: "ready reports require a seed summary",
    });
  }
  if (value.verdict.status === "ready" && value.seed !== null) {
    const comparison = value.verdict.locusHint;
    if (comparison === null) {
      context.addIssue({
        code: "custom",
        path: ["verdict", "locusHint"],
        message: "ready reports with a seed locus require a fresh locus comparison",
      });
    } else if (!sameLocusHint(comparison.expected, value.seed.locus)) {
      context.addIssue({
        code: "custom",
        path: ["verdict", "locusHint"],
        message: "ready locus comparison must match the seed locus",
      });
    }
  }
});

function sameLocusHint(
  left: z.infer<typeof CompactionSeedLocusHintSchema> | null,
  right: z.infer<typeof CompactionSeedLocusHintSchema>,
): boolean {
  return left !== null
    && COMPACTION_SEED_LOCUS_HINT_FIELDS.every((field) => left[field] === right[field]);
}

/** Recovery-audit report derived from its complete runtime authority. */
export type RecoverAuditReport = z.infer<typeof RecoverAuditReportSchema>;

/** Validate a recovery-audit report for effect while retaining its original object. */
export function assertRecoverAuditReport(value: unknown): asserts value is RecoverAuditReport {
  assertSessionEnvelopeContract("recovery-audit-report", RecoverAuditReportSchema, value);
}

/**
 * Order a checked report verdict first and, unless the roster is asked for, leave out every registered checkout's
 * row. The entering checkout's row, the frame and the load set stay.
 */
export function narrowRecoverAuditReport(
  report: RecoverAuditReport,
  options: { roster: boolean },
): RecoverAuditReport {
  const recover = report.recover;
  const narrowed = recover === null || options.roster || !recover.derivedLocusState.ok
    ? recover
    : { ...recover, derivedLocusState: { ok: true as const, value: withoutRoster(recover.derivedLocusState.value) } };
  return {
    mode: report.mode,
    verdict: report.verdict,
    seedPath: report.seedPath,
    seed: report.seed,
    ...(report.stateBasis === undefined ? {} : { stateBasis: report.stateBasis }),
    ...(report.loadSetSize === undefined ? {} : { loadSetSize: report.loadSetSize }),
    ...(report.autonomy === undefined ? {} : { autonomy: report.autonomy }),
    recover: narrowed,
  };
}

function withoutRoster(frame: RecoverAuditDerivedLocusFrame): RecoverAuditDerivedLocusFrame {
  const narrowed = { ...frame };
  delete narrowed.roster;
  return narrowed;
}

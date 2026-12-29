/** Precomposed, exception-filtered machine evidence for integration approval. */

import { z } from "zod";
import type { AcceptedReviewRisk } from "../../lib/store/kinds/review/decision/accepted-stop-schema.js";
import type { LandingReads } from "../review-gate/runtime/landing-reads.js";

const SignalKindSchema = z.enum([
  "base-drift",
  "candidate",
  "closure",
  "criteria-marks",
  "lifecycle",
  "change-request",
  "requirements",
  "required-checks",
  "merge-method",
  "settlement",
  "checkpoint",
]);

export const CheckpointMachineSignalSchema = z.strictObject({
  kind: SignalKindSchema,
  label: z.string().trim().min(1),
  clean: z.boolean(),
  evidence: z.string().trim().min(1),
});
export type CheckpointMachineSignal = z.infer<typeof CheckpointMachineSignalSchema>;

const CheckpointMachineSignalsSchema = z.array(CheckpointMachineSignalSchema).superRefine(
  (signals, context) => {
    const kinds = new Set(signals.map(({ kind }) => kind));
    const hasCriteriaMarks = kinds.delete("criteria-marks");
    if (kinds.size !== 9 || signals.length !== (hasCriteriaMarks ? 10 : 9)
      || kinds.has("candidate") === kinds.has("closure") || (hasCriteriaMarks && kinds.has("candidate"))) {
      context.addIssue({ code: "custom", message: "machine signals must contain every signal kind exactly once" });
    }
  },
);

export const CheckpointInterlockSurfaceSchema = z.strictObject({
  machineEvidence: z.strictObject({
    state: z.enum(["clean", "exceptions"]),
    text: z.string().min(1),
  }),
});
export type CheckpointInterlockSurface = z.infer<typeof CheckpointInterlockSurfaceSchema>;

/** describe the criteria marks when the checkpoint has landing reads */
export function criteriaMarksSignals(reads: LandingReads | null | undefined, risk: AcceptedReviewRisk | undefined):
  CheckpointMachineSignal[] {
  if (reads == null) return [];
  const signal = { kind: "criteria-marks", label: "Criteria marks" } as const;
  if (reads.criteriaMarksOwed) {
    return [{ ...signal, clean: false, evidence: "Every criterion is owed a new mark at the approved head. "
      + "Run `arc review launch -` as a marks-only launch, then rerun the checkpoint." }];
  }
  if (risk?.criteriaMarks === "accepted-unconfirmed") {
    return [{ ...signal, clean: false, evidence: "The accepted stop left the marks unconfirmed." }];
  }
  return [{ ...signal, clean: true, evidence: "The marks stand at the approved head." }];
}

/**
 * Collapse clean signals and expand only machine-computed exceptions into approval text.
 *
 * The tail reference is named rather than expanded: the disclosure at the stop narrows to the
 * artifacts carrying review signal, so the approver reads this to self-serve what it excluded.
 *
 * @param input - Exact merge coordinates, candidate-tail reference, review carrier, and machine signals.
 * @returns The deterministic machine-evidence approval text.
 */
export function composeCheckpointInterlockSurface(input: {
  approvedHead: string;
  repository: string;
  pullRequest: number;
  baseRef: string;
  observedBase: string;
  method: "merge" | "rebase" | "squash";
  candidateTailReference?: string;
  closureEvidence?: string;
  verificationEvidence?: string;
  reviewLanding: string;
  signals: readonly CheckpointMachineSignal[];
}): CheckpointInterlockSurface {
  const signals = CheckpointMachineSignalsSchema.parse(input.signals);
  const exceptions = signals.filter(({ clean }) => !clean);
  const reviewBasis = input.candidateTailReference === undefined
    ? `
Review closure: ${input.closureEvidence}
Verification: ${input.verificationEvidence}`
    : `
Candidate tail: ${input.candidateTailReference}`;
  const decision = `Approve merge of ${input.approvedHead} via ${input.method} for `
    + `${input.repository}#${input.pullRequest}.${reviewBasis}`
    + `\nNamed target: ${input.baseRef} at last observed base ${input.observedBase}.`
    + "\nHost policy controls base currency; ARC pins only the approved head."
    + "\nRequired checks are head-bound, not exact base/head-pair evidence."
    + "\nBase movement during the host's in-call merge window remains a residual race."
    + `\nReview landed: ${input.reviewLanding}`;
  const text = exceptions.length === 0
    ? `${decision}\nMachine evidence: ${signals.length} checks clean.`
    : `${decision}\nMachine evidence exceptions:\n${exceptions
      .map(({ label, evidence }) => `- ${label}: ${evidence}`)
      .join("\n")}`;
  return CheckpointInterlockSurfaceSchema.parse({
    machineEvidence: {
      state: exceptions.length === 0 ? "clean" : "exceptions",
      text,
    },
  });
}

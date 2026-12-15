/** CLI-precomposed locus narration shared by session envelopes. */

import { z } from "zod";

import type { DerivedCheckoutRow } from "./derived-roster.js";
import type { DerivedLocusFrame } from "./derived-reader.js";

const ready = z.strictObject({
  kind: z.literal("ready"),
  currentFrame: z.string().optional(),
  primaryAvailability: z.string().optional(),
  recovery: z.string().optional(),
  reconciliation: z.string().optional(),
  entering: z.string().optional(),
  pause: z.string().optional(),
  identityDiscovery: z.string().optional(),
  identities: z.array(z.string()),
  cleanup: z.array(z.string()),
  diagnostics: z.array(z.string()),
});

export const LocusSessionGuidanceSchema = z.discriminatedUnion("kind", [
  ready,
  z.strictObject({ kind: z.literal("unavailable"), message: z.string() }),
]);

export type LocusSessionGuidance = z.infer<typeof LocusSessionGuidanceSchema>;

type DerivedLocusProbe =
  | { ok: true; value: DerivedLocusFrame }
  | { ok: false; error: { kind: string; message: string } };

/** Precompose session-init narration from the entering checkout and row-local facts. */
export function deriveDerivedLocusSessionGuidance(
  probe: DerivedLocusProbe,
): LocusSessionGuidance {
  if (!probe.ok) {
    return {
      kind: "unavailable",
      message: `Derived session locus is unavailable (${probe.error.kind}): ${probe.error.message}`,
    };
  }
  const frame = probe.value;
  if (frame.entering.kind === "unresolved") {
    return {
      kind: "unavailable",
      message: renderEnteringFailure(frame.entering.checkoutPath, frame.entering.diagnostics),
    };
  }
  const row = frame.entering.row;
  if (row.kind === "unresolved-checkout") {
    return {
      kind: "unavailable",
      message: renderEnteringFailure(row.checkout.path, row.diagnostics),
    };
  }
  const primaryAvailability = frame.primaryAvailability.kind === "unsafe"
    ? `Primary checkout ${frame.primaryAvailability.checkoutPath ?? "is unavailable"} is unsafe `
      + `(${frame.primaryAvailability.reasons.join(", ")}); reconcile before allocation.`
    : undefined;
  const identityDiscovery = frame.identityDiscovery.kind === "error"
    ? `Transient identity discovery is unavailable at ${frame.identityDiscovery.stage}: `
      + frame.identityDiscovery.message
    : undefined;
  return LocusSessionGuidanceSchema.parse({
    kind: "ready",
    entering: `${row.kind} at ${row.checkout.path}`,
    ...(row.kind === "work-unit" && row.subject.kind === "work-unit" && row.context?.pause != null
      ? { pause: `Design unit '${row.subject.key}' is paused: ${row.context.pause.reason}. `
        + (row.context.pause.resumeNotes === null ? "" : `Resume notes: ${row.context.pause.resumeNotes}. `)
        + `Run arc resume ${row.subject.key} before starting work.` } : {}),
    ...(primaryAvailability === undefined ? {} : { primaryAvailability }),
    ...(identityDiscovery === undefined ? {} : { identityDiscovery }),
    identities: [],
    cleanup: frame.roster.flatMap((item) => renderDerivedCleanup(item, row)),
    diagnostics: row.diagnostics.map((diagnostic) =>
      `${diagnostic.code} at checkout '${row.checkout.path}': ${diagnostic.message}`),
  });
}

/** Precompose recovery narration, including non-blocking stale-parent fallback. */
export function deriveRecoveryLocusSessionGuidance(
  probe: DerivedLocusProbe,
): LocusSessionGuidance {
  const guidance = deriveDerivedLocusSessionGuidance(probe);
  if (!probe.ok || guidance.kind !== "ready" || probe.value.entering.kind !== "selected") {
    return guidance;
  }
  const entering = probe.value.entering.row;
  if (entering.kind !== "transient" || entering.parentCheckoutPath === null) return guidance;
  if (liveLocusParentPath(probe.value, entering.parentCheckoutPath) !== null) return guidance;
  const basePath = probe.value.primaryAvailability.checkoutPath ?? "the configured base checkout";
  return LocusSessionGuidanceSchema.parse({
    ...guidance,
    recovery: `Parent checkout ${entering.parentCheckoutPath} was not found; return to base ${basePath}.`,
  });
}

/** Locate the one live, resumable design-unit checkout named as the parent. */
export function liveLocusParentPath(frame: DerivedLocusFrame, parentPath: string | null): string | null {
  if (parentPath === null) return null;
  const matches = frame.roster.filter((row) =>
    row.checkout.path === parentPath
    && row.checkout.folderPresent
    && row.kind === "work-unit"
    && row.subject.kind === "work-unit"
    && row.context !== null
    && row.context.workflow !== null
    && row.diagnostics.length === 0);
  return matches.length === 1 ? parentPath : null;
}

function renderEnteringFailure(
  checkoutPath: string,
  diagnostics: readonly { readonly code: string; readonly message: string }[],
): string {
  const detail = diagnostics.length === 0
    ? "required checkout facts are unavailable"
    : diagnostics.map((diagnostic) => `${diagnostic.code}: ${diagnostic.message}`).join("; ");
  return `Entering checkout ${checkoutPath} is unresolved (${detail}).`;
}

function renderDerivedCleanup(row: DerivedCheckoutRow, entering: DerivedCheckoutRow): string[] {
  const enteringRow = row.checkout.path === entering.checkout.path;
  if (row.kind === "retired") {
    if (!enteringRow && !entering.checkout.primary) return [];
    return [`Cleanup is available for retired checkout ${row.checkout.path}.`];
  }
  if (row.kind === "unresolved-checkout") {
    const retry = row.diagnostics.find((diagnostic) => diagnostic.code === "pending-errand-provisioning");
    if (retry !== undefined && entering.kind === "free-primary") {
      return [`Provisioning is incomplete at ${row.checkout.path}. ${retry.message} Primary: ${entering.checkout.path}.`];
    }
    if (!enteringRow) return [];
    const activeCandidateSchemaSkew = row.subject?.kind === "work-unit"
      && row.lifecycleLocation === "active"
      && row.diagnostics.length > 0
      && row.diagnostics.every((diagnostic) => diagnostic.code === "candidate-record-schema-skew");
    if (activeCandidateSchemaSkew) return [];
    return [`Inspect checkout ${row.checkout.path} before cleanup.`];
  }
  return [];
}

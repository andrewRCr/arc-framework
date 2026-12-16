/** Dormant worktree-first reader over one fully injected evidence snapshot. */

import { markerIdentitySnapshot, projectStoreIdentityDiscovery, type StoreIdentityEvidence, type StoreIdentityDiscovery } from "./store-identities.js";
import type { z } from "zod";
import { DerivedLocusFrameSchema } from "./derived-schema.js";
import type { Store } from "../store/contract.js";
import type { StoreWorkUnitEvidence } from "./store-work-unit-evidence.js";
import type {
  IdentitySnapshotDiagnostic,
  TransientIdentitySnapshot,
} from "../errand/identity-snapshot.js";
import type {
  RegisteredWorktree,
  RegisteredWorktreeScanResult,
} from "../git/worktree-roster.js";
import type { CompletedEvidenceRead } from "../work-unit/completed-index.js";
import {
  projectActiveMetaEvidence,
  projectArchivedMetaEvidence,
  type ActiveMetaEvidence,
  type ArchivedMetaEvidence,
  type DormantMetaEvidence,
  type DormantMarkerGenerationEvidence,
  type MetaRootEvidence,
} from "./derived-lifecycle-evidence.js";
import {
  projectDerivedCheckoutRow,
  type DerivedCheckoutRow,
} from "./derived-roster.js";
import type { PrimarySafetyProjection } from "./role-derivation.js";
import type { LocusIdentityV1 } from "./schema/identity.js";
import {
  projectCheckoutSubjectMeta,
  type SubjectMetaIO,
} from "./subject-meta.js";

/** Already-read marker and active-meta evidence for one registered checkout. */
export interface DormantCheckoutReadEvidence {
  readonly checkoutPath: string;
  readonly workUnit?: StoreWorkUnitEvidence;
  readonly marker: DormantMarkerGenerationEvidence;
  readonly metaRoots: readonly MetaRootEvidence[];
  readonly metas: readonly DormantMetaEvidence[];
  readonly archivedMetaRoots?: readonly MetaRootEvidence[];
  readonly archivedMetas?: readonly DormantMetaEvidence[];
}

/** Identity entries that do not fabricate checkout rows. */
export type DerivedIdentityDiscovery =
  | StoreIdentityDiscovery
  | { readonly kind: "absent" }
  | { readonly kind: "error"; readonly stage: "tip" | "tree"; readonly message: string }
  | {
      readonly kind: "complete";
      readonly identities: readonly LocusIdentityV1[];
      readonly diagnostics: readonly IdentitySnapshotDiagnostic[];
    };

/** Complete dormant reader result; no selected public envelope or record fallback. */
export interface DerivedLocusRoster {
  readonly rows: readonly DerivedCheckoutRow[];
  readonly identityDiscovery: DerivedIdentityDiscovery;
}

/** Current-checkout selection over one worktree-derived roster. */
export type DerivedEnteringCheckout =
  | { readonly kind: "selected"; readonly row: DerivedCheckoutRow }
  | {
      readonly kind: "unresolved";
      readonly checkoutPath: string;
      readonly diagnostics: readonly { readonly code: string; readonly message: string }[];
    };

/** Primary allocation facts derived only from the primary checkout row. */
export type DerivedPrimaryAvailability =
  | { readonly kind: "free"; readonly checkoutPath: string }
  | {
      readonly kind: "occupied";
      readonly checkoutPath: string;
      readonly subject: Exclude<DerivedCheckoutRow["subject"], null>;
    }
  | { readonly kind: "unsafe"; readonly checkoutPath: string | null; readonly reasons: readonly string[] };

/** Build-order migration frame selected beside the retiring record-backed state. */
type DerivedLocusFrameResult = z.infer<typeof DerivedLocusFrameSchema>;
export interface DerivedLocusFrame extends Omit<z.infer<typeof DerivedLocusFrameSchema>, "roster" | "entering" | "active"> {
  readonly roster: readonly DerivedCheckoutRow[];
  readonly entering: DerivedEnteringCheckout;
  readonly active: (Omit<NonNullable<DerivedLocusFrameResult["active"]>, "context"> & {
    context: NonNullable<DerivedCheckoutRow["context"]>;
  }) | null;
}

/** Select the canonical entering checkout from one worktree-derived evidence snapshot. */
export async function readDerivedLocusFrame(
  options: Parameters<typeof readDerivedLocusRoster>[0] & { readonly enteringCheckoutPath: string },
): Promise<DerivedLocusFrame> {
  const { enteringCheckoutPath, ...rosterOptions } = options;
  const canonical = new Map<string, Promise<string>>();
  const canonicalizePath = (path: string): Promise<string> => {
    const existing = canonical.get(path);
    if (existing !== undefined) return existing;
    const pending = options.canonicalizePath(path);
    canonical.set(path, pending);
    return pending;
  };
  const enteringPath = await canonicalizePath(enteringCheckoutPath);
  const roster = await readDerivedLocusRoster({
    ...rosterOptions,
    canonicalizePath,
    strictCheckoutPath: enteringPath,
  });
  const matches = roster.rows.filter((row) => row.checkout.path === enteringPath);
  const selected = matches.length === 1 ? matches[0] : undefined;
  const entering: DerivedEnteringCheckout = selected === undefined
    ? {
        kind: "unresolved",
        checkoutPath: enteringPath,
        diagnostics: [{
          code: "entering-checkout-unavailable",
          message: `Expected one registered entering checkout; found ${matches.length}`,
        }],
      }
    : { kind: "selected", row: selected };
  const active = selected?.kind === "work-unit"
    && selected.subject.kind === "work-unit"
    && selected.context !== null
    ? {
        checkoutPath: selected.checkout.path,
        subject: selected.subject,
        context: selected.context,
      }
    : null;
  return {
    roster: roster.rows,
    entering,
    primaryAvailability: projectPrimaryAvailability(roster.rows),
    identityDiscovery: roster.identityDiscovery,
    active,
  };
}

/** Compose future derived rows from one injected topology and evidence snapshot. */
export async function readDerivedLocusRoster(options: {
  identity: string;
  store?: Store;
  identityGlobalUserDir?: string | null;
  /** Checkout whose context projection failures must remain operation-blocking. */
  strictCheckoutPath?: string;
  /** Let session-init report a recoverable boundary refusal on the entering checkout. */
  allowUnavailableBoundary?: boolean;
  topology: Extract<RegisteredWorktreeScanResult, { ok: true }>;
  checkouts: readonly DormantCheckoutReadEvidence[];
  completed: CompletedEvidenceRead;
  identities: TransientIdentitySnapshot;
  identityAcquisitions?: StoreIdentityEvidence;
  primarySafety: PrimarySafetyProjection;
  canonicalizePath(path: string): Promise<string>;
  subjectMetaIO: SubjectMetaIO;
}): Promise<DerivedLocusRoster> {
  const canonicalized: Array<{
    original: RegisteredWorktree;
    checkout: RegisteredWorktree | null;
    error: string | null;
  }> = [];
  for (const checkout of options.topology.worktrees) {
    try {
      const path = await options.canonicalizePath(checkout.path);
      canonicalized.push({ original: checkout, checkout: { ...checkout, path }, error: null });
    } catch (error) {
      canonicalized.push({
        original: checkout,
        checkout: null,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
  const canonicalCounts = new Map<string, number>();
  for (const item of canonicalized) {
    if (item.checkout === null) continue;
    canonicalCounts.set(item.checkout.path, (canonicalCounts.get(item.checkout.path) ?? 0) + 1);
  }

  const rows: DerivedCheckoutRow[] = [];
  for (const item of canonicalized) {
    if (item.checkout === null) {
      rows.push(unresolvedRow(item.original, "canonical-path-unavailable", item.error ?? "Canonical path unavailable"));
      continue;
    }
    if ((canonicalCounts.get(item.checkout.path) ?? 0) > 1) {
      rows.push(unresolvedRow(item.checkout, "duplicate-checkout", "Multiple registered paths resolve to one checkout"));
      continue;
    }
    const matches = options.checkouts.filter((entry) => entry.checkoutPath === item.original.path);
    const evidence = matches[0];
    if (matches.length !== 1 || evidence === undefined) {
      rows.push(unresolvedRow(
        item.checkout,
        "checkout-evidence-unavailable",
        `Expected one injected checkout evidence entry; found ${matches.length}`,
      ));
      continue;
    }
    const expectedSubjectKey = evidence.marker.kind === "present"
      && evidence.marker.marker.createdFor.kind === "work-unit"
      ? evidence.marker.marker.createdFor.name
      : undefined;
    const activeMeta: ActiveMetaEvidence = evidence.marker.kind === "present"
      && evidence.marker.marker.createdFor.kind !== "work-unit"
      ? { kind: "absent" }
      : projectActiveMetaEvidence({
          cwd: item.original.path,
          identity: options.identity,
          candidates: evidence.metas,
          metaRoots: evidence.metaRoots,
          ...(expectedSubjectKey === undefined ? {} : { expectedSubjectKey }),
        });
    const archivedMeta: ArchivedMetaEvidence = activeMeta.kind === "absent"
      && expectedSubjectKey !== undefined
      ? projectArchivedMetaEvidence({
          cwd: item.original.path,
          identity: options.identity,
          subjectKey: expectedSubjectKey,
          candidates: evidence.archivedMetas ?? [],
          metaRoots: evidence.archivedMetaRoots ?? [],
        })
      : { kind: "absent" };
    let row = projectDerivedCheckoutRow({
      checkout: item.checkout,
      marker: evidence.marker,
      activeMeta,
      archivedMeta,
      workUnit: evidence.workUnit,
      completed: options.completed,
      identities: options.identityAcquisitions === undefined ? options.identities
        : await markerIdentitySnapshot(options.identityAcquisitions, evidence.marker, options.store),
      primarySafety: item.checkout.primary
        ? options.primarySafety
        : { kind: "error", message: "Primary safety does not apply to linked checkouts" },
    });
    row = withWorkUnitRecovery(row, evidence.workUnit);
    const subjectMeta = activeMeta.kind === "present"
      ? activeMeta
      : archivedMeta.kind === "present"
        ? archivedMeta
        : null;
    if (row.kind === "work-unit" && (subjectMeta !== null || evidence.workUnit?.kind === "present")
      && !(evidence.workUnit?.kind === "present" && evidence.workUnit.record.placement?.kind === "backlog")) {
      let context: Awaited<ReturnType<typeof projectCheckoutSubjectMeta>>;
      try {
        context = await projectCheckoutSubjectMeta({
          cwd: item.original.path,
          subjectKey: evidence.workUnit?.kind === "present" ? evidence.workUnit.subject.key : row.subject.key,
          identity: options.identity,
          identityGlobalUserDir: options.identityGlobalUserDir,
          metaRoot: subjectMeta?.metaRoot ?? { kind: "maintainer" },
          candidates: subjectMeta?.candidates ?? [],
          store: options.store,
          workUnit: evidence.workUnit?.kind === "present" ? evidence.workUnit : undefined,
          foreignCheckout: options.strictCheckoutPath !== undefined
            && item.checkout.path !== options.strictCheckoutPath,
          allowUnavailableBoundary: options.allowUnavailableBoundary === true
            && item.checkout.path === options.strictCheckoutPath,
          io: options.subjectMetaIO,
        });
      } catch (error) {
        if (options.strictCheckoutPath === undefined
          || item.checkout.path === options.strictCheckoutPath) throw error;
        rows.push({
          ...row,
          kind: "unresolved-checkout",
          context: null,
          diagnostics: [...row.diagnostics, {
            code: "subject-context-unavailable",
            message: error instanceof Error ? error.message : String(error),
          }],
        });
        continue;
      }
      row = context.kind === "resolved"
        ? { ...row, context }
        : {
            ...row,
            kind: "unresolved-checkout",
            context: null,
            diagnostics: [...row.diagnostics, { code: context.code, message: context.message }],
          };
    }
    rows.push(row);
  }
  const guardedRows = guardDuplicateMarkerClaims(guardWorkUnitLocusCollisions(rows), options.store?.capabilities.stateOffBranch === true);
  guardedRows.sort((left, right) => Buffer.compare(
    Buffer.from(left.checkout.path),
    Buffer.from(right.checkout.path),
  ));
  return {
    rows: guardedRows,
    identityDiscovery: options.identityAcquisitions === undefined ? projectIdentityDiscovery(options.identities, guardedRows)
      : projectStoreIdentityDiscovery(options.identityAcquisitions, guardedRows),
  };
}

function withWorkUnitRecovery(row: DerivedCheckoutRow, workUnit: StoreWorkUnitEvidence | undefined): DerivedCheckoutRow {
  if (workUnit?.kind !== "unreadable") return row;
  const code = workUnit.missingRecord ? "work-unit-record-missing" : workUnit.code;
  const diagnostics = row.diagnostics.map(diagnostic => diagnostic.source === "lifecycle" && code !== undefined
    ? { ...diagnostic, code } : diagnostic);
  if (row.subject?.kind !== "work-unit" || diagnostics.some(diagnostic => diagnostic.source !== "lifecycle")) return { ...row, diagnostics };
  if (workUnit.unbound !== undefined) return { ...row, diagnostics, actions: [...workUnit.unbound.exits] };
  return workUnit.missingRecord ? { ...row, diagnostics, actions: [{ text: "arc locus release",
    argv: ["arc", "locus", "release"], checkout: row.checkout.path }] } : { ...row, diagnostics };
}

function guardWorkUnitLocusCollisions(rows: readonly DerivedCheckoutRow[]): DerivedCheckoutRow[] {
  const strandedOrigins = new Map<string, DerivedCheckoutRow[]>();
  for (const row of rows) {
    if (
      row.kind !== "unresolved-checkout"
      || row.markerGeneration === null
      || row.subject?.kind !== "work-unit"
    ) continue;
    const origins = strandedOrigins.get(row.subject.key) ?? [];
    origins.push(row);
    strandedOrigins.set(row.subject.key, origins);
  }

  const conflicts = new Map<string, {
    readonly origins: readonly DerivedCheckoutRow[];
    readonly carriers: readonly DerivedCheckoutRow[];
  }>();
  for (const [key, origins] of strandedOrigins) {
    const originPaths = new Set(origins.map((row) => row.checkout.path));
    const carriers = rows.filter((row) => {
      if (
        originPaths.has(row.checkout.path)
        || row.markerGeneration !== null
        || row.subject?.kind !== "work-unit"
        || row.subject.key !== key
      ) return false;
      return row.kind === "work-unit"
        || (row.kind === "unresolved-checkout"
          && row.diagnostics.every(({ code }) => code === "subject-unresolved"));
    });
    if (carriers.length > 0) conflicts.set(key, { origins, carriers });
  }

  if (conflicts.size === 0) return [...rows];
  return rows.map((row) => {
    if (row.subject?.kind !== "work-unit") return row;
    const conflict = conflicts.get(row.subject.key);
    if (conflict === undefined) return row;
    const implicated = [...conflict.origins, ...conflict.carriers]
      .some((candidate) => candidate.checkout.path === row.checkout.path);
    if (!implicated) return row;
    const originPaths = conflict.origins.map((candidate) => candidate.checkout.path);
    const carrierPaths = conflict.carriers.map((candidate) => candidate.checkout.path);
    const origin = originPaths.length === 1 ? originPaths[0] : `[${originPaths.join(", ")}]`;
    const carrier = carrierPaths.length === 1 ? carrierPaths[0] : `[${carrierPaths.join(", ")}]`;
    return {
      ...row,
      kind: "unresolved-checkout",
      actions: undefined,
      context: null,
      diagnostics: [...row.diagnostics, {
        code: "work-unit-locus-conflict",
        message: `Design unit '${row.subject.key}' remains owned by a marker checkout; restore its branch to ${origin} `
          + `instead of treating ${carrier} as a successor.`,
      }],
    };
  });
}

function projectIdentityDiscovery(
  snapshot: TransientIdentitySnapshot,
  rows: readonly DerivedCheckoutRow[],
): DerivedIdentityDiscovery {
  if (snapshot.kind === "absent") return { kind: "absent" };
  if (snapshot.kind === "error") return { kind: "error", stage: snapshot.stage, message: snapshot.message };
  const consumed = new Set(rows.flatMap((row) => row.identity === null ? [] : [row.identity.key]));
  return {
    kind: "complete",
    identities: [...snapshot.projections.entries()]
      .filter(([key]) => !consumed.has(key))
      .sort(([left], [right]) => Buffer.compare(Buffer.from(left), Buffer.from(right)))
      .map(([, identity]) => identity),
    diagnostics: [...snapshot.diagnostics],
  };
}

function unresolvedRow(
  checkout: RegisteredWorktree,
  code: string,
  message: string,
): DerivedCheckoutRow {
  return {
    kind: "unresolved-checkout",
    checkout: { ...checkout },
    subject: null,
    markerGeneration: null,
    parentCheckoutPath: null,
    origin: null,
    identity: null,
    context: null,
    lifecycleLocation: null,
    diagnostics: [{ code, message }],
  };
}

function projectPrimaryAvailability(rows: readonly DerivedCheckoutRow[]): DerivedPrimaryAvailability {
  const primaryRows = rows.filter((row) => row.checkout.primary);
  const primary = primaryRows.length === 1 ? primaryRows[0] : undefined;
  if (primary === undefined) {
    return {
      kind: "unsafe",
      checkoutPath: primaryRows[0]?.checkout.path ?? null,
      reasons: [`Expected one registered primary checkout; found ${primaryRows.length}`],
    };
  }
  if (primary.kind === "free-primary") {
    return { kind: "free", checkoutPath: primary.checkout.path };
  }
  if (primary.kind === "work-unit" || primary.kind === "transient" || primary.kind === "retired") {
    return { kind: "occupied", checkoutPath: primary.checkout.path, subject: primary.subject };
  }
  return {
    kind: "unsafe",
    checkoutPath: primary.checkout.path,
    reasons: primary.diagnostics.length === 0
      ? [`Primary checkout resolved as ${primary.kind}`]
      : primary.diagnostics.map((diagnostic) => diagnostic.code),
  };
}

function guardDuplicateMarkerClaims(rows: readonly DerivedCheckoutRow[], stateOffBranch: boolean): DerivedCheckoutRow[] {
  const holders = new Map<string, string[]>();
  for (const row of rows) {
    const key = row.markerGeneration === null ? undefined : markerClaimKey(row, stateOffBranch);
    if (key === undefined) continue;
    const paths = holders.get(key) ?? [];
    paths.push(row.checkout.path);
    holders.set(key, paths);
  }
  return rows.map(row => {
    const key = markerClaimKey(row, stateOffBranch), paths = key === undefined ? undefined : holders.get(key);
    return paths === undefined || paths.length < 2 ? row : { ...row, kind: "unresolved-checkout", context: null, actions: undefined,
      diagnostics: [...row.diagnostics, { code: "work-unit-locus-conflict",
        message: `Design unit '${row.subject?.key ?? "unknown"}' has multiple marker holders: ${paths.join(", ")}.`
          + " Inspect and release the stray checkout's claim." }] };
  });
}

function markerClaimKey(row: DerivedCheckoutRow, stateOffBranch: boolean): string | undefined {
  const subject = row.subject;
  if (subject?.kind !== "work-unit" || (stateOffBranch && row.kind === "retired" && subject.uid === undefined)) return undefined;
  return subject.uid === undefined ? `slug:${subject.key}` : `uid:${subject.uid}`;
}

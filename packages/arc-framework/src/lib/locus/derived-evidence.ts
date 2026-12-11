/** Bounded worktree-first evidence acquisition without record, lock, or process inputs. */

import { readStoreIdentityEvidence, type StoreIdentityEvidence } from "./store-identities.js";
import { readStoreWorkUnitEvidence } from "./store-work-unit-evidence.js";
import type { Store } from "../store/contract.js";
import { createProjectIdentityReader } from "../store/project-identity.js";
import { readdir, readFile } from "node:fs/promises";
import { basename, join } from "node:path";

import { parseMetaRecord } from "../active/meta-reader.js";
import {
  readTransientIdentitySnapshot,
  type TransientIdentitySnapshot,
} from "../errand/identity-snapshot.js";
import type { GitExec } from "../git/exec.js";
import type {
  RegisteredWorktree,
  RegisteredWorktreeScanResult,
} from "../git/worktree-roster.js";
import { scanRegisteredWorktrees } from "../git/worktree-roster.js";
import {
  decodeWorktreeMarkerOwnership,
  readWorktreeMarkerGeneration,
  type WorktreeMarkerGenerationReadResult,
} from "../git/worktree-marker.js";
import { digestBytes } from "../kernel/canonical/canonical-json.js";
import { canonicalLocalPath } from "../local-path-identity.js";
import {
  readArchivedWorkUnitMetaFromRef,
  readCompletedEvidenceFromRef,
  type ArchivedWorkUnitMetaRead,
  type CompletedEvidenceRead,
} from "../work-unit/completed-index.js";
import type { DormantMarkerGenerationEvidence } from "./derived-lifecycle-evidence.js";
import type { DormantCheckoutReadEvidence } from "./derived-reader.js";
import { readStoreCompletedEvidence } from "../store/lifecycle-completed.js";
import type { OccupancyMarker } from "./occupancy-marker.js";
import { readPrimarySafety } from "./primary-safety.js";
import type { PrimarySafetyProjection } from "./role-derivation.js";

/** Exact I/O surface permitted to feed the derived reader. */
export interface DerivedLocusEvidenceIO {
  store?: Store;
  projectId?: () => Promise<string>;
  archiveCadence?: "manual" | "with-integration";
  exec?: GitExec;
  baseBranch?: string;
  scanWorktrees(): Promise<RegisteredWorktreeScanResult>;
  listDirectory(path: string): Promise<string[]>;
  readArchivedMeta(checkoutPath: string, ref: string, slug: string): Promise<ArchivedWorkUnitMetaRead>;
  readText(path: string): Promise<string>;
  readMarker(path: string): Promise<WorktreeMarkerGenerationReadResult>;
  readIdentities(): Promise<TransientIdentitySnapshot>;
  readCompleted(): Promise<CompletedEvidenceRead>;
  readPrimarySafety(primaryPath: string): Promise<PrimarySafetyProjection>;
  canonicalizePath(path: string): Promise<string>;
}

/** Compose production worktree-derived evidence dependencies. */
export function createDerivedLocusEvidenceIO(options: {
  readonly exec: GitExec;
  readonly identity: string;
  readonly baseBranch: string;
  readonly store?: Store;
  readonly projectId?: () => Promise<string>;
  readonly archiveCadence?: "manual" | "with-integration";
}): DerivedLocusEvidenceIO {
  return {
    store: options.store, projectId: options.projectId, archiveCadence: options.archiveCadence,
    exec: options.exec, baseBranch: options.baseBranch,
    scanWorktrees: () => scanRegisteredWorktrees(options.exec),
    listDirectory: (path) => readdir(path),
    readArchivedMeta: async (checkoutPath, ref, slug) => {
      const exec = bindGitExec(options.exec, checkoutPath);
      const committed = await readArchivedWorkUnitMetaFromRef(exec, ref, slug);
      return committed.kind === "absent"
        ? readStagedArchivedWorkUnitMeta(exec, ref, slug)
        : committed;
    },
    readText: (path) => readFile(path, "utf8"),
    readMarker: readWorktreeMarkerGeneration,
    readIdentities: () => readTransientIdentitySnapshot({ exec: options.exec, identity: options.identity }),
    readCompleted: () => options.store?.capabilities.stateOffBranch ? readStoreCompletedEvidence(options.store)
      : readCompletedEvidenceFromRef(options.exec, options.baseBranch),
    readPrimarySafety: async (primaryPath) => {
      const result = await readPrimarySafety({
        primaryPath,
        baseBranch: options.baseBranch,
        exec: options.exec,
      });
      return result.kind === "complete"
        ? { kind: "complete", clean: result.clean, onBase: result.onBase }
        : { kind: "error", message: result.message };
    },
    canonicalizePath: (path) => canonicalLocalPath(path),
  };
}

/** One complete authority snapshot, or the topology failure that prevents any checkout projection. */
export type DerivedLocusEvidenceResult =
  | { readonly kind: "error"; readonly code: "git-topology-unavailable"; readonly message: string }
  | {
      readonly kind: "complete";
      readonly topology: Extract<RegisteredWorktreeScanResult, { ok: true }>;
      readonly checkouts: readonly DormantCheckoutReadEvidence[];
      readonly completed: CompletedEvidenceRead;
      readonly identities: TransientIdentitySnapshot;
      readonly identityAcquisitions?: StoreIdentityEvidence;
      readonly primarySafety: PrimarySafetyProjection;
    };

/** Acquire all and only the evidence accepted by the worktree-derived reader. */
export async function acquireDerivedLocusEvidence(options: {
  readonly identity: string;
  readonly io: DerivedLocusEvidenceIO;
}): Promise<DerivedLocusEvidenceResult> {
  let topology: RegisteredWorktreeScanResult;
  try {
    topology = await options.io.scanWorktrees();
  } catch (error) {
    return topologyFailure(error);
  }
  if (!topology.ok) return topologyFailure(topology.message);
  const io = options.io.store?.capabilities.stateOffBranch === true && options.io.projectId === undefined
    ? { ...options.io, projectId: createProjectIdentityReader(options.io.store) } : options.io;
  const inventoryError = io.store?.capabilities.stateOffBranch === true ? await workUnitInventoryFailure(io.store) : null;
  const primary = topology.worktrees.filter((worktree) => worktree.primary);
  const primaryPath = primary.length === 1 ? primary[0]?.path : undefined;
  const identityAcquisitions = io.store?.capabilities.stateOffBranch === true
    ? await readStoreIdentityEvidence(io.store, options.identity) : undefined;
  const [checkouts, completed, identities, primarySafety] = await Promise.all([
    Promise.all(topology.worktrees.map((worktree) => readCheckout(worktree, options.identity, io, inventoryError))),
    (io.store?.capabilities.stateOffBranch === true
      ? Promise.resolve<CompletedEvidenceRead>({ status: "available", records: new Map() })
      : options.io.readCompleted()).catch((error: unknown): CompletedEvidenceRead => {
      void error;
      return {
        status: "unavailable",
        reason: "archive-tree-read-failed",
      };
    }),
    (identityAcquisitions === undefined ? options.io.readIdentities() : Promise.resolve<TransientIdentitySnapshot>({ kind: "absent" })).catch((error: unknown): TransientIdentitySnapshot => ({
      kind: "error",
      stage: "tree",
      message: errorMessage(error),
    })),
    primaryPath === undefined
      ? Promise.resolve<PrimarySafetyProjection>({
          kind: "error",
          message: `Expected one registered primary checkout; found ${primary.length}`,
        })
      : options.io.readPrimarySafety(primaryPath).catch((error: unknown): PrimarySafetyProjection => ({
          kind: "error",
          message: errorMessage(error),
        })),
  ]);
  return { kind: "complete", topology, checkouts, completed, identities, primarySafety, identityAcquisitions };
}

async function readCheckout(
  worktree: RegisteredWorktree,
  identity: string,
  io: DerivedLocusEvidenceIO,
  inventoryError: string | null,
): Promise<DormantCheckoutReadEvidence> {
  if (io.store?.capabilities.stateOffBranch === true) return readStoreCheckout(worktree, identity, io, io.store, inventoryError);
  const roots = [
    join(worktree.path, ".arc", "active"),
    join(worktree.path, ".arc", "user", identity, "active"),
  ];
  const [marker, listings] = await Promise.all([
    io.readMarker(worktree.path).then(projectMarker, (error: unknown): DormantMarkerGenerationEvidence => ({
      kind: "error",
      reason: errorMessage(error),
    })),
    Promise.all(roots.map(async (path) => {
      try {
        return { kind: "listed" as const, path, names: await io.listDirectory(path) };
      } catch (error) {
        return errorCode(error) === "ENOENT"
          ? { kind: "listed" as const, path, names: [] as string[] }
          : { kind: "error" as const, path, message: errorMessage(error), names: [] as string[] };
      }
    })),
  ]);
  const metas = await Promise.all(listings.flatMap((listing) => listing.kind === "listed"
    ? listing.names
      .filter((name) => /^meta-.*\.md$/u.test(name))
      .map((name) => ({ name, path: join(listing.path, name) }))
    : [])
    .map(async ({ name, path }) => {
      try {
        return { kind: "read" as const, name, path, text: await io.readText(path) };
      } catch (error) {
        return { kind: "error" as const, name, path, message: errorMessage(error) };
      }
    }));
  const archivedSubject = marker.kind === "present" && marker.marker.createdFor.kind === "work-unit"
    ? marker.marker.createdFor.name
    : null;
  const archivedRoot = join(worktree.path, ".arc", "completed");
  const archivedRead = archivedSubject === null
    ? null
    : await io.readArchivedMeta(worktree.path, worktree.head, archivedSubject)
      .catch((error: unknown): ArchivedWorkUnitMetaRead => ({
        kind: "unreadable",
        reason: errorMessage(error),
      }));
  const archivedMetas = archivedRead?.kind === "read"
    ? [{
        kind: "read" as const,
        name: basename(archivedRead.path),
        path: join(worktree.path, archivedRead.path),
        text: archivedRead.text,
      }]
    : [];
  const archivedRootError = archivedRead?.kind === "duplicate"
    ? `Duplicate archived metadata paths: ${archivedRead.paths.join(", ")}`
    : archivedRead?.kind === "unreadable"
      ? archivedRead.reason
      : null;
  return {
    checkoutPath: worktree.path,
    marker,
    metaRoots: listings.map((listing) => listing.kind === "listed"
      ? { kind: "listed" as const, path: listing.path }
      : { kind: "error" as const, path: listing.path, message: listing.message }),
    metas,
    archivedMetaRoots: archivedSubject === null
      ? []
      : [archivedRootError === null
          ? { kind: "listed" as const, path: archivedRoot }
          : { kind: "error" as const, path: archivedRoot, message: archivedRootError }],
    archivedMetas,
  };
}

/** Admit only the exact indexed form produced by an uncommitted integration archive sweep. */
async function readStagedArchivedWorkUnitMeta(
  exec: GitExec,
  head: string,
  slug: string,
): Promise<ArchivedWorkUnitMetaRead> {
  const escapedSlug = slug.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
  const archivedPath = new RegExp(
    `^\\.arc/completed/[^/]+/\\d+_${escapedSlug}/meta-${escapedSlug}\\.md$`,
    "u",
  );
  let indexPaths: string[];
  try {
    const { stdout } = await exec("git", ["ls-files", "--cached", "-z", "--", ".arc/completed/"]);
    indexPaths = stdout.split("\0").filter((path) => archivedPath.test(path));
  } catch {
    return { kind: "unreadable", reason: "archive-index-read-failed" };
  }
  if (indexPaths.length === 0) return { kind: "absent" };
  if (indexPaths.length > 1) return { kind: "duplicate", paths: indexPaths.sort() };

  const path = indexPaths[0];
  if (path === undefined) return { kind: "absent" };
  const activePath = `.arc/active/meta-${slug}.md`;
  let activeIndex: string;
  let activeText: string;
  let archivedText: string;
  try {
    [
      { stdout: activeIndex },
      { stdout: activeText },
      { stdout: archivedText },
    ] = await Promise.all([
      exec("git", ["ls-files", "--cached", "-z", "--", `:(literal)${activePath}`]),
      exec("git", ["show", `${head}:${activePath}`]),
      exec("git", ["show", `:${path}`]),
    ]);
  } catch {
    return { kind: "unreadable", path, reason: "staged-archive-transition-read-failed" };
  }
  if (activeIndex !== "") {
    return { kind: "unreadable", path, reason: "staged-archive-source-remains-indexed" };
  }

  try {
    const active = parseMetaRecord(activeText);
    const archived = parseMetaRecord(archivedText);
    if (active.state !== "Integrating"
      || archived.state !== "Shipped"
      || active.owner === null
      || archived.owner !== active.owner
      || active.branch === null
      || archived.branch !== null
      || archived.candidateId !== active.candidateId
      || archived.taskList !== active.taskList) {
      return { kind: "unreadable", path, reason: "staged-archive-transition-mismatch" };
    }
  } catch {
    return { kind: "unreadable", path, reason: "staged-archive-meta-invalid" };
  }
  return { kind: "read", path, text: archivedText };
}

function bindGitExec(exec: GitExec, cwd: string): GitExec {
  return (command, args, options) => exec(command, args, {
    ...options,
    cwd: options?.cwd ?? cwd,
  });
}

function projectMarker(result: WorktreeMarkerGenerationReadResult): DormantMarkerGenerationEvidence {
  if (result.kind === "absent") return result;
  if (result.kind === "malformed") return { kind: "malformed", reason: result.message };
  const decoded = decodeWorktreeMarkerOwnership(result.marker);
  if (decoded.kind !== "current") {
    return { kind: "malformed", reason: `Marker ownership is ${decoded.reason}` };
  }
  const subject = decoded.subject;
  if (subject.kind === "branch") {
    return { kind: "malformed", reason: "Branch-only marker ownership has no session subject" };
  }
  if (subject.kind === "work-unit") {
    return { kind: "present", generation: digestBytes(result.bytes), marker: {
      spawnedByArc: result.marker.spawnedByArc,
      createdFor: { kind: "work-unit", name: subject.name, ...(subject.uid === undefined ? {} : { uid: subject.uid }) },
    } };
  }
  if (decoded.provisioning === null) {
    return { kind: "malformed", reason: "Transient marker ownership has no provisioning state" };
  }
  const common = {
    spawnedByArc: result.marker.spawnedByArc,
    provisioning: decoded.provisioning,
    ...parentCheckout(result.marker.parentCheckoutPath),
  };
  let marker: OccupancyMarker;
  if (subject.kind === "partial-errand") {
    const originEntry = result.marker.originEntry;
    const originEntrySourceDigest = result.marker.originEntrySourceDigest;
    const originEntryVersion = result.marker.originEntryVersion;
    marker = originEntry === undefined ? { ...common, createdFor: subject }
      : originEntryVersion !== undefined ? { ...common, createdFor: subject, originEntry, originEntryVersion }
        : originEntrySourceDigest !== undefined ? { ...common, createdFor: subject, originEntry, originEntrySourceDigest }
          : { ...common, createdFor: subject };
  } else {
    marker = { ...common, createdFor: subject };
  }
  return { kind: "present", marker, generation: digestBytes(result.bytes) };
}

function topologyFailure(error: unknown): Extract<DerivedLocusEvidenceResult, { kind: "error" }> {
  return { kind: "error", code: "git-topology-unavailable", message: errorMessage(error) };
}

function errorCode(error: unknown): string | undefined {
  return typeof error === "object" && error !== null && "code" in error && typeof error.code === "string"
    ? error.code
    : undefined;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function workUnitInventoryFailure(store: Store): Promise<string | null> {
  try {
    const listing = await store.list({ family: "work-item", kind: "work-item/meta" });
    if (listing.status === "refused") return `${listing.refusal.condition} ${listing.refusal.remedy.text}`;
    const result = listing.result;
    if (result.status === "unreadable") return `${result.condition} ${result.remedy.text}`;
    if (result.status === "complete" && (result.missed || result.diagnostics.length > 0))
      return `Design-unit inventory is incomplete: ${result.diagnostics.map(item =>
        `${item.condition} ${item.remedy.text}`).join("; ") || "records were missed"}`;
    return null;
  } catch (error) { return errorMessage(error); }
}

async function readStoreCheckout(worktree: RegisteredWorktree, identity: string, io: DerivedLocusEvidenceIO, store: Store,
  inventoryError: string | null): Promise<DormantCheckoutReadEvidence> {
  const observed = await io.readMarker(worktree.path).then(read => ({ marker: projectMarker(read),
    raw: read.kind === "present" ? read.marker : undefined }),
    (error: unknown) => ({ marker: { kind: "error" as const, reason: errorMessage(error) }, raw: undefined }));
  const marker = observed.marker;
  const husk = observed.raw?.husk;
  if (husk?.subject.kind === "work-unit" && marker.kind === "present" && marker.marker.createdFor.kind === "work-unit") {
    const subject = { kind: "work-unit" as const, key: husk.subject.name };
    const retiredMarker: DormantMarkerGenerationEvidence = { ...marker, marker: {
      spawnedByArc: marker.marker.spawnedByArc, createdFor: { kind: "work-unit", name: marker.marker.createdFor.name } } };
    return { checkoutPath: worktree.path, marker: retiredMarker, metaRoots: [], metas: [], workUnit: { kind: "terminal", subject,
      lifecycle: { kind: "present", subject, state: "retired", expectedTopology: {} } } };
  }
  const subject = marker.kind === "present" ? marker.marker.createdFor : null;
  const workUnit = inventoryError !== null ? { kind: "unreadable" as const, reason: inventoryError }
    : subject?.kind === "work-unit" && observed.raw !== undefined ? await readStoreWorkUnitEvidence({ store, slug: subject.name, uid: subject.uid, head: worktree.head,
        cwd: worktree.path, marker: observed.raw, identity,
        exec: io.exec, baseBranch: io.baseBranch, archiveCadence: io.archiveCadence, projectId: io.projectId })
      : { kind: "absent" as const };
  return { checkoutPath: worktree.path, marker, workUnit, metaRoots: [], metas: [] };
}

function parentCheckout(path: string | undefined): { parentCheckoutPath?: string } {
  return path === undefined ? {} : { parentCheckoutPath: path };
}

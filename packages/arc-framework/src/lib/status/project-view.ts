/**
 * project readiness view composer — renders `.arc/backlog/ROADMAP.md` from the
 * resolved project-readiness record graph.
 *
 * this is the file-writing counterpart to the shared status render primitive.
 * resolved records feed a lifecycle index; dependency satisfaction then follows
 * canonical lifecycle predicates before rows group into In Flight, Ready,
 * Blocked depth bands, and Parked.
 *
 * @module
 */

import { readdir, readFile } from "node:fs/promises";
import { basename } from "node:path";

import { validatePriority, validateState, type Priority, type WorkClass, type WorkUnitState } from "../kernel/schema/vocabulary.js";
import { parseMetaRecord } from "../active/meta-reader.js";
import type { MetaPause } from "../active/meta-schema.js";
import type { GitExec } from "../git/exec.js";
import { readGitBlobEntry } from "../io-context.js";
import { resolveWorkUnitPurposes, type WorkUnitArtifactReaders } from "./work-unit-purpose.js";
import { projectHorizonAdvisory } from "./project-horizon.js";
import {
  deriveInFlight,
  type DeriveInFlightResult,
  type InFlightEntry,
  type InFlightWarning,
  type InFlightWorkUnit,
} from "../git/in-flight-derivation.js";
import { SlugSchema } from "../kernel/index.js";
import { resolveArcPath } from "../layout/index.js";
import { branchToWorkUnitSlug } from "../work-unit/work-unit-slug.js";
import {
  buildLifecycleIndexFromRecords,
  collectLifecycleMetaFiles,
  compareLifecycleSources,
  type DirEntry,
  type LifecycleIndex,
  type LifecycleIndexFs,
} from "../work-unit/lifecycle-index.js";
import { resolveSlugQuery } from "../work-unit/lifecycle-query.js";
import type { TransitionOverlayCompositionInput } from "../work-unit/transition-overlay.js";

import { renderStatusTable, type StatusColumn, type StatusViewRow } from "./render.js";

/** directory-entry shape the shared lifecycle tier walk needs */
export type ProjectViewDirEntry = DirEntry;

/** filesystem seams for composing the project readiness view — the lifecycle index's seam */
export type ProjectViewFs = LifecycleIndexFs;

/** lifecycle tier represented by a project-readiness record */
export type ProjectReadinessLocation = "active" | "planned" | "provisional" | "completed";

/** source family that contributed a project-readiness record */
export type ProjectReadinessSourceKind =
  | "active-meta"
  | "backlog-stub"
  | "completed-index"
  | "in-flight-meta"
  | "store";

/** provenance for one source candidate that contributed to a merged record */
export interface ProjectReadinessRecordSource {
  kind: ProjectReadinessSourceKind;
  location: ProjectReadinessLocation;
  path?: string;
}

/** a candidate record before slug-keyed source precedence is applied */
export interface ProjectReadinessRecordCandidate {
  slug: string;
  location: ProjectReadinessLocation;
  state: WorkUnitState;
  owner?: string;
  priority: Priority;
  dependsOn: string[];
  cohort?: string;
  source?: ProjectReadinessRecordSource;
  scheduling?: "parked";
  class?: WorkClass | "[TBD]";
  pause?: MetaPause;
}

/** one resolved project-readiness record after source precedence is applied */
export interface ProjectReadinessRecord extends ProjectReadinessRecordCandidate {
  source: ProjectReadinessRecordSource;
  sources: readonly ProjectReadinessRecordSource[];
  scheduling?: "parked";
  /** optional derived thesis; populated only when requested by the caller */
  purpose?: string | null;
}

/** one losslessly retained record candidate before slug-keyed view merging */
export interface ProjectReadinessAcceptedCandidate {
  slug: string;
  path: string;
  lifecycleLocation: ProjectReadinessLocation;
  record: ProjectReadinessRecord;
}

/** why one discovered project record could not enter candidate composition */
export type ProjectReadinessRejectedReason = "unreadable" | "malformed" | "unsupported-lifecycle";

/** typed source evidence for one project record rejected before view merging */
export interface ProjectReadinessRejectedRecord {
  slugHint: string | null;
  path: string;
  locus: string;
  reason: ProjectReadinessRejectedReason;
}

/** derivation warning facts the pure composer can elevate into the render */
export interface ProjectReadinessDerivationWarning {
  code: "stale-location-dropped" | "stale-location-shadow";
  workUnit?: string;
  rendered: string;
}

/** structured composer warning codes returned alongside the project view */
export type ProjectReadinessWarningCode =
  | "dangling-dependency"
  | "oracle-degraded"
  | "stale-location-unshipped"
  | "dependency-retired"
  | "store-read-failed"
  | "listing-diagnostic"
  | "pull-incomplete"
  | "pull-notice"
  | "slug-clash";

/** a project-readiness warning produced from dependency or provenance classification */
export interface ProjectReadinessWarning {
  code: ProjectReadinessWarningCode;
  workUnit?: string;
  dependency?: string;
  rendered: string;
}

/** acquired dependency identity, including a current primary that supersedes an archived namesake */
export type ProjectDependencyResolution =
  | { kind: "listed"; slug: string }
  /** exact generation outside the standing graph; its namesake supplies no classification or depth */
  | { kind: "verdict"; slug: string; satisfied: boolean }
  | { kind: "unsatisfied"; warning?: ProjectReadinessWarning };
/** resolutions keyed first by the dependent, then by the edge exactly as written */
export type ProjectDependencyResolutions = ReadonlyMap<string, ReadonlyMap<string, ProjectDependencyResolution>>;

/** dependency satisfaction fact computed from lifecycle classification */
export type ProjectDependencySatisfaction = "satisfied" | "unsatisfied";

/** readiness verdict supplied by the configured readiness provider */
export type ProjectReadinessVerdict = "ready" | "blocked";

/** batch readiness provider contract: records in, per-slug verdicts out */
export interface ProjectReadinessProvider {
  resolve(records: readonly ProjectReadinessRecord[]): ReadonlyMap<string, ProjectReadinessVerdict>;
}

/** per-record facts the render layer consumes to build readiness tiers */
export interface ProjectReadinessFact {
  slug: string;
  purpose: string | null;
  owner: string | null;
  state: ReturnType<typeof resolveSlugQuery>["state"];
  position: ReturnType<typeof resolveSlugQuery>["position"];
  horizonAdvisory: string | null;
  dependencySatisfaction: ProjectDependencySatisfaction;
  readiness: ProjectReadinessVerdict;
  unsatisfiedDependencies: readonly string[];
}

/** resolver output consumed by {@link composeProjectReadinessView} */
export interface ProjectReadinessViewInput {
  title: string;
  records: ProjectReadinessRecord[];
  derivationWarnings: ProjectReadinessDerivationWarning[];
  sourceWarnings: ProjectReadinessWarning[];
  /** whether the resolver observed changing in-flight inputs during derivation */
  indeterminate: boolean;
}

/** shared tree + oracle record composition before render-specific warning projection */
export interface ProjectReadinessCompositionResult {
  /** ordered unmerged candidates; duplicate slugs remain distinct */
  acceptedCandidates: ProjectReadinessAcceptedCandidate[];
  /** discovered records that could not enter the ordinary merged view */
  rejectedRecords: ProjectReadinessRejectedRecord[];
  records: ProjectReadinessRecord[];
  /** resolved records contributed by the current tracked tree before oracle composition */
  treeRecords: ProjectReadinessRecord[];
  derivationWarnings: ProjectReadinessDerivationWarning[];
  sourceWarnings: ProjectReadinessWarning[];
  indeterminate: boolean;
  /** native oracle result retained for non-render consumers; absent on tree-only composition */
  oracleResult: DeriveInFlightResult | null;
  /** ordinary merged projection retained beside the lossless evidence */
  view: ProjectReadinessViewInput;
}

/** checked-out branch whose staged tree record supersedes its own at-ref candidate */
export interface ProjectReadinessProspectiveInput {
  currentBranch: string;
}

/** shared in-flight oracle inputs for project-readiness renders */
interface ProjectReadinessOracleOptionsBase {
  exec: GitExec;
  baseBranch?: string;
  errandSlugByBranch?: ReadonlyMap<string, string>;
  /**
   * whether the errand-record read that produced `errandSlugByBranch` was
   * complete. when `false`, record-less branches degrade to
   * `classification-unavailable` rather than `no-record-or-meta`. defaults to
   * true inside the derivation when omitted.
   */
  errandRecordsComplete?: boolean;
  parkedSlugs?: ReadonlySet<string>;
  timeoutMs?: number;
}

/** in-flight oracle inputs with an explicit acquisition policy */
export type ProjectReadinessOracleOptions = ProjectReadinessOracleOptionsBase & (
  | { acquisitionPolicy: "local"; suppliedResult?: never }
  | { acquisitionPolicy: "passive-live"; suppliedResult?: never }
  | { acquisitionPolicy: "materialized-live"; suppliedResult: DeriveInFlightResult }
);

/** local-ref oracle inputs for tracked project-readiness renders */
export type ProjectReadinessLocalRefsOptions = ProjectReadinessOracleOptionsBase & {
  acquisitionPolicy?: "local";
};

/** options for the tree-backed resolver */
export interface ResolveProjectReadinessViewInputOptions {
  /** repository root containing `.arc/` */
  cwd: string;
  /** optional H1 text without the leading `#`; omitted uses the renderer default */
  title?: string;
  /** injectable filesystem for tests and handler-owned I/O contexts */
  fs?: ProjectViewFs;
  /** opt into artifact reads for typed status listings; Markdown-only callers leave this off */
  includePurpose?: boolean;
  /** local-only ref reader used by the optional purpose pass */
  readAtRef?: WorkUnitArtifactReaders["readAtRef"];
  /** optional local-ref oracle input to merge at-ref active metas into the record set */
  localRefs?: ProjectReadinessLocalRefsOptions;
  /** optional in-flight oracle input to merge at-ref active metas into the record set */
  oracle?: ProjectReadinessOracleOptions;
  /** treat this staged tree as authoritative for the checked-out branch's own work unit */
  prospective?: ProjectReadinessProspectiveInput;
  /** optional exact transition suppressions, orthogonal to staged-tree precedence */
  transitionOverlays?: readonly TransitionOverlayCompositionInput[];
}

/** structured freshness stamp rendered in the view header */
export interface ProjectReadinessRenderStamp {
  ref: string;
  scope?: string;
  liveView?: string;
}

/** options for resolving a project-readiness freshness stamp */
export interface ResolveProjectReadinessRenderStampOptions {
  exec: GitExec;
  cwd: string;
  scope?: string;
  liveView?: string;
}

/** options for {@link composeProjectReadinessView} */
export interface ComposeProjectReadinessViewOptions {
  /** optional repository-file freshness marker to print in the header */
  renderedRef?: string | ProjectReadinessRenderStamp;
  /** h1 text without the leading `#` */
  title: string;
  /** already-resolved project-readiness records */
  records: readonly ProjectReadinessRecord[];
  /** source warnings from the resolver or oracle */
  sourceWarnings?: readonly ProjectReadinessWarning[];
  /** derivation warnings to classify against the same lifecycle index */
  derivationWarnings?: readonly ProjectReadinessDerivationWarning[];
  /** whether the source snapshot was indeterminate even if no source warning was supplied */
  indeterminate?: boolean;
  /** readiness provider; omitted uses dependency satisfaction as readiness */
  readinessProvider?: ProjectReadinessProvider;
  /** acquired meanings of edges absent from this record graph */
  dependencyResolutions?: ProjectDependencyResolutions;
  /** marks acquired from the pause-marking function, never computed by the composer */
  pausedMarks?: ReadonlyMap<string, ProjectReadinessPauseMarks>;
  /** a finished section to print above the tiers */
  opening?: string;
}

/** render result plus structured warnings for the caller to surface separately */
export interface ProjectReadinessViewResult {
  markdown: string;
  warnings: ProjectReadinessWarning[];
  facts: ProjectReadinessFact[];
}

/** a blocked planned row plus the unresolved edges it displays */
interface BlockedRow {
  row: StatusViewRow;
  resolvedTargets: string[];
}

interface DependencyClassification {
  unsatisfiedBySlug: ReadonlyMap<string, readonly string[]>;
  resolvedTargetsBySlug: ReadonlyMap<string, readonly string[]>;
  warnings: ProjectReadinessWarning[];
}

const META_FILE_RE = /^meta-(.+)\.md$/u;
/** default title shared by repository and store-backed project views */
export const PROJECT_READINESS_TITLE = "Roadmap: Project Status";
const INDETERMINATE_ORACLE_WARNING: ProjectReadinessWarning = {
  code: "oracle-degraded",
  rendered: "In-flight inputs were indeterminate during derivation; rendering project view from a degraded snapshot.",
};

export const PROJECT_IN_FLIGHT_COLUMNS = [
  "state",
  "workUnit",
  "priority",
  "owner",
  "dependsOn",
  "cohort",
] as const satisfies readonly StatusColumn[];

export const PROJECT_READINESS_COLUMNS = [
  "workUnit",
  "priority",
  "owner",
  "dependsOn",
  "cohort",
] as const satisfies readonly StatusColumn[];

/** pause rows retain the in-flight columns before their durable waiting context */
export const PROJECT_PAUSED_COLUMNS = [
  ...PROJECT_IN_FLIGHT_COLUMNS, "pauseReason", "pauseWaitsOn", "pauseOpen", "pauseMark",
] as const satisfies readonly StatusColumn[];

const DEFAULT_FS: ProjectViewFs = {
  readdir: (path) => readdir(path, { withFileTypes: true }),
  readFile: (path) => readFile(path, "utf8"),
};

/** resolve the standard render stamp for tracked and live project-readiness views */
export async function resolveProjectReadinessRenderStamp(
  options: ResolveProjectReadinessRenderStampOptions,
): Promise<ProjectReadinessRenderStamp> {
  let ref: string;
  try {
    const { stdout } = await options.exec("git", ["rev-parse", "--short", "HEAD"], { cwd: options.cwd });
    ref = stdout.trim() || "working tree";
  } catch {
    ref = "working tree";
  }
  return {
    ref,
    ...(options.scope !== undefined ? { scope: options.scope } : {}),
    ...(options.liveView !== undefined ? { liveView: options.liveView } : {}),
  };
}

/** resolve the canonical slug from a meta filename */
function slugOf(path: string): string {
  return META_FILE_RE.exec(basename(path))?.[1] ?? basename(path);
}

function slugHintOf(path: string): string | null {
  return META_FILE_RE.exec(basename(path))?.[1] ?? null;
}

function sourceKindFor(location: ProjectReadinessLocation): ProjectReadinessSourceKind {
  switch (location) {
    case "active":
      return "active-meta";
    case "planned":
    case "provisional":
      return "backlog-stub";
    case "completed":
      return "completed-index";
  }
}

function sourceFor(location: ProjectReadinessLocation, path: string | undefined): ProjectReadinessRecordSource {
  return {
    kind: sourceKindFor(location),
    location,
    ...(path !== undefined ? { path } : {}),
  };
}

/** parse one meta into the renderer's compact project-view row shape */
async function readProjectMeta(
  fs: ProjectViewFs,
  location: ProjectReadinessLocation,
  path: string,
): Promise<
  | { kind: "accepted"; record: ProjectReadinessRecordCandidate }
  | { kind: "rejected"; record: ProjectReadinessRejectedRecord }
> {
  let content: string;
  try {
    content = await fs.readFile(path);
  } catch {
    return {
      kind: "rejected",
      record: { slugHint: slugHintOf(path), path, locus: "read", reason: "unreadable" },
    };
  }

  let record;
  try {
    record = parseMetaRecord(content);
  } catch {
    return {
      kind: "rejected",
      record: { slugHint: slugHintOf(path), path, locus: "meta", reason: "malformed" },
    };
  }

  const state = validateState(record.state);
  if (state === "unknown") {
    return {
      kind: "rejected",
      record: { slugHint: slugHintOf(path), path, locus: "State", reason: "unsupported-lifecycle" },
    };
  }

  return {
    kind: "accepted",
    record: {
      slug: slugOf(path),
      location,
      state,
      ...(record.owner !== null ? { owner: record.owner } : {}),
      priority: validatePriority(record.priority),
      dependsOn: record.dependsOn,
      ...(record.cohort !== null ? { cohort: record.cohort } : {}),
      source: sourceFor(location, path),
    },
  };
}

/** load lifecycle-tier metas from disk into unmerged record candidates */
async function loadProjectRecords(
  cwd: string,
  fs: ProjectViewFs,
): Promise<{
  candidates: ProjectReadinessRecordCandidate[];
  rejectedRecords: ProjectReadinessRejectedRecord[];
}> {
  const metas: ProjectReadinessRecordCandidate[] = [];
  const rejectedRecords: ProjectReadinessRejectedRecord[] = [];
  for (const { location, path } of await collectLifecycleMetaFiles(cwd, fs)) {
    const meta = await readProjectMeta(fs, location, path);
    if (meta.kind === "accepted") metas.push(meta.record);
    else rejectedRecords.push(meta.record);
  }
  return { candidates: metas, rejectedRecords };
}

function compareCandidates(
  left: ProjectReadinessRecordCandidate,
  right: ProjectReadinessRecordCandidate,
): number {
  return compareLifecycleSources(
    { location: left.location, path: sourcePathOf(left) },
    { location: right.location, path: sourcePathOf(right) },
  );
}

function sourcePathOf(candidate: ProjectReadinessRecordCandidate): string {
  return candidate.source?.path ?? `${candidate.location}/${candidate.slug}`;
}

function acceptedCandidateOf(candidate: ProjectReadinessRecordCandidate): ProjectReadinessAcceptedCandidate {
  const source = candidate.source ?? sourceFor(candidate.location, undefined);
  return {
    slug: candidate.slug,
    path: source.path ?? `${candidate.location}/${candidate.slug}`,
    lifecycleLocation: candidate.location,
    record: {
      ...candidate,
      source,
      sources: [source],
    },
  };
}

function isParkedPointer(candidate: ProjectReadinessRecordCandidate): boolean {
  return candidate.scheduling === "parked" || (candidate.location === "planned" && candidate.state === "Active");
}

function isBranchObservation(candidate: ProjectReadinessRecordCandidate): boolean {
  return candidate.source?.kind === "in-flight-meta";
}

function isTerminalOperationalRecord(candidate: ProjectReadinessRecordCandidate): boolean {
  return candidate.location === "completed" && candidate.state === "Shipped";
}

function firstByExistingPrecedence(
  candidates: readonly ProjectReadinessRecordCandidate[],
): ProjectReadinessRecordCandidate | undefined {
  return [...candidates].sort(compareCandidates)[0];
}

function selectRecordCandidate(
  group: readonly ProjectReadinessRecordCandidate[],
): ProjectReadinessRecordCandidate {
  const operational = firstByExistingPrecedence(group.filter((candidate) => !isBranchObservation(candidate)));
  const observed = firstByExistingPrecedence(group.filter(isBranchObservation));
  if (operational === undefined) {
    if (observed === undefined) throw new Error("project-readiness merge requires a non-empty group");
    return observed;
  }
  if (operational.location === "active" || isTerminalOperationalRecord(operational)) return operational;
  return observed ?? operational;
}

/**
 * merge source candidates into one slug-keyed project-readiness record set.
 *
 * operational records first resolve through their existing lifecycle precedence. a
 * branch-observed meta may supplement a backlog-only or absent operational record,
 * but cannot resurrect a terminal Shipped record. parking remains an axis overlay
 * except when the authoritative winner is terminal.
 */
export function mergeProjectReadinessRecords(
  candidates: readonly ProjectReadinessRecordCandidate[],
): ProjectReadinessRecord[] {
  const groups = new Map<string, ProjectReadinessRecordCandidate[]>();
  for (const candidate of candidates) {
    groups.set(candidate.slug, [...(groups.get(candidate.slug) ?? []), candidate]);
  }

  return [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([, group]) => {
      const ordered = [...group].sort(compareCandidates);
      const winner = selectRecordCandidate(group);
      const sources = [winner, ...ordered.filter((candidate) => candidate !== winner)]
        .map((candidate) => candidate.source ?? sourceFor(candidate.location, undefined));
      const parked = !isTerminalOperationalRecord(winner) && group.some(isParkedPointer);
      const source = winner.source ?? sourceFor(winner.location, undefined);
      return {
        ...winner,
        source,
        sources,
        ...(parked ? { location: "planned" as const, scheduling: "parked" as const } : {}),
      };
    });
}

/** resolve the project-readiness view title from render inputs only */
function resolveTitle(title: string | undefined): string {
  return title ?? PROJECT_READINESS_TITLE;
}

function selectedRefFor(entry: InFlightWorkUnit): string {
  return entry.provenance?.find((candidate) => candidate.selected)?.ref ?? entry.branch;
}

function inFlightEntryToCandidate(entry: InFlightEntry): ProjectReadinessRecordCandidate | null {
  if (entry.kind !== "work-unit") return null;
  const state = validateState(entry.state);
  if (state === "unknown") return null;
  const ref = selectedRefFor(entry);
  const metaPath = resolveArcPath({
    kind: "work-unit-artifact",
    placement: { kind: "active", scope: { kind: "project" } },
    slug: SlugSchema.parse(entry.name),
    artifact: "meta",
  });
  return {
    slug: entry.name,
    location: "active",
    state,
    ...(entry.owner !== undefined ? { owner: entry.owner } : {}),
    priority: validatePriority(entry.priority ?? null),
    dependsOn: [...entry.dependsOn],
    ...(entry.cohort !== undefined ? { cohort: entry.cohort } : {}),
    source: { kind: "in-flight-meta", location: "active", path: `${ref}:${metaPath}` },
    ...(entry.scheduling === "parked" ? { scheduling: "parked" as const } : {}),
  };
}

function sourceWarningFromInFlight(warning: InFlightWarning): ProjectReadinessWarning {
  return {
    code: "oracle-degraded",
    ...(warning.workUnit !== undefined ? { workUnit: warning.workUnit } : {}),
    rendered: warning.rendered,
  };
}

function staleWarningFromInFlight(warning: InFlightWarning): ProjectReadinessDerivationWarning | null {
  if (warning.code !== "stale-location-dropped" && warning.code !== "stale-location-shadow") {
    return null;
  }
  return {
    code: warning.code,
    ...(warning.workUnit !== undefined ? { workUnit: warning.workUnit } : {}),
    rendered: warning.rendered,
  };
}

function appendIndeterminateOracleWarning(
  warnings: readonly ProjectReadinessWarning[],
  indeterminate: boolean,
  hasSpecificIndeterminateWarning: boolean,
): ProjectReadinessWarning[] {
  const renderedAlready = warnings.some((warning) =>
    warning.rendered === INDETERMINATE_ORACLE_WARNING.rendered
    || /indeterminate|changed during derivation/iu.test(warning.rendered));
  return indeterminate && !hasSpecificIndeterminateWarning && !renderedAlready
    ? [...warnings, INDETERMINATE_ORACLE_WARNING]
    : [...warnings];
}

async function resolveOracleCandidates(
  options: ProjectReadinessOracleOptions | undefined,
  prospective?: ProjectReadinessProspectiveInput & { stagedSlugs: ReadonlySet<string> },
  transitionOverlays?: readonly TransitionOverlayCompositionInput[],
): Promise<{
  candidates: ProjectReadinessRecordCandidate[];
  derivationWarnings: ProjectReadinessDerivationWarning[];
  sourceWarnings: ProjectReadinessWarning[];
  rejectedRecords: ProjectReadinessRejectedRecord[];
  indeterminate: boolean;
  result: DeriveInFlightResult | null;
}> {
  if (options === undefined) {
    return {
      candidates: [],
      derivationWarnings: [],
      sourceWarnings: [],
      rejectedRecords: [],
      indeterminate: false,
      result: null,
    };
  }
  const result = options.acquisitionPolicy === "materialized-live"
    ? options.suppliedResult
    : await deriveInFlight({
      exec: options.exec,
      localOnly: options.acquisitionPolicy === "local",
      expandLiveOnly: false,
      baseBranch: options.baseBranch,
      timeoutMs: options.timeoutMs,
      identity: null,
      teamMode: false,
      errandSlugByBranch: options.errandSlugByBranch,
      errandRecordsComplete: options.errandRecordsComplete,
      parkedSlugs: options.parkedSlugs,
    });
  const hasTransitionOverlays = transitionOverlays !== undefined && transitionOverlays.length > 0;
  const entries = prospective === undefined && !hasTransitionOverlays
    ? result.entries
    : result.entries.filter((entry) =>
        entry.kind !== "work-unit"
        || !(
          (
            prospective !== undefined
            && entry.branch === prospective.currentBranch
            && prospective.stagedSlugs.has(entry.name)
          )
          || transitionOverlays?.some(
            (overlay) => entry.branch === overlay.sourceBranch && entry.name === overlay.origin,
          ) === true
        ));
  const warnings = prospective === undefined && !hasTransitionOverlays
    ? result.warnings
    : result.warnings.filter((warning) => {
        const warningSlug = warning.branch === undefined ? null : branchToWorkUnitSlug(warning.branch);
        return !(
          (
            warning.code === "branch-residue"
            && prospective !== undefined
            && warning.branch === prospective.currentBranch
            && warningSlug !== null
            && prospective.stagedSlugs.has(warningSlug)
          )
          || transitionOverlays?.some(
            (overlay) => warning.branch === overlay.sourceBranch && warningSlug === overlay.origin,
          ) === true
        );
      });
  const composedResult = entries === result.entries && warnings === result.warnings
    ? result
    : { ...result, entries, warnings };
  const candidates = entries
    .map(inFlightEntryToCandidate)
    .filter((candidate): candidate is ProjectReadinessRecordCandidate => candidate !== null);
  const derivationWarnings: ProjectReadinessDerivationWarning[] = [];
  const sourceWarnings: ProjectReadinessWarning[] = [];
  const rejectedRecords: ProjectReadinessRejectedRecord[] = [];
  let hasIndeterminateSourceWarning = false;
  for (const warning of warnings) {
    if (warning.code === "input-snapshot-disagreement") hasIndeterminateSourceWarning = true;
    const stale = staleWarningFromInFlight(warning);
    if (stale === null) sourceWarnings.push(sourceWarningFromInFlight(warning));
    else derivationWarnings.push(stale);
    const reason = warning.code === "meta-read-failed"
      ? "unreadable"
      : warning.code === "meta-malformed"
        ? "malformed"
        : warning.code === "state-unrecognized"
          ? "unsupported-lifecycle"
          : null;
    if (reason !== null) {
      const rawSlugHint = warning.workUnit ?? (
        warning.branch === undefined ? null : branchToWorkUnitSlug(warning.branch)
      );
      const parsedSlugHint = rawSlugHint === null ? null : SlugSchema.safeParse(rawSlugHint);
      const slugHint = parsedSlugHint?.success === true ? parsedSlugHint.data : null;
      const metaPath = slugHint === null
        ? "[unknown-meta]"
        : resolveArcPath({
            kind: "work-unit-artifact",
            placement: { kind: "active", scope: { kind: "project" } },
            slug: slugHint,
            artifact: "meta",
          });
      rejectedRecords.push({
        slugHint,
        path: warning.branch === undefined ? metaPath : `${warning.branch}:${metaPath}`,
        locus: warning.code,
        reason,
      });
    }
  }
  if (options.acquisitionPolicy !== "local" && !result.reachable) {
    sourceWarnings.unshift({
      code: "oracle-degraded",
      rendered: "Remote unreachable; rendering project view from local refs only.",
    });
  }
  const indeterminate = inFlightResultIndeterminate(composedResult);
  return {
    candidates,
    derivationWarnings,
    sourceWarnings: appendIndeterminateOracleWarning(sourceWarnings, indeterminate, hasIndeterminateSourceWarning),
    rejectedRecords,
    indeterminate: indeterminate || rejectedRecords.some(({ slugHint }) => slugHint === null),
    result: composedResult,
  };
}

function inFlightResultIndeterminate(result: Awaited<ReturnType<typeof deriveInFlight>>): boolean {
  return Boolean(result.marks?.includes("indeterminate"))
    || result.entries.some((entry) => entry.marks?.includes("indeterminate") ?? false)
    || result.warnings.some((warning) => warning.code === "input-snapshot-disagreement");
}

function oracleOptionsFor(options: ResolveProjectReadinessViewInputOptions): ProjectReadinessOracleOptions | undefined {
  // `oracle` is the full live/local input contract; `localRefs` is only the tracked-render shorthand
  if (options.oracle !== undefined) return options.oracle;
  if (options.localRefs === undefined) return undefined;
  return { ...options.localRefs, acquisitionPolicy: "local" };
}

/** resolve the shared tree + oracle record set used by project rendering and lifecycle queries */
export async function resolveProjectReadinessComposition(
  options: ResolveProjectReadinessViewInputOptions,
): Promise<ProjectReadinessCompositionResult> {
  const fs = options.fs ?? DEFAULT_FS;
  const tree = await loadProjectRecords(options.cwd, fs);
  const configuredOracle = oracleOptionsFor(options);
  const parkedSlugs = configuredOracle?.parkedSlugs ?? new Set(
    tree.candidates.filter(isParkedPointer).map((record) => record.slug),
  );
  const localRefs = await resolveOracleCandidates(
    configuredOracle === undefined
      ? undefined
      : { ...configuredOracle, parkedSlugs },
    options.prospective === undefined
      ? undefined
      : {
          ...options.prospective,
          stagedSlugs: new Set(tree.candidates.map((record) => record.slug)),
        },
    options.transitionOverlays,
  );
  const candidates = [...tree.candidates, ...localRefs.candidates];
  const rejectedRecords = [...tree.rejectedRecords, ...localRefs.rejectedRecords];
  const indeterminate = localRefs.indeterminate || rejectedRecords.some(({ slugHint }) => slugHint === null);
  const records = mergeProjectReadinessRecords(candidates);
  const treeRecords = mergeProjectReadinessRecords(tree.candidates);
  const derivationWarnings = localRefs.derivationWarnings;
  const sourceWarnings = localRefs.sourceWarnings;
  return {
    acceptedCandidates: candidates.map(acceptedCandidateOf),
    rejectedRecords,
    records,
    treeRecords,
    derivationWarnings,
    sourceWarnings,
    indeterminate,
    oracleResult: localRefs.result,
    view: {
      title: resolveTitle(options.title),
      records,
      derivationWarnings,
      sourceWarnings,
      indeterminate,
    },
  };
}

/** resolve tree-backed records and the title read into a compose-ready input */
export async function resolveProjectReadinessViewInput(
  options: ResolveProjectReadinessViewInputOptions,
): Promise<ProjectReadinessViewInput> {
  const composition = await resolveProjectReadinessComposition(options);
  if (options.includePurpose !== true) return composition.view;
  const records = await resolveWorkUnitPurposes(composition.records, {
    fs: options.fs ?? DEFAULT_FS,
    readAtRef: options.readAtRef ?? ((ref, path) => readGitBlobEntry(options.cwd, ref, path, { objectAccess: "local-only" })),
  });
  return { ...composition.view, records };
}

function lifecycleIndexFromRecords(records: readonly ProjectReadinessRecord[]): LifecycleIndex {
  return buildLifecycleIndexFromRecords(
    records.map((record) => ({
      slug: record.slug,
      state: record.state,
      location: record.location,
      cohort: record.cohort ?? null,
      dependsOn: record.dependsOn,
      path: record.source.path,
    })),
  );
}

interface DependencyEdgeClassification {
  satisfied: boolean;
  resolvedTarget?: string;
  warning?: ProjectReadinessWarning;
}

/** report an unsatisfied edge whose current target is no work unit */
export function missingDependencyWarning(dependent: string, dependency: string): ProjectReadinessWarning {
  return { code: "dangling-dependency", workUnit: dependent, dependency,
    rendered: `\`${dependent}\` depends on missing design unit \`${dependency}\`; treating the edge as blocked.` };
}

function classifyDependencyEdge(dependent: string, dependency: string, index: LifecycleIndex,
  resolutions?: ProjectDependencyResolutions): DependencyEdgeClassification {
  const resolution = resolutions?.get(dependent)?.get(dependency);
  if (resolution === undefined) {
    const listed = resolveSlugQuery(index, dependency);
    return listed.state !== "nonexistent" ? { satisfied: listed.shipped, resolvedTarget: dependency }
      : { satisfied: false, resolvedTarget: dependency, warning: missingDependencyWarning(dependent, dependency) };
  }
  switch (resolution.kind) {
    case "verdict": return { satisfied: resolution.satisfied };
    case "unsatisfied": return { satisfied: false, ...(resolution.warning === undefined ? {} : { warning: resolution.warning }) };
    case "listed": {
      const target = resolveSlugQuery(index, resolution.slug);
      return { satisfied: target.shipped, resolvedTarget: resolution.slug,
        ...(target.state === "nonexistent" ? { warning: missingDependencyWarning(dependent, dependency) } : {}) };
    }
  }
}

function classifyDependencies(
  records: readonly ProjectReadinessRecord[],
  index: LifecycleIndex,
  resolutions?: ProjectDependencyResolutions,
): DependencyClassification {
  const warnings: ProjectReadinessWarning[] = [];
  const warned = new Set<string>();
  const unsatisfiedBySlug = new Map<string, string[]>();
  const resolvedTargetsBySlug = new Map<string, string[]>();
  for (const record of records) {
    const unsatisfied: string[] = [], targets: string[] = [];
    for (const dep of record.dependsOn) {
      const edge = classifyDependencyEdge(record.slug, dep, index, resolutions);
      if (edge.satisfied) continue;
      unsatisfied.push(dep);
      if (edge.resolvedTarget !== undefined) targets.push(edge.resolvedTarget);
      const key = `${record.slug}\0${dep}`;
      if (edge.warning !== undefined && !warned.has(key)) {
        warned.add(key);
        warnings.push(edge.warning);
      }
    }
    unsatisfiedBySlug.set(record.slug, unsatisfied);
    resolvedTargetsBySlug.set(record.slug, targets);
  }
  return { unsatisfiedBySlug, resolvedTargetsBySlug, warnings };
}

function elevatedDerivationWarnings(
  warnings: readonly ProjectReadinessDerivationWarning[],
  index: LifecycleIndex,
): ProjectReadinessWarning[] {
  return warnings.flatMap((warning): ProjectReadinessWarning[] => {
    if (warning.workUnit === undefined) return [];
    const query = resolveSlugQuery(index, warning.workUnit);
    if (query.shipped) return [];
    return [
      {
        code: "stale-location-unshipped",
        workUnit: warning.workUnit,
        rendered: `${warning.rendered} Design unit \`${warning.workUnit}\` has not shipped; treating the view as degraded.`,
      },
    ];
  });
}

function dependencyReadiness(records: readonly ProjectReadinessRecord[], classification: DependencyClassification): ReadonlyMap<string, ProjectReadinessVerdict> {
  return new Map(records.map(record => [record.slug, unsatisfiedFor(classification, record.slug).length === 0 ? "ready" : "blocked"]));
}

/** default provider: a record is ready exactly when all dependency edges are satisfied */
export const depsOnlyReadinessProvider: ProjectReadinessProvider = {
  resolve(records) {
    return dependencyReadiness(records, classifyDependencies(records, lifecycleIndexFromRecords(records)));
  },
};

/** build a render row from a resolved record, filtering dependency display to unsatisfied edges */
function rowOf(
  record: ProjectReadinessRecord,
  unsatisfiedDeps: readonly string[],
  includeState: boolean,
): StatusViewRow {
  return {
    workUnit: record.slug,
    ...(includeState ? { state: `\`${record.state}\`` } : {}),
    priority: record.priority,
    ...(record.owner !== undefined ? { owner: record.owner } : {}),
    dependsOn: [...unsatisfiedDeps],
    ...(record.cohort !== undefined ? { cohort: record.cohort } : {}),
  };
}

function unsatisfiedFor(classification: DependencyClassification, slug: string): readonly string[] {
  return classification.unsatisfiedBySlug.get(slug) ?? [];
}

function readinessFor(
  verdicts: ReadonlyMap<string, ProjectReadinessVerdict>,
  slug: string,
): ProjectReadinessVerdict {
  return verdicts.get(slug) ?? "blocked";
}

function factsFor(
  records: readonly ProjectReadinessRecord[],
  classification: DependencyClassification,
  readiness: ReadonlyMap<string, ProjectReadinessVerdict>,
  index: LifecycleIndex,
): ProjectReadinessFact[] {
  return records.map((record) => {
    const unsatisfiedDependencies = unsatisfiedFor(classification, record.slug);
    const query = resolveSlugQuery(index, record.slug);
    return {
      slug: record.slug,
      purpose: record.purpose ?? null,
      owner: record.owner ?? null,
      state: query.state,
      position: query.position,
      horizonAdvisory: projectHorizonAdvisory(record, query.state),
      dependencySatisfaction: unsatisfiedDependencies.length === 0 ? "satisfied" : "unsatisfied",
      readiness: readinessFor(readiness, record.slug),
      unsatisfiedDependencies: [...unsatisfiedDependencies],
    };
  });
}

/** depth-band blocked rows by longest unresolved blocked-dependency chain */
function blockedDepths(blocked: ReadonlyMap<string, BlockedRow>): Map<number, StatusViewRow[]> {
  const memo = new Map<string, number>();

  function depthOf(slug: string, visiting: ReadonlySet<string>): number {
    const cached = memo.get(slug);
    if (cached !== undefined) return cached;
    const item = blocked.get(slug);
    if (item === undefined) return 0;
    if (visiting.has(slug)) return 1;

    const nextVisiting = new Set(visiting);
    nextVisiting.add(slug);
    const childDepth = Math.max(0, ...item.resolvedTargets.map((dep) => depthOf(dep, nextVisiting)));
    const depth = childDepth + 1;
    memo.set(slug, depth);
    return depth;
  }

  const groups = new Map<number, StatusViewRow[]>();
  for (const [slug, item] of blocked) {
    const depth = depthOf(slug, new Set());
    groups.set(depth, [...(groups.get(depth) ?? []), item.row]);
  }
  return groups;
}

/** render one tier, using a stable placeholder when the tier is empty */
function renderTier(rows: readonly StatusViewRow[], columns: readonly StatusColumn[], empty: string): string {
  return rows.length === 0 ? empty : renderStatusTable(rows, columns);
}

function renderStamp(stamp: string | ProjectReadinessRenderStamp): string {
  const resolved = typeof stamp === "string" ? { ref: stamp } : stamp;
  // the rendered body carries no commit ref. a ref baked into the body makes the
  // projection a function of whichever commit the renderer observed, so two callers
  // rendering the same state disagree, and every commit invalidates the last render.
  const lines = [
    "**Generated from meta files — re-render at ceremony boundaries.**",
  ];
  const details: string[] = [];
  if (resolved.scope !== undefined) details.push(`Source scope: ${resolved.scope}.`);
  if (resolved.liveView !== undefined) details.push(`Live view: \`${resolved.liveView}\`.`);
  if (details.length > 0) lines.push(details.join(" "));
  return lines.map((line) => `> ${line}`).join("\n");
}

/** one blocked record with the written dependency edges its row displays */
export interface ProjectReadinessBlockedRecord {
  record: ProjectReadinessRecord;
  unsatisfied: readonly string[];
  /** listed target slugs used only for dependency-depth banding */
  resolvedTargets: readonly string[];
}

/** a record whose validated pause made it eligible for the Paused tier */
export type ProjectReadinessPausedRecord = ProjectReadinessRecord & { pause: MetaPause };
/** caller-supplied marks carried by the pause-marking function's result */
export type ProjectReadinessPauseMarks = readonly ("resumable" | "review-due")[];

/** shared record tiers and their dependency facts, before render-row construction */
export interface ProjectReadinessTierClassification {
  inFlight: ProjectReadinessRecord[];
  ready: ProjectReadinessRecord[];
  blocked: ProjectReadinessBlockedRecord[];
  paused: ProjectReadinessPausedRecord[];
  parked: ProjectReadinessRecord[];
  facts: ProjectReadinessFact[];
  warnings: ProjectReadinessWarning[];
}

/** classify resolved records for project and identity status without constructing render rows
 * @param options - records, optional readiness provider, and derivation diagnostics
 * @returns mutually exclusive scheduling tiers plus the facts used to classify them
 */
export function classifyProjectReadinessRecords(
  options: Pick<ComposeProjectReadinessViewOptions, "records" | "readinessProvider" | "derivationWarnings" | "dependencyResolutions">,
): ProjectReadinessTierClassification {
  const records = [...options.records];
  const index = lifecycleIndexFromRecords(records);
  const classification = classifyDependencies(records, index, options.dependencyResolutions);
  const readiness = options.readinessProvider === undefined ? dependencyReadiness(records, classification) : options.readinessProvider.resolve(records);
  const facts = factsFor(records, classification, readiness, index);
  const factsBySlug = new Map(facts.map(fact => [fact.slug, fact]));
  const isReady = (record: ProjectReadinessRecord): boolean => {
    const fact = factsBySlug.get(record.slug);
    return fact?.dependencySatisfaction === "satisfied" && fact.readiness === "ready";
  };
  const unpaused = records.filter(record => record.pause === undefined);
  const planned = unpaused.filter(record => record.location === "planned" && record.scheduling !== "parked" && record.state === "Planning");
  return {
    inFlight: unpaused.filter(record => record.location === "active" && record.scheduling !== "parked"),
    ready: planned.filter(isReady),
    blocked: planned.filter(record => !isReady(record)).map(record => ({ record, unsatisfied: unsatisfiedFor(classification, record.slug), resolvedTargets: classification.resolvedTargetsBySlug.get(record.slug) ?? [] })),
    paused: records.filter((record): record is ProjectReadinessPausedRecord => record.pause !== undefined),
    parked: unpaused.filter(record => record.scheduling === "parked" || (record.location === "planned" && record.state === "Active")),
    facts,
    warnings: [...classification.warnings, ...elevatedDerivationWarnings(options.derivationWarnings ?? [], index)],
  };
}

function pausedRowOf(record: ProjectReadinessPausedRecord, unsatisfied: readonly string[], marks: ProjectReadinessPauseMarks = []): StatusViewRow {
  const waiting = record.pause.waitsOn;
  return { ...rowOf(record, unsatisfied, true), pauseReason: record.pause.reason,
    pauseWaitsOn: waiting === null ? "" : waiting.kind === "work-unit" ? waiting.slug : waiting.text,
    pauseOpen: record.pause.open, pauseMark: marks.join(", ") };
}

/**
 * compose the project readiness view from resolved records
 *
 * @param options - header freshness marker, title, and resolved records
 * @param tiers - the same records as already classified, for a caller that needs their facts before the view
 * @returns the Markdown body plus structured warnings, without requiring a trailing newline
 */
export function composeProjectReadinessViewResult(
  options: ComposeProjectReadinessViewOptions,
  tiers: ProjectReadinessTierClassification = classifyProjectReadinessRecords(options),
): ProjectReadinessViewResult {
  const sourceWarnings = appendIndeterminateOracleWarning(options.sourceWarnings ?? [], options.indeterminate === true, false);
  const warnings = [...sourceWarnings, ...tiers.warnings];
  const facts = tiers.facts;
  const factsBySlug = new Map(facts.map(fact => [fact.slug, fact]));
  const unsatisfied = (record: ProjectReadinessRecord): readonly string[] => factsBySlug.get(record.slug)?.unsatisfiedDependencies ?? [];
  const active = tiers.inFlight.map(record => rowOf(record, unsatisfied(record), true));
  const ready = tiers.ready.map(record => rowOf(record, [], false));
  const blocked = new Map(tiers.blocked.map(item => [item.record.slug,
    { row: rowOf(item.record, item.unsatisfied, false), resolvedTargets: [...item.resolvedTargets] }]));
  const parked = tiers.parked.map(record => rowOf(record, unsatisfied(record), false));
  const paused = tiers.paused.map(record => pausedRowOf(record, unsatisfied(record), options.pausedMarks?.get(record.slug)));
  const blockedGroups = blockedDepths(blocked);

  const lines = [
    `# ${options.title}`,
    "",
    ...(options.renderedRef === undefined ? [] : [renderStamp(options.renderedRef), ""]),
    "This view is a derived readiness and dependency map. Tier membership follows dependency satisfaction: a",
    "unit is Ready once the units it depends on have shipped, and Blocked units are banded by how many",
    "unsatisfied dependency hops separate them from a startable root. Within each tier, rows are ordered by",
    "Priority (P1 → P2 → P3), then cohort, then canonical name. Cohort renders as the leaf segment; the full",
    "path lives in each meta's Cohort field. Cohort membership is a logical grouping, not a scheduling constraint.",
    "",
    "---",
    "",
    ...(options.opening === undefined ? [] : [options.opening, ""]),
    "## In Flight",
    "",
    renderTier(active, PROJECT_IN_FLIGHT_COLUMNS, "_No design units in flight._"),
    "",
    "## Ready",
    "",
    renderTier(ready, PROJECT_READINESS_COLUMNS, "_No ready design units._"),
    "",
    "## Blocked",
    "",
  ];

  if (blockedGroups.size === 0) {
    lines.push("_No blocked design units._", "");
  } else {
    for (const depth of [...blockedGroups.keys()].sort((a, b) => a - b)) {
      lines.push(`### Depth ${depth}`, "", renderStatusTable(blockedGroups.get(depth) ?? [], PROJECT_READINESS_COLUMNS), "");
    }
  }

  if (paused.length > 0) {
    lines.push("## Paused", "", renderStatusTable(paused, PROJECT_PAUSED_COLUMNS), "");
  }

  if (parked.length > 0) {
    lines.push("## Parked", "", renderStatusTable(parked, PROJECT_READINESS_COLUMNS), "");
  }

  lines.push("---", "", "_Pre-commitment thinking that hasn't been sequenced yet lives in `backlog/provisional/`._");

  return { markdown: lines.join("\n"), warnings, facts };
}

/**
 * compose only the project readiness Markdown body
 *
 * @param options - header freshness marker, title, and resolved records
 * @returns the complete Markdown body, without requiring a trailing newline
 */
export function composeProjectReadinessView(
  options: ComposeProjectReadinessViewOptions,
): string {
  return composeProjectReadinessViewResult(options).markdown;
}

/**
 * Deterministic foreign-artifact detection for the `arc-errand` advisory gate.
 *
 * Given an errand's target path(s) and the originating checkout, reports which
 * other in-flight work units and Errands touch the target — a git-checkable fact,
 * not a judgment call.
 * The check stays deterministic because an errand has a concrete target path, so
 * overlap is decidable from local git state alone (no remote fetch, no heuristics).
 *
 * The in-flight set is supplied as a roster-shaped input the caller projects —
 * the local worktree roster (`runActiveRoster`) or the cross-machine oracle
 * (`runActiveInFlight`). This module adds the per-path overlap diff on top of
 * it: a committed diff against the base, plus — only for a locally-checked-out
 * entry — an uncommitted-edits probe in its worktree. A worktree-less entry has
 * no checkout edits to collide with here, so its committed diff against the
 * selected local or remote branch ref is the whole signal. Returns facts only and
 * never blocks — the skill turns the facts into an advisory caveat
 * (bias-to-surface judgment lives there, not here).
 *
 * @module
 */

import type { StoreInFlightEntry } from "./in-flight-store.js";
import type { GitExec } from "./exec.js";
import { readWorkPaths, resolveRefSha, type PlacesRead, type UnreadPlace, type WorkPlaces } from "./in-flight-paths.js";
import { SlugSchema } from "../kernel/index.js";
import { resolveArcPath } from "../layout/index.js";
import { canonicalLocalPath } from "../local-path-identity.js";
import type {
  InFlightEntry,
  InFlightEntryMark,
  InFlightInputSnapshot,
  InFlightScheduling,
} from "./in-flight-derivation.js";
import type { WorktreeRosterState } from "./worktree-roster.js";

/**
 * The minimal in-flight entry the overlap core needs. A {@link WorktreeRosterEntry}
 * satisfies it directly; an oracle projection also supplies the content-derived
 * WU name used for self-excluding stale duplicate refs.
 */
export interface OverlapCandidateEntry {
  /** Diffable branch ref — a local branch, or `origin/<branch>` for a remote-only entry. */
  branch?: string;
  /** Stable work-item handle supplied by the store derivation. */
  workItem?: string;
  /** known owner of the in-flight work item */
  owner?: string;
  /** Content-derived WU name from the in-flight roster; absent for legacy/local roster callers. */
  name?: string;
  /** Local worktree path; absent for remote-only and unoccupied-local entries. */
  worktreePath?: string;
  /** False distinguishes an unoccupied local branch from legacy/remote worktree-less input. */
  remoteOnly?: boolean;
  /** Present marks a meta-bearing work unit (in-flight); absent → admin/main checkout or an Errand. */
  metaFilePath?: string;
  /** Errand slug from the in-flight roster; present marks an in-flight Errand, which carries no meta. */
  errand?: string;
  /** Roster-entry state; a `Shipped` WU has merged and is excluded. */
  state?: WorktreeRosterState;
  /** Degradation/indeterminacy marks from the in-flight roster. */
  marks?: readonly InFlightEntryMark[];
  /** Scheduling-axis classification; parked entries are ignored by the advisory detector. */
  scheduling?: InFlightScheduling | "paused";
  /** other places this clone holds the item's work, read beside its branch and checkout */
  also?: WorkPlaces;
}

/** The roster-shaped in-flight input — local roster or oracle projection. */
export interface OverlapRoster {
  entries: OverlapCandidateEntry[];
  warnings: string[];
}

/** Inputs for {@link detectForeignArtifactOverlap}. */
export interface ForeignArtifactDetectionOptions {
  /** Injectable git executor. */
  exec: GitExec;
  /** In-flight set supplied by the caller. */
  roster: OverlapRoster;
  /** Repo-relative target path(s); matched by path-prefix (a dir matches files beneath it). */
  targetPaths: string[];
  /** Base branch to diff against — resolved from `branch.base`, never hardcoded. */
  baseBranch: string;
  /** The originating worktree, when the caller needs path-based self-exclusion. */
  originatingWorktreePath?: string;
  /** Apply path-based self-exclusion only to the originating Errand. */
  originatingErrandOnly?: true;
  /** The originating WU's content-derived name — never reported when known. */
  originatingWorkUnitName?: string;
  /** The originating WU's meta path — never reported when present (remote-only self-exclusion). */
  originatingMetaPath?: string;
  /** Agreed in-flight input snapshot; candidate ref SHAs are reused from it when present. */
  snapshot?: InFlightInputSnapshot;
}

/** One foreign in-flight work unit or Errand whose state overlaps the errand's target. */
export interface ForeignArtifactOverlap {
  branch?: string;
  /** Stable work-item handle supplied by the store derivation. */
  workItem?: string;
  /** known owner of the overlapping work item */
  owner?: string;
  /** The WU's worktree path; absent when no checkout currently owns the branch. */
  worktreePath?: string;
  /** False when the worktree-less diff ran against an unoccupied local branch. */
  remoteOnly?: boolean;
  /** The subset of target paths this WU touches. */
  matchedPaths: string[];
}

/** One entry whose live probe changed while detection was reading it. */
interface ForeignArtifactIndeterminateProbe {
  branch?: string;
  /** Stable work-item handle supplied by the store derivation. */
  workItem?: string;
  /** The WU's worktree path; absent when no checkout currently owns the branch. */
  worktreePath?: string;
  /** False when the worktree-less probe targeted an unoccupied local branch. */
  remoteOnly?: boolean;
  /** Determinate matched paths, when any survived before indeterminacy was detected. */
  matchedPaths: string[];
  /** Why the probe cannot be asserted as overlap or no-overlap. */
  reason: "committed-probe-unresolved" | "uncommitted-probe-disagreement" | "merge-in-progress";
}

export type ForeignArtifactSkippedReason =
  | "entry-marked-indeterminate"
  | "entry-location-ambiguous";

/** One entry skipped because its roster state is too uncertain for advisory overlap assertions. */
interface ForeignArtifactSkippedEntry {
  branch?: string;
  /** Stable work-item handle supplied by the store derivation. */
  workItem?: string;
  /** The WU's worktree path; absent when no checkout currently owns the branch. */
  worktreePath?: string;
  /** False when the skipped worktree-less entry is an unoccupied local branch. */
  remoteOnly?: boolean;
  /** Entry marks that caused the skip. */
  marks: readonly InFlightEntryMark[];
  /** Stable machine-readable skip reason. */
  reason: ForeignArtifactSkippedReason;
}

export interface ForeignArtifactDetectionResult {
  /** Foreign in-flight overlaps (possibly empty); advisory, never a block. */
  overlaps: ForeignArtifactOverlap[];
  /** Entries skipped before probing because their roster state cannot be asserted safely. */
  skipped?: ForeignArtifactSkippedEntry[];
  /** Entries skipped because their fire-time probe was indeterminate. */
  indeterminate?: ForeignArtifactIndeterminateProbe[];
  /** Advisory caveats about degraded self-exclusion or probe certainty. */
  notes?: string[];
}

const SELF_EXCLUSION_FALLBACK_NOTE =
  "Originating design unit name was unavailable; self-exclusion fell back to worktree/meta path matching.";

/**
 * Prefer the fetched remote base so a stale local base cannot masquerade as
 * sibling-authored work.
 *
 * @param exec - Injectable git executor.
 * @param baseBranch - Configured unqualified base branch.
 * @returns The remote-qualified base when present, otherwise the local branch.
 */
export async function preferRemoteBaseRef(exec: GitExec, baseBranch: string): Promise<string> {
  const remoteBase = `origin/${baseBranch}`;
  try {
    await exec("git", ["rev-parse", "--verify", remoteBase]);
    return remoteBase;
  } catch {
    return baseBranch;
  }
}

/**
 * In-flight work units carry a Store identity or a legacy meta path. A `Shipped` WU
 * has already merged to base, so it can plant no future cross-branch conflict;
 * every other state (Planning / Active / Integrating, or an unparseable State)
 * still occupies a branch that will merge, so it counts. Meta-less admin/main
 * checkouts carry no WU and never count.
 */
function isUnshippedWorkUnit(entry: OverlapCandidateEntry): boolean {
  const workUnit = entry.metaFilePath !== undefined || (entry.workItem !== undefined && entry.name !== undefined);
  return workUnit && entry.state !== "Shipped";
}

/** An unshipped work unit, or an Errand, whose branch is still to merge. */
export function isOverlapCandidate(entry: OverlapCandidateEntry): boolean {
  return isUnshippedWorkUnit(entry) || entry.errand !== undefined;
}

function skipReasonForMarks(marks: readonly InFlightEntryMark[] | undefined): ForeignArtifactSkippedReason | null {
  if (marks?.includes("indeterminate") === true) return "entry-marked-indeterminate";
  if (marks?.includes("location-ambiguous") === true) return "entry-location-ambiguous";
  return null;
}

/**
 * Detect which other in-flight work units and Errands touch the errand's target path(s).
 *
 * @param options - Roster, target paths, base branch, and the originating worktree.
 * @returns The foreign overlaps; empty when none touch the target.
 */
export async function detectForeignArtifactOverlap(
  options: ForeignArtifactDetectionOptions,
): Promise<ForeignArtifactDetectionResult> {
  const {
    exec,
    roster,
    targetPaths,
    baseBranch,
    originatingWorktreePath,
    originatingWorkUnitName,
    originatingMetaPath,
    snapshot,
  } = options;
  const originatingPathIdentity = originatingWorktreePath === undefined
    ? undefined
    : await canonicalLocalPath(originatingWorktreePath);
  const entries = await Promise.all(roster.entries.map(async (entry) => ({
    entry,
    isOriginatingWorktree: originatingPathIdentity !== undefined
      && (!options.originatingErrandOnly || entry.errand !== undefined)
      && entry.worktreePath !== undefined
      && await canonicalLocalPath(entry.worktreePath) === originatingPathIdentity,
  })));
  const selfName =
    originatingWorkUnitName ?? entries.find(
      ({ entry, isOriginatingWorktree }) => isUnshippedWorkUnit(entry)
        && isOriginatingWorktree
        && entry.name !== undefined,
    )?.entry.name;
  const usesFallbackSelfExclusion = originatingMetaPath !== undefined || entries.some(
    ({ entry, isOriginatingWorktree }) => isUnshippedWorkUnit(entry) && isOriginatingWorktree,
  );
  const notes =
    selfName === undefined
      && usesFallbackSelfExclusion
      && roster.entries.some((entry) => isUnshippedWorkUnit(entry))
      ? [SELF_EXCLUSION_FALLBACK_NOTE]
      : [];

  const candidates: OverlapCandidateEntry[] = [];
  const skipped: ForeignArtifactSkippedEntry[] = [];
  for (const { entry, isOriginatingWorktree } of entries) {
    if (!isOverlapCandidate(entry)) continue;
    if (selfName !== undefined && entry.name === selfName) continue;
    if (isOriginatingWorktree) continue;
    if (originatingMetaPath !== undefined && entry.metaFilePath === originatingMetaPath) continue;
    if (entry.scheduling === "parked") continue;

    const skipReason = skipReasonForMarks(entry.marks);
    if (skipReason !== null) {
      skipped.push({
        ...candidateIdentity(entry),
        ...(entry.worktreePath !== undefined ? { worktreePath: entry.worktreePath } : {}),
        ...(entry.remoteOnly !== undefined ? { remoteOnly: entry.remoteOnly } : {}),
        marks: [...(entry.marks ?? [])],
        reason: skipReason,
      });
      continue;
    }
    candidates.push(entry);
  }
  const reads = await readCandidatePaths({ exec, candidates, targetPaths, baseBranch, snapshot });
  const overlaps: ForeignArtifactOverlap[] = [];
  const indeterminate: ForeignArtifactIndeterminateProbe[] = [];
  for (const [index, entry] of candidates.entries()) {
    const read = reads[index] ?? { paths: [], unread: [] };
    const matchedPaths = [...read.paths];
    const reason = indeterminateReason(entry, read.unread);
    if (reason !== undefined) {
      indeterminate.push({
        ...candidateIdentity(entry),
        ...(entry.worktreePath !== undefined ? { worktreePath: entry.worktreePath } : {}),
        ...(entry.remoteOnly !== undefined ? { remoteOnly: entry.remoteOnly } : {}),
        matchedPaths,
        reason,
      });
      continue;
    }
    if (matchedPaths.length > 0) {
      overlaps.push({
        ...candidateIdentity(entry),
        ...(entry.owner === undefined ? {} : { owner: entry.owner }),
        ...(entry.worktreePath !== undefined ? { worktreePath: entry.worktreePath } : {}),
        ...(entry.remoteOnly !== undefined ? { remoteOnly: entry.remoteOnly } : {}),
        matchedPaths,
      });
    }
  }

  return {
    overlaps,
    ...(skipped.length > 0 ? { skipped } : {}),
    ...(indeterminate.length > 0 ? { indeterminate } : {}),
    ...(notes.length > 0 ? { notes } : {}),
  };
}

/**
 * read each candidate's paths at every place it names: its branch, its checkout and whatever `also` adds.
 *
 * @param options.baseBranch - the base ref, resolved once for every candidate
 * @returns one answer for each candidate, in the order given
 */
export async function readCandidatePaths(options: {
  exec: GitExec; candidates: readonly OverlapCandidateEntry[]; targetPaths: readonly string[]; baseBranch: string; snapshot?: InFlightInputSnapshot;
}): Promise<PlacesRead[]> {
  const { exec, candidates, snapshot } = options;
  const hasTip = candidates.some((entry) => entry.branch !== undefined || (entry.also?.tips.length ?? 0) > 0);
  const baseSha = hasTip ? await tryResolveRefSha(exec, options.baseBranch) : null;
  const items = candidates.map((entry): WorkPlaces => {
    const sha = entry.branch === undefined ? undefined : snapshot?.refs[entry.branch]?.trim();
    return {
      tips: [
        ...(entry.branch === undefined ? [] : [{ ref: entry.branch, ...(sha === undefined || sha === "" ? {} : { sha }) }]),
        // a commit that is the base itself changes nothing against it
        ...(entry.also?.tips ?? []).filter((tip) => tip.sha !== baseSha),
      ],
      checkouts: [...(entry.worktreePath === undefined ? [] : [entry.worktreePath]), ...(entry.also?.checkouts ?? [])],
    };
  });
  return readWorkPaths({ exec, base: baseSha ?? options.baseBranch, targetPaths: options.targetPaths, items });
}

/**
 * name the doubt left by an entry's own branch or checkout, and raise a checkout that can't be read. this result has no
 * place for a doubt about the places `also` adds or about hidden edits; a caller that needs those reads the paths itself
 */
function indeterminateReason(entry: OverlapCandidateEntry, unread: readonly UnreadPlace[]): ForeignArtifactIndeterminateProbe["reason"] | undefined {
  const own = unread.filter((place) => "ref" in place ? place.ref === entry.branch : place.checkout === entry.worktreePath);
  const broken = own.find((place) => place.reason === "checkout-unreadable");
  if (broken !== undefined && "error" in broken) throw broken.error;
  for (const { reason } of own) {
    if (reason === "tip-unreadable") return "committed-probe-unresolved";
    if (reason === "checkout-changed") return "uncommitted-probe-disagreement";
    if (reason === "merge-in-progress") return reason;
  }
  return undefined;
}

async function tryResolveRefSha(exec: GitExec, ref: string): Promise<string | null> {
  try {
    return await resolveRefSha(exec, ref);
  } catch {
    return null;
  }
}

/**
 * Project oracle in-flight entries into the overlap roster shape.
 *
 * A locally-checked-out entry keeps its branch and worktree, so the core runs
 * its full committed + uncommitted probe. A worktree-less local entry keeps its
 * local branch ref; a remote-only entry projects as `origin/<branch>`. The
 * committed diff against that selected ref is its overlap signal. The
 * content-derived WU name stays on each work-unit candidate so stale duplicate
 * refs of the originating WU self-exclude by identity instead of by path
 * equality. An Errand carries its slug instead of a meta: its record keys one
 * entry per branch, so the originating Errand self-excludes by its checkout.
 *
 * @param entries - Oracle output (identity-filtered in-flight WUs and errands).
 * @returns The overlap roster the detection core consumes.
 */
export function projectInFlightToOverlapRoster(entries: readonly (InFlightEntry | StoreInFlightEntry)[], includeWorkItem = false): OverlapRoster {
  const projected: OverlapCandidateEntry[] = [];
  for (const entry of entries) {
    const location = {
      ...(entry.branch === undefined ? {} : { branch: entry.remoteOnly ? `origin/${entry.branch}` : entry.branch }),
      ...(includeWorkItem ? { workItem: entry.kind === "work-unit" ? entry.name : entry.slug } : {}),
      ...("owner" in entry && entry.owner !== undefined ? { owner: entry.owner } : {}),
      ...(entry.worktreePath !== undefined ? { worktreePath: entry.worktreePath } : {}),
      ...(entry.worktreePath === undefined && !entry.remoteOnly ? { remoteOnly: false } : {}),
    };
    if (entry.kind === "errand") {
      projected.push({ ...location, errand: entry.slug, ...(entry.marks !== undefined ? { marks: entry.marks } : {}) });
      continue;
    }
    projected.push({
      ...location,
      name: entry.name,
      ...(includeWorkItem ? {} : { metaFilePath: resolveArcPath({
        kind: "work-unit-artifact",
        placement: { kind: "active", scope: { kind: "project" } },
        slug: SlugSchema.parse(entry.name),
        artifact: "meta",
      }) }),
      state: entry.state,
      ...(entry.marks !== undefined ? { marks: entry.marks } : {}),
      ...(entry.scheduling !== undefined ? { scheduling: entry.scheduling } : {}),
    });
  }
  return { entries: projected, warnings: [] };
}

function candidateIdentity(entry: OverlapCandidateEntry): Pick<OverlapCandidateEntry, "branch" | "workItem"> {
  return { ...(entry.branch === undefined ? {} : { branch: entry.branch }), ...(entry.workItem === undefined ? {} : { workItem: entry.workItem }) };
}

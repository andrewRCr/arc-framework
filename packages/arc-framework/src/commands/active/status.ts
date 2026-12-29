/**
 * `arc active status` probe implementations.
 *
 * Two entry points:
 *
 * - {@link runActiveStatus} — full per-WU enumeration for default rendering.
 * - {@link runActiveSessionInitStatus} — resolved path / null / candidate
 *   list for structured session entry.
 *
 * Both share the filesystem work through {@link readActiveMetaCandidates};
 * the session-init variant applies a thin resolution-state shaping on top.
 *
 * @module
 */

import type { createActiveReviewAccess } from "../../lib/store/active-review-access.js";
import { recordReferences, type OwnerIdentity } from "../../lib/store/identity.js";
import type { CandidateManagedRecordV1 } from "../../lib/store/kinds/review/candidate/schema.js";
import type { StoredReviewIntegrationBoundary } from "../../lib/store/kinds/review/integration-boundary/schema.js";
import { isOffBranchStoreRefusal } from "../../lib/store/refusal-error.js";
import { stat } from "node:fs/promises";
import { join, posix } from "node:path";

import { readActiveMetaCandidates } from "../../lib/active/meta-reader.js";
import { resolvePlanningStage } from "../../lib/active/current-workflow-consistency.js";
import { checkCurrentWorkflowConsistency } from "../../lib/active/current-workflow-consistency.js";
import { getCurrentBranch } from "../../lib/git/exec.js";
import { createRawGitExec, gitExec } from "../../lib/io-context.js";
import { SlugSchema } from "../../lib/kernel/index.js";
import { identifyWorkUnitArtifactPath, type WorkUnitPlacement } from "../../lib/layout/index.js";
import { classifyOpenTask, terminalVerificationTaskId, withholdsSingletonBoundary, type OpenTask } from "../../lib/load-set/workflow-route.js";
import { resolveTaskListCursor } from "../../lib/task-list/cursor.js";
import type {
  ActiveCandidateSemantics,
  ActiveLayout,
  ActiveSessionInitOptions,
  ActiveSessionInitResolution,
  ActiveSessionInitResult,
  ActiveSessionInitInternalResult,
  ActiveStatusOptions,
  ActiveStatusResult,
  SessionType,
  MetaFileCandidate,
} from "./types.js";
import {
  type CandidateTargetProjector,
} from "../../lib/work-unit/candidate-effective-target.js";
import type { CandidateReviewFixAuthorityReader } from
  "../../scripts/review-gate/policy/candidate-review-fix-continuation.js";

const CONTRIBUTOR_IDENTITY_MISSING_WARNING =
  "Role is `contributor` but `arc.identity` is missing — contributor active root cannot be resolved.";

const TASK_LIST_FULL_PATTERN = /^tasks-(.+)\.md$/;

/** Task-list values that signal "no associated task list" → planning. */
const TASK_LIST_PLANNING_VALUES = new Set(["[none]", "[none associated]"]);

/**
 * Branch-name pattern signaling a planning session: `plan/<name>`.
 * Used as the fallback signal when no status file is present (orphan case)
 * or its `**State:**` is unset/empty (in-flight pre-migration files). The
 * narrow `plan/` prefix (not `<category>/plan-<name>`) intentionally fails
 * to match CB core-6 execution branches (`feature/foo`, `technical/foo`,
 * etc.) — specificity replaces an enumerated category list.
 */
const PLANNING_BRANCH_PATTERN = /^plan\/.+$/;

type StatusBoundaryAccess = { store: ReturnType<typeof createActiveReviewAccess>["store"]; owner?: OwnerIdentity };

/**
 * Infer session type from a resolved candidate's status fields.
 *
 * Rules (precedence top-down):
 *
 * - **Unambiguous codified States fast-path** (State alone is decisive):
 *     - `Planning` (case-exact) → `planning`
 *     - `Integrating` → `integration`
 *     - `Shipped` → `null`
 * - `**State:**` is unset/empty (whitespace-only) → branch-pattern fallback:
 *   `currentBranch` matches `plan/<name>` → `planning`; otherwise `null`.
 * - All other States — `Active` (codified phase, not session-type) and any
 *   unrecognized value — fall through to Task-List inference:
 *     - `**Task List:**` is `[none]` / `[none associated]` / missing → `planning`
 *     - Otherwise → `execution`
 *
 * State owns lifecycle scheduling. Free-form narration cannot move an Active
 * work unit into integration; typed boundary projections carry tail-end work.
 * The structural fall-through doubles as defensive forward-compat for
 * unrecognized State values.
 *
 * Caller handles the `multiple` (deferred → null) case at `classifyResolution`.
 */
export function inferSessionType(
  state: string | null,
  taskList: string | null,
  currentBranch: string | null,
): SessionType | null {
  if (state === "Planning") return "planning";
  if (state === "Integrating") return "integration";
  if (state === "Shipped") return null;
  if (state === null || state.trim() === "") {
    return inferFromBranchPattern(currentBranch);
  }
  if (taskList === null || TASK_LIST_PLANNING_VALUES.has(taskList)) {
    return "planning";
  }
  return "execution";
}

function inferFromBranchPattern(currentBranch: string | null): SessionType | null {
  if (currentBranch === null) return null;
  return PLANNING_BRANCH_PATTERN.test(currentBranch) ? "planning" : null;
}

/** Produce the full per-WU enumeration for `arc active status` (default mode). */
export async function runActiveStatus(
  options: ActiveStatusOptions,
): Promise<ActiveStatusResult> {
  const exec = options.exec ?? gitExec;
  const access = (await import("../../lib/store/active-review-access.js")).createActiveReviewAccess({ ...options, exec });
  const { layout, candidates: rawCandidates, warnings, owners } = await readActiveMetaCandidates(options.cwd, { store: access.store });
  const projectCandidateTarget = options.projectCandidateTarget
    ?? createRepositoryCandidateTargetProjector(exec);
  const readPendingCandidateFix = options.readPendingCandidateReviewFixAuthority
    ?? (async (input) => (await import(
      "../../scripts/review-gate/policy/candidate-review-fix-continuation.js"
    )).readPendingCandidateReviewFixAuthority({ ...input, exec }));
  const candidates = await Promise.all(rawCandidates.map((candidate) =>
    projectCandidateIntegrationBoundary(
      options.cwd,
      candidate,
      warnings,
      projectCandidateTarget,
      readPendingCandidateFix,
      { access, owner: owners?.get(candidate.path) },
    )));
  return {
    mode: "full",
    layout,
    candidates,
    warnings,
  };
}

/**
 * Project active-namespace evidence as none, single, or multiple candidates.
 *
 * Only a single resolved candidate populates the selected path. Context consumers
 * use the composition layer's bound checkout and subject rather than selecting
 * agent context from this projection alone.
 */
export async function runActiveSessionInitStatus(
  options: ActiveSessionInitOptions,
): Promise<ActiveSessionInitResult> {
  return (await runActiveSessionInitStatusInternal(options)).result;
}

/** Resolve the stable session envelope together with non-serialized semantic candidate facts. */
export async function runActiveSessionInitStatusInternal(
  options: ActiveSessionInitOptions,
): Promise<ActiveSessionInitInternalResult> {
  const role = options.role ?? null;
  const identity = options.identity ?? null;

  if (role === "contributor" && identity === null) {
    // No scan ran (no identity to resolve the contributor active root),
    // so layout is indeterminate. Emit `full` as the schema-default; with
    // `resolution: "none"` and `candidates: []`, downstream consumers do
    // not read `layout`. sessionType still applies the branch-pattern
    // fallback so an orphan planning branch resolves correctly.
    const currentBranch = await getCurrentBranch(options.exec);
    return { result: {
      mode: "session-init",
      layout: "full",
      resolution: "none",
      path: null,
      candidates: [],
      sessionType: inferFromBranchPattern(currentBranch),
      currentWorkflow: null,
      planningStage: null,
      integrationBoundary: null,
      warnings: [CONTRIBUTOR_IDENTITY_MISSING_WARNING],
    }, resolved: null, candidates: [] };
  }

  const access = (await import("../../lib/store/active-review-access.js")).createActiveReviewAccess(options);
  const readerOptions = { ...resolveReaderOptions(role, identity), store: access.store };
  const [scan, currentBranch] = await Promise.all([
    readActiveMetaCandidates(options.cwd, readerOptions),
    getCurrentBranch(options.exec),
  ]);
  const projectCandidateTarget = options.projectCandidateTarget
    ?? createRepositoryCandidateTargetProjector(options.exec);
  const readPendingCandidateFix = options.readPendingCandidateReviewFixAuthority
    ?? (async (input) => (await import(
      "../../scripts/review-gate/policy/candidate-review-fix-continuation.js"
    )).readPendingCandidateReviewFixAuthority({ ...input, exec: options.exec }));
  const candidateAuthorityUnavailable = new Set<string>();
  const projected = await Promise.all(scan.candidates.map((candidate) =>
    projectCandidateIntegrationBoundary(
      options.cwd,
      candidate,
      scan.warnings,
      projectCandidateTarget,
      readPendingCandidateFix,
      { access, owner: scan.owners?.get(candidate.path), unavailable: candidateAuthorityUnavailable },
    )));
  const semantic = resolveCandidateSemantics(projected, role, identity, scan.warnings);
  const result = await resolveSessionInit(options.cwd, scan.layout, semantic.valid, scan.warnings, currentBranch,
    candidateAuthorityUnavailable);
  const resolved = result.resolution === "single"
    ? semantic.candidates.find((entry) => entry.candidate.path === result.path) ?? null
    : null;
  return { result, resolved, candidates: result.resolution === "multiple" ? semantic.candidates : [],
    candidateAuthorityUnavailable };
}

/**
 * Project one exact candidate from an already-scanned active namespace.
 *
 * @param options - Internal scan result, target path, and checkout root.
 * @returns A single-candidate session projection, or `null` when the path is not exact.
 */
export async function projectActiveSessionInitCandidate(options: {
  cwd: string;
  state: ActiveSessionInitInternalResult;
  path: string;
}): Promise<ActiveSessionInitResult | null> {
  const candidates = options.state.resolved === null
    ? options.state.candidates
    : [options.state.resolved];
  const matches = candidates.filter((entry) => entry.candidate.path === options.path);
  if (matches.length !== 1 || matches[0] === undefined) return null;
  const candidate = matches[0].candidate;
  return resolveSessionInit(
    options.cwd,
    options.state.result.layout,
    [candidate],
    [...options.state.result.warnings],
    candidate.branch,
    options.state.candidateAuthorityUnavailable,
  );
}

function resolveCandidateSemantics(
  candidates: MetaFileCandidate[],
  role: string | null,
  identity: string | null,
  warnings: string[],
): { valid: MetaFileCandidate[]; candidates: ActiveCandidateSemantics[] } {
  const valid: MetaFileCandidate[] = [];
  const semantic: ActiveCandidateSemantics[] = [];
  for (const candidate of candidates) {
    const match = /^meta-(.+)\.md$/u.exec(candidate.filename);
    if (match === null) {
      valid.push(candidate);
      continue;
    }
    const slug = SlugSchema.safeParse(match[1]);
    if (!slug.success) {
      warnings.push(`Ignoring active meta with invalid design-unit slug: ${candidate.filename}.`);
      continue;
    }
    let placement: WorkUnitPlacement;
    if (role === "contributor" && identity !== null) {
      placement = { kind: "active", scope: { kind: "contributor", identity: SlugSchema.parse(identity) } };
    } else {
      placement = { kind: "active", scope: { kind: "project" } };
    }
    valid.push(candidate);
    semantic.push({ candidate, slug: slug.data, placement });
  }
  return { valid, candidates: semantic };
}

function resolveReaderOptions(
  role: string | null,
  identity: string | null,
): { rootSegments: readonly string[] } | undefined {
  if (role === "contributor" && identity !== null) {
    // Contributor role: scan the user-scoped active subdir. The eventual
    // per-WU subdir layout (user/{identity}/<wu-name>/) requires a reshape
    // that composes with broader contributor-lifecycle support; not wired
    // through this resolver yet.
    return {
      rootSegments: [".arc", "user", identity, "active"],
    };
  }
  return undefined;
}

interface ResolutionFields {
  resolution: ActiveSessionInitResolution;
  path: string | null;
  candidates: MetaFileCandidate[];
  sessionType: SessionType | null;
}

function classifyResolution(
  input: MetaFileCandidate[],
  currentBranch: string | null,
  candidateAuthorityUnavailable: ReadonlySet<string>,
): ResolutionFields {
  const [only] = input;
  if (only === undefined) {
    return {
      resolution: "none",
      path: null,
      candidates: [],
      sessionType: inferFromBranchPattern(currentBranch),
    };
  }
  if (input.length === 1) {
    if (only.state !== "Planning" && checkCurrentWorkflowConsistency({
      state: only.state,
      currentWorkflow: only.currentWorkflow ?? null,
      design: [],
    }).length > 0) {
      return { resolution: "single", path: only.path, candidates: [], sessionType: null };
    }
    // keep the phase unresolved when its review authority could not be read
    if (candidateAuthorityUnavailable.has(only.path) || (only.state === "Integrating"
      && (only.integrationBoundary === null || only.integrationBoundary === undefined))) {
      return { resolution: "single", path: only.path, candidates: [], sessionType: null };
    }
    if (only.state === "Active"
      && only.candidateId !== null
      && only.candidateId !== undefined
      && (only.integrationBoundary === null || only.integrationBoundary === undefined)) {
      return { resolution: "single", path: only.path, candidates: [], sessionType: null };
    }
    return {
      resolution: "single",
      path: only.path,
      candidates: [],
      sessionType: only.state === "Active" && only.integrationBoundary !== null
        && only.integrationBoundary !== undefined
        ? "prepublication"
        : inferSessionType(only.state, only.taskList, currentBranch),
    };
  }
  return { resolution: "multiple", path: null, candidates: input, sessionType: null };
}

async function resolveSessionInit(
  cwd: string,
  layout: ActiveLayout,
  candidates: MetaFileCandidate[],
  warnings: string[],
  currentBranch: string | null,
  candidateAuthorityUnavailable: ReadonlySet<string> = new Set(),
): Promise<ActiveSessionInitResult> {
  const fields = classifyResolution(candidates, currentBranch, candidateAuthorityUnavailable);
  const result: ActiveSessionInitResult = {
    mode: "session-init",
    layout,
    ...fields,
    currentWorkflow: null,
    planningStage: null,
    integrationBoundary: null,
    warnings,
  };

  if (fields.resolution === "single") {
    const only = candidates[0];
    if (only !== undefined) {
      const taskListPath = await resolveSessionTaskListPath(only);
      result.taskListPath = taskListPath;
      const companions = await deriveCompanions(cwd, taskListPath);
      if (companions !== undefined) result.companions = companions;
      result.currentWorkflow = normalizeNullablePointer(only.currentWorkflow);
      result.planningStage = resolvePlanningStage(result.currentWorkflow, fields.sessionType);
      result.integrationBoundary = only.integrationBoundary ?? null;
    }
  }

  return result;
}

async function projectCandidateIntegrationBoundary(
  cwd: string,
  candidate: MetaFileCandidate,
  warnings: string[],
  projectCandidateTarget: CandidateTargetProjector,
  readPendingCandidateFix: CandidateReviewFixAuthorityReader,
  authority: { access: ReturnType<typeof createActiveReviewAccess>; owner?: OwnerIdentity; unavailable?: Set<string> },
): Promise<MetaFileCandidate> {
  const selected = await authority.access.readSubject(candidate, authority.owner).catch(async (error: unknown) => {
    const { nativeRefusalText } = await import("../../lib/store/native-refusal.js");
    warnings.push(nativeRefusalText(error) ?? `Candidate authority for ${candidate.filename} is unavailable: ${error instanceof Error ? error.message : String(error)}`);
    if (requiresCandidateAuthority(candidate) || (candidate.state === "Active" && authority.owner !== undefined)) {
      authority.unavailable?.add(candidate.path);
    }
    return null;
  });
  if (selected === null) {
    const withheld = authority.access.store.capabilities.stateOffBranch ? {
      candidateId: null,
      branch: candidate.state === "Integrating" ? null : candidate.branch,
    } : {};
    return { ...candidate, ...withheld, integrationBoundary: null };
  }
  candidate = selected.candidate;
  if (candidate.integrationBoundary?.schemaVersion === 3) {
    return projectSingletonStatus(candidate, { store: authority.access.store, owner: selected.owner });
  }
  if (typeof candidate.candidateId !== "string") return candidate;
  if (candidate.state === "Active"
    && normalizeNullablePointer(candidate.currentWorkflow) !== "prepare-work-unit") {
    return { ...candidate, integrationBoundary: null };
  }
  const { readCandidateRecord } = await import("../../lib/store/kinds/review/candidate/access.js");
  const parsedSlug = SlugSchema.safeParse(/^meta-(.+)\.md$/u.exec(candidate.filename)?.[1]);
  if (!parsedSlug.success) return candidate;
  const slug = parsedSlug.data;
  const accessOptions = { store: authority.access.store, owner: selected.owner };
  const record = selected.record === undefined ? await readCandidateRecord(cwd, slug, accessOptions) : selected.record;
  if (record === null || record.attestation.candidateId !== candidate.candidateId) {
    warnings.push(
      `Candidate authority for ${candidate.filename} is unavailable or does not match its managed record.`,
    );
    return { ...candidate, integrationBoundary: null };
  }
  const target = await selectCandidateBoundaryTarget(cwd, slug, candidate, record, warnings, projectCandidateTarget,
    input => readPendingCandidateFix({ ...input, store: authority.access.store,
      projectId: authority.access.projectId, workItem: selected.owner }));
  if (target === null) return { ...candidate, integrationBoundary: null };
  if (!requiresCandidateAuthority(candidate)) return candidate;
  return projectStatusBoundary(cwd, slug, { ...candidate, candidateId: candidate.candidateId }, target, accessOptions, warnings);
}

async function projectSingletonStatus(candidate: MetaFileCandidate, { store, owner }: StatusBoundaryAccess):
Promise<MetaFileCandidate> {
  if (candidate.state !== "Active" || owner === undefined) return candidate;
  const openTask = await readSingletonOpenTask(store, owner, candidate.taskList);
  return withholdsSingletonBoundary({ state: candidate.state, boundary: candidate.integrationBoundary ?? null, openTask })
    ? { ...candidate, integrationBoundary: null } : candidate;
}

async function readSingletonOpenTask(store: StatusBoundaryAccess["store"], owner: OwnerIdentity,
  taskList: string | null): Promise<OpenTask> {
  const read = await store.read({ reference: recordReferences["work-item/task-list"](owner) });
  if (read.status === "refused") {
    const noTaskList = taskList === null || TASK_LIST_PLANNING_VALUES.has(taskList);
    return read.refusal.code === "not-found" && noTaskList ? "none" : "unreadable";
  }
  if (read.result.conflicts.length > 0) return "unreadable";
  const { content } = read.result;
  return classifyOpenTask(resolveTaskListCursor(content), terminalVerificationTaskId(content));
}

async function projectStatusBoundary(
  cwd: string,
  slug: string,
  candidate: MetaFileCandidate & { candidateId: string },
  target: CandidateBoundaryTarget,
  access: StatusBoundaryAccess,
  warnings: string[],
): Promise<MetaFileCandidate> {
  const {
    projectCandidateFixResumeBoundary,
    projectCandidateReviewBoundary,
    recoverPrePublicationBoundary,
    recoverIntegratingBoundary,
  } = await import("../../scripts/review-gate/policy/integration-boundary-locus.js");
  const { candidateSubjectDigest, requireExactDurableBoundary, pendingCandidateFix } = target;
  const schemaVersion = access.store.capabilities.stateOffBranch ? 2 : 1;
  if (pendingCandidateFix) {
    return {
      ...candidate,
      integrationBoundary: projectCandidateFixResumeBoundary({
        workUnit: slug,
        candidateId: candidate.candidateId,
        candidateSubjectDigest,
      }, schemaVersion),
    };
  }
  const stored = await readStatusBoundary(cwd, slug, candidate.filename, access, warnings);
  if (stored === undefined) return { ...candidate, integrationBoundary: null };
  if (stored?.schemaVersion === 3) return { ...candidate, integrationBoundary: stored };
  if (candidate.state === "Integrating") {
    if (candidate.branch === null) return candidate;
    if (requireExactDurableBoundary && stored?.candidateSubjectDigest !== candidateSubjectDigest) {
      warnings.push(
        `Candidate boundary for ${candidate.filename} does not match its durable Candidate subject.`,
      );
      return { ...candidate, integrationBoundary: null };
    }
    const recovered = recoverIntegratingBoundary({
      stored,
      workUnit: slug,
      branch: candidate.branch,
      candidateId: candidate.candidateId,
      candidateSubjectDigest,
    });
    return { ...candidate, integrationBoundary: recovered };
  }
  const recovered = recoverPrePublicationBoundary({
    stored,
    workUnit: slug,
    candidateId: candidate.candidateId,
    candidateSubjectDigest,
  });
  return {
    ...candidate,
    integrationBoundary: recovered ?? projectCandidateReviewBoundary({
      workUnit: slug,
      candidateId: candidate.candidateId,
      candidateSubjectDigest,
    }, schemaVersion),
  };
}

/** An unreadable boundary cannot be recovered as an absent one. */
async function readStatusBoundary(
  cwd: string, slug: string, filename: string, access: StatusBoundaryAccess, warnings: string[],
): Promise<StoredReviewIntegrationBoundary | null | undefined> {
  const { readStoredSubmissionBoundary } = await import("../../lib/store/kinds/review/integration-boundary/access.js");
  try {
    return await readStoredSubmissionBoundary(cwd, slug, access);
  } catch (error) {
    if (!isOffBranchStoreRefusal(error) || error.refusal.class !== "recoverable") throw error;
    warnings.push(`Integration boundary for ${filename} is unavailable: ${error.message}`);
    return undefined;
  }
}

/** Integrating work, and Active work in Candidate preparation, need the Candidate record to resolve their session. */
function requiresCandidateAuthority(candidate: MetaFileCandidate): boolean {
  return candidate.state === "Integrating"
    || (candidate.state === "Active" && normalizeNullablePointer(candidate.currentWorkflow) === "prepare-work-unit");
}

interface CandidateBoundaryTarget {
  candidateSubjectDigest: string;
  requireExactDurableBoundary: boolean;
  pendingCandidateFix: boolean;
}

async function selectCandidateBoundaryTarget(cwd: string, slug: string, candidate: MetaFileCandidate,
  record: CandidateManagedRecordV1, warnings: string[], projectCandidateTarget: CandidateTargetProjector,
  readPendingCandidateFix: CandidateReviewFixAuthorityReader): Promise<CandidateBoundaryTarget | null> {
  const { reduceCandidateDurableBaseline } = await import("../../lib/work-unit/candidate-attestation.js");
  let candidateSubjectDigest: string;
  let requireExactDurableBoundary = false;
  let pendingCandidateFix = false;
  try {
    const effective = await projectCandidateTarget({ cwd, name: slug, record });
    if (effective.state === "current") {
      candidateSubjectDigest = effective.recognizedTarget.subject.subjectDigest;
    } else if (candidate.state === "Integrating") {
      candidateSubjectDigest = reduceCandidateDurableBaseline(record).target.subject.subjectDigest;
      requireExactDurableBoundary = true;
    } else if (effective.state === "changed" || effective.state === "decision-required") {
      const pending = await readPendingCandidateFix({ cwd, workUnitId: slug, candidate: record });
      if (pending.status === "refused") {
        warnings.push(`Candidate review-fix authority for ${candidate.filename} is unavailable (${pending.reason}).`);
        return null;
      }
      if (pending.status === "none") {
        warnings.push(`Candidate target for ${candidate.filename} requires ${effective.nextAction}.`);
        return null;
      }
      candidateSubjectDigest = reduceCandidateDurableBaseline(record).target.subject.subjectDigest;
      pendingCandidateFix = true;
    } else {
      warnings.push(`Candidate target for ${candidate.filename} requires ${effective.nextAction}.`);
      return null;
    }
  } catch (error) {
    const { FrontlineReviewWorkError } = await import("../../lib/store/kinds/review/stored-frontline.js");
    const detail = error instanceof FrontlineReviewWorkError ? error.remedy.text
      : error instanceof Error ? error.message : String(error);
    warnings.push(`Candidate target for ${candidate.filename} is unavailable: ${detail}`);
    return null;
  }
  return { candidateSubjectDigest, requireExactDurableBoundary, pendingCandidateFix };
}

function createRepositoryCandidateTargetProjector(
  exec: NonNullable<ActiveStatusOptions["exec"]>,
): CandidateTargetProjector {
  const baseBranches = new Map<string, Promise<string>>();
  const rawExecs = new Map<string, ReturnType<typeof createRawGitExec>>();
  return async ({ cwd, name, record }) => {
    let baseBranch = baseBranches.get(cwd);
    if (baseBranch === undefined) {
      baseBranch = import("../../lib/config/status-reader.js")
        .then(({ readConfigSettings }) => readConfigSettings(cwd))
        .then(({ settings }) => settings["branch.base"]);
      baseBranches.set(cwd, baseBranch);
    }
    let rawExec = rawExecs.get(cwd);
    if (rawExec === undefined) {
      rawExec = createRawGitExec(cwd);
      rawExecs.set(cwd, rawExec);
    }
    return (await import(
      "../../lib/work-unit/git-candidate-effective-target.js"
    )).projectGitCandidateEffectiveTarget({
      cwd,
      name,
      baseBranch: await baseBranch,
      record,
      exec,
      rawExec,
    });
  };
}

export function resolveTaskListPath(
  statusFilePath: string,
  taskListValue: string | null,
): string | null {
  if (taskListValue === null) return null;
  const raw = normalizeArcPath(taskListValue).trim();
  if (raw === "" || TASK_LIST_PLANNING_VALUES.has(raw)) return null;
  if (raw === "." || raw === "..") return null;
  if (/^[A-Za-z]:/u.test(raw)) return null;
  const metaRelativePrefix = "./";
  const candidate = raw.startsWith(metaRelativePrefix)
    ? resolveMetaRelativeTaskListPath(statusFilePath, raw.slice(metaRelativePrefix.length))
    : raw.includes("/")
      ? raw
      : `${statusFileDirPrefix(statusFilePath)}${raw}`;
  if (candidate === null) return null;
  if (candidate.split("/").some((segment) => segment === "..")) return null;
  const normalized = posix.normalize(candidate);
  if (
    posix.isAbsolute(normalized)
    || /^[A-Za-z]:/u.test(normalized)
    || normalized === "."
    || normalized === ".."
    || normalized.startsWith("../")
  ) {
    return null;
  }
  return normalized;
}

async function resolveSessionTaskListPath(candidate: MetaFileCandidate): Promise<string | null> {
  const path = resolveTaskListPath(candidate.path, candidate.taskList);
  const taskList = path === null ? null : identifyWorkUnitArtifactPath(path);
  if (taskList?.artifact !== "tasks" || taskList.placement.kind !== "active"
    || taskList.placement.scope.kind !== "project" || taskList.placement.scope.location !== undefined) return path;

  const { slug } = taskList;
  const placement: WorkUnitPlacement = { kind: "active", scope: { kind: "project",
    location: { kind: "own", claim: slug, layoutActive: "nested" } } };
  const { workItemArtifactPathAt } = await import("../../lib/store/lifecycle-storage.js");
  return candidate.path === workItemArtifactPathAt(slug, "meta", placement)
    ? workItemArtifactPathAt(slug, "tasks", placement) : path;
}

function resolveMetaRelativeTaskListPath(
  statusFilePath: string,
  taskListPath: string,
): string | null {
  const segments = taskListPath.split("/");
  if (
    taskListPath === ""
    || segments.some((segment) => segment.length === 0 || segment === "." || segment === "..")
  ) {
    return null;
  }
  return `${statusFileDirPrefix(statusFilePath)}${taskListPath}`;
}

/**
 * Derive companion-file paths (`notes-{stem}.md`, `atomic-{stem}.md`) for the
 * resolved task list. Returns `undefined` when the task-list value is absent
 * or doesn't match the `tasks-{stem}.md` pattern. Otherwise returns paths
 * relative to cwd, with `null` for absent files.
 *
 * Task-list value may be a full path or a bare filename. Bare filenames
 * resolve to the status file's directory — co-location of status + task list
 * applies to project and contributor roots.
 */
async function deriveCompanions(
  cwd: string,
  taskListPath: string | null,
): Promise<{ notes: string | null; atomic: string | null } | undefined> {
  if (taskListPath === null) return undefined;
  const normalized = taskListPath;
  const lastSlash = normalized.lastIndexOf("/");
  const filename = lastSlash >= 0 ? normalized.slice(lastSlash + 1) : normalized;
  const dirPrefix = lastSlash >= 0 ? normalized.slice(0, lastSlash + 1) : "";
  const match = TASK_LIST_FULL_PATTERN.exec(filename);
  const stem = match?.[1];
  if (stem === undefined) return undefined;
  const notesRel = `${dirPrefix}notes-${stem}.md`;
  const atomicRel = `${dirPrefix}atomic-${stem}.md`;
  const [notesExists, atomicExists] = await Promise.all([
    fileExists(join(cwd, notesRel)),
    fileExists(join(cwd, atomicRel)),
  ]);
  return {
    notes: notesExists ? notesRel : null,
    atomic: atomicExists ? atomicRel : null,
  };
}

async function fileExists(absPath: string): Promise<boolean> {
  try {
    const s = await stat(absPath);
    return s.isFile();
  } catch {
    return false;
  }
}

function statusFileDirPrefix(statusFilePath: string): string {
  const normalized = normalizeArcPath(statusFilePath);
  const lastSlash = normalized.lastIndexOf("/");
  return lastSlash >= 0 ? normalized.slice(0, lastSlash + 1) : "";
}

function normalizeArcPath(path: string): string {
  return path.replaceAll("\\", "/");
}

function normalizeNullablePointer(value: string | null): string | null {
  if (value === null) return null;
  const trimmed = value.trim();
  if (trimmed === "" || trimmed === "[none]") return null;
  return trimmed;
}

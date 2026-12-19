/** Checkout-directed projection of one exact work-unit metadata subject. */

import type { ReviewIntegrationBoundary, StoredReviewIntegrationBoundary } from "../store/kinds/review/integration-boundary/schema.js";
import { readFile } from "node:fs/promises";
import type { Store } from "../store/contract.js";
import { readStat } from "../store/projection/change-detection.js";
import { readProjectionLinkBoundary } from "../store/projection/discovery-links.js";
import { recordComposedStoreCapability } from "../store/projection/process-state.js";
import { parseStampedFile } from "../store/projection/stamp.js";
import { readStoreSubjectCandidate } from "./subject-meta-candidate.js";
import type { StoreWorkUnitEvidence } from "./store-work-unit-evidence.js";
import { WorkUnitReadPlacementSchema } from "../store/placement.js";
import { workItemArtifactPath, workItemArtifactPathAt, workItemLayoutPlacement } from "../store/lifecycle-storage.js";
import { cohortDocumentPath } from "../store/lifecycle-record-path.js";
import { recordReferences, OwnerIdentitySchema, type OwnerIdentity } from "../store/identity.js";
import { ParsedMetaPauseSchema, type ParsedMetaPause } from "../active/meta-schema.js";
import { join, relative, sep } from "node:path";

import {
  inferSessionType,
  resolveTaskListPath,
} from "../../commands/active/status.js";
import type { SessionType } from "../../commands/active/types.js";
import {
  checkCurrentWorkflowConsistency,
  resolvePlanningStage,
  type PlanningWorkflow,
} from "../active/current-workflow-consistency.js";
import { parseMetaRecord } from "../active/meta-reader.js";
import {
  parseCandidateManagedRecord,
  reduceCandidateDurableBaseline,
} from "../work-unit/candidate-attestation.js";
import {
  projectCandidateReRootContinuation,
  type CandidateEffectiveChangedProjection,
  type CandidateTargetProjector,
} from "../work-unit/candidate-effective-target.js";
import { resolveCandidateRecordRelativePath } from "../store/kinds/review/paths.js";
import { readStoredSubmissionBoundary } from "../store/kinds/review/integration-boundary/access.js";
import { olderSingletonBoundary } from "../../scripts/review-gate/runtime/singleton-publication.js";
import { nativeRefusalText } from "../store/native-refusal.js";
import { isOffBranchStoreRefusal } from "../store/refusal-error.js";
import { FrontlineReviewWorkError } from "../store/kinds/review/stored-frontline.js";
import {
  resolveLoadSetManifest,
  type LoadSetWorkUnitStage,
} from "../load-set/projection.js";
import type { LoadSetManifest } from "../load-set/types.js";
import { resolveTaskListCursor, type TaskListCursor } from "../task-list/cursor.js";
import { resolveActiveCohortDocPath } from "../session-init/cohort-doc.js";
import {
  resolveTaskListCursorFromFile,
  type TaskListCursorFileResult,
} from "../task-list/file-cursor.js";
import type { DormantMetaEvidence } from "./derived-lifecycle-evidence.js";
import {
  projectCandidateFixResumeBoundary,
  projectCandidateReviewBoundary,
  recoverPrePublicationBoundary,
  recoverIntegratingBoundary,
} from "../../scripts/review-gate/policy/integration-boundary-locus.js";
import type { PendingCandidateReviewFixAuthority } from
  "../../scripts/review-gate/policy/candidate-review-fix-continuation.js";

export interface SubjectMetaIO {
  readFile(path: string): Promise<string>;
  pathExists(path: string): Promise<boolean>;
  realpath(path: string): Promise<string>;
  lstat(path: string): Promise<{ isSymbolicLink(): boolean }>;
  hasSingletonReviewAuthority?(cwd: string, owner: OwnerIdentity): Promise<boolean>;
  projectCandidateTarget: CandidateTargetProjector;
  readPendingCandidateReviewFixAuthority(input: {
    cwd: string;
    workItem?: OwnerIdentity;
    workUnitId: string;
    candidate: NonNullable<ReturnType<typeof parseCandidateManagedRecord>>;
  }): Promise<PendingCandidateReviewFixAuthority>;
  projectDeliveryCorrection(input: {
    cwd: string;
    workItem?: OwnerIdentity;
    workUnitId: string;
    taskListPath: string;
  }): Promise<DeliveryCorrectionProjection>;
}

/** Closed delivery-owned signal that can select integration verification. */
export type DeliveryCorrectionProjection =
  | { readonly status: "none" }
  | { readonly status: "authoring-required" }
  | { readonly status: "scoped-verification-required" }
  | { readonly status: "verification-required" }
  | { readonly status: "candidate-renewal-required" }
  | { readonly status: "refused"; readonly message: string };

/** A failed read's diagnostic; leftover frontline work keeps its shared remedy, which names the way on. */
function subjectFailureMessage(error: unknown): string {
  if (error instanceof FrontlineReviewWorkError) return error.remedy.text;
  return error instanceof Error ? error.message : String(error);
}

export type SubjectMetaProjection =
  | {
      kind: "unresolved";
      code: "subject-unresolved" | "candidate-re-root-required" | "candidate-record-schema-skew";
      message: string;
      metaPath: string | null;
    }
  | {
      kind: "resolved";
      metaPath: string;
      owner: string | null;
      pause?: ParsedMetaPause | null;
      unclosedTaskCommits?: import("./unclosed-task-commits.js").UnclosedTaskCommits;
      branch: string | null;
      sessionType: SessionType | null;
      workflow: string | null;
      stage: PlanningWorkflow | null;
      taskListPath: string | null;
      taskCursor: TaskListCursorFileResult | null;
      workUnitStage?: LoadSetWorkUnitStage | null;
      cohortDocPath: string | null;
      loadSet: LoadSetManifest;
      integrationBoundary: StoredReviewIntegrationBoundary | null;
      integrationBoundaryWarning?: string;
    };

/** Select one exact subject meta and derive its workflow state with reads pinned to its checkout. */
export async function projectCheckoutSubjectMeta(options: {
  cwd: string;
  store?: Store;
  workUnit?: Extract<StoreWorkUnitEvidence, { kind: "present" }>;
  subjectKey: string;
  identity: string;
  identityGlobalUserDir?: string | null;
  metaRoot: { kind: "maintainer" }
    | { kind: "contributor"; identity: string }
    | { kind: "completed"; path: string };
  candidates: readonly DormantMetaEvidence[];
  foreignCheckout?: boolean;
  allowUnavailableBoundary?: boolean;
  io: SubjectMetaIO;
}): Promise<SubjectMetaProjection> {
  if (options.store !== undefined) recordComposedStoreCapability(options.cwd, options.store.capabilities.stateOffBranch);
  const workUnitPlacement = options.workUnit === undefined ? null
    : await workItemLayoutPlacement(options.cwd, options.subjectKey, WorkUnitReadPlacementSchema.parse(options.workUnit.record.placement), options.workUnit.fields.cohort);
  const expectedPath = workUnitPlacement !== null
    ? workItemArtifactPathAt(options.subjectKey, "meta", workUnitPlacement)
    : options.metaRoot.kind === "maintainer"
    ? `.arc/active/meta-${options.subjectKey}.md`
    : options.metaRoot.kind === "contributor"
      ? `.arc/user/${options.metaRoot.identity}/active/meta-${options.subjectKey}.md`
      : normalizedRelative(options.cwd, options.metaRoot.path);
  const matches = options.candidates.filter((candidate) =>
    normalizedRelative(options.cwd, candidate.path) === expectedPath);
  if (options.workUnit === undefined && matches.length !== 1) {
    return {
      kind: "unresolved",
      code: "subject-unresolved",
      message: `Expected one exact subject meta at ${expectedPath}; found ${matches.length}`,
      metaPath: matches.length === 0 ? null : expectedPath,
    };
  }
  const selected = matches[0];
  if (options.workUnit === undefined && (selected === undefined || selected.kind === "error")) {
    return {
      kind: "unresolved",
      code: "subject-unresolved",
      message: selected?.message ?? `Subject meta is unavailable: ${expectedPath}`,
      metaPath: expectedPath,
    };
  }

  let record;
  try {
    record = options.workUnit === undefined
      ? parseMetaRecord(selected?.kind === "read" ? selected.text : "")
      : { ...options.workUnit.fields, branch: options.workUnit.branch };
  } catch (error) {
    return {
      kind: "unresolved",
      code: "subject-unresolved",
      message: subjectFailureMessage(error),
      metaPath: expectedPath,
    };
  }
  const [workflowDiagnostic] = checkCurrentWorkflowConsistency(record);
  if (workflowDiagnostic !== undefined) {
    return {
      kind: "unresolved",
      code: "subject-unresolved",
      message: workflowDiagnostic,
      metaPath: expectedPath,
    };
  }
  let candidateSubjectDigest: string | null = null;
  let requireExactDurableBoundary = false;
  let pendingCandidateFix = false;
  let candidateId = record.candidateId;
  const candidateStore = options.store?.capabilities.stateOffBranch === true ? options.store : null;
  const candidateAuthorityRequired = record.state === "Integrating"
    || (record.state === "Active" && record.currentWorkflow === "prepare-work-unit");
  const storedBoundary = candidateStore !== null && options.workUnit !== undefined && (record.state === "Active" || record.state === "Integrating")
    ? await observeSubjectBoundary(options) : undefined;
  const singletonBoundary = storedBoundary?.boundary?.schemaVersion === 3 ? storedBoundary.boundary : null;
  const singletonWithoutBoundary = candidateAuthorityRequired && storedBoundary?.boundary === null
    && storedBoundary.warning === undefined && options.workUnit !== undefined
    && await options.io.hasSingletonReviewAuthority?.(options.cwd, options.workUnit.record.reference.owner) === true;
  if (singletonWithoutBoundary) candidateId = null;
  // Off the branch the Candidate record alone carries Candidate authority, so a work unit holding none has no Candidate.
  let storedCandidate: { path: string; content: string } | null = null;
  if (singletonBoundary === null && !singletonWithoutBoundary && storedBoundary?.warning === undefined
    && candidateStore !== null && candidateAuthorityRequired) {
    try {
      if (options.workUnit === undefined) throw new Error("The design-unit authority for this Candidate is unavailable."
        + " Re-read the design unit through the Store, then retry.");
      const content = await readStoreSubjectCandidate(candidateStore, options.workUnit.record.reference.owner);
      storedCandidate = content === null ? null : { path: `review/candidate for ${options.workUnit.record.reference.owner.name}`, content };
    } catch (error) {
      return {
        kind: "unresolved",
        code: "subject-unresolved",
        message: subjectFailureMessage(error),
        metaPath: expectedPath,
      };
    }
    if (storedCandidate === null) candidateId = null;
  }
  if ((storedCandidate !== null || (candidateStore === null && candidateId !== null)) && candidateAuthorityRequired) {
    try {
      let candidatePath: string;
      let candidateContent: string;
      if (storedCandidate !== null) {
        candidatePath = storedCandidate.path;
        candidateContent = storedCandidate.content;
      } else {
        candidatePath = resolveCandidateRecordRelativePath(options.subjectKey);
        candidateContent = await options.io.readFile(join(options.cwd, candidatePath));
      }
      const candidateRecord = parseCandidateManagedRecord(candidateContent);
      if (candidateRecord === null) {
        if (options.foreignCheckout === true) {
          return {
            kind: "unresolved",
            code: "candidate-record-schema-skew",
            message: `Candidate record could not be read by this inspecting build's schema: ${candidatePath}. `
              + `Inspect active design unit '${options.subjectKey}' from checkout ${options.cwd} with its `
              + "checkout-local ARC CLI; if that CLI reports a stale build, apply its stated rebuild remedy and "
              + "retry. This foreign read does not establish cleanup eligibility.",
            metaPath: expectedPath,
          };
        }
        throw new Error(`Candidate record could not be read under this build's schema: ${candidatePath}`
          + (candidateStore === null ? "" : ". Repair the stored Candidate record, then retry."));
      }
      if (candidateStore !== null) {
        candidateId = candidateRecord.attestation.candidateId;
      } else if (candidateRecord.attestation.candidateId !== candidateId) {
        throw new Error("Candidate metadata does not match the managed Candidate record.");
      }
      const effective = await options.io.projectCandidateTarget({
        cwd: options.cwd,
        name: options.subjectKey,
        record: candidateRecord,
      });
      if (effective.state === "current") {
        candidateSubjectDigest = effective.recognizedTarget.subject.subjectDigest;
      } else if (record.state === "Integrating") {
        candidateSubjectDigest = reduceCandidateDurableBaseline(candidateRecord).target.subject.subjectDigest;
        requireExactDurableBoundary = true;
      } else if (effective.state === "changed" || effective.state === "decision-required") {
        const pending = await options.io.readPendingCandidateReviewFixAuthority({
          cwd: options.cwd,
          ...(options.workUnit === undefined ? {} : { workItem: options.workUnit.record.reference.owner }),
          workUnitId: options.subjectKey,
          candidate: candidateRecord,
        });
        if (pending.status === "refused") {
          throw new Error(`Candidate review-fix authority is unavailable (${pending.reason}).`);
        }
        if (pending.status === "none") {
          if (effective.state === "changed") {
            return candidateReRootRequired(options.subjectKey, expectedPath, effective);
          }
          throw new Error(`Candidate target requires ${effective.nextAction}.`);
        }
        candidateSubjectDigest = reduceCandidateDurableBaseline(candidateRecord).target.subject.subjectDigest;
        pendingCandidateFix = true;
      } else {
        throw new Error(`Candidate target requires ${effective.nextAction}.`);
      }
    } catch (error) {
      return {
        kind: "unresolved",
        code: "subject-unresolved",
        message: subjectFailureMessage(error),
        metaPath: expectedPath,
      };
    }
  }
  const storedTasks = options.workUnit !== undefined && options.store !== undefined
    ? await readStoreTaskCursor(options.cwd, options.store, options.workUnit.record, options.subjectKey, record.cohort, record.taskList)
    : null;
  if (storedTasks?.kind === "unresolved") {
    return { kind: "unresolved", code: "subject-unresolved", message: storedTasks.message, metaPath: expectedPath };
  }
  const taskListPath = storedTasks === null ? resolveTaskListPath(expectedPath, record.taskList) : storedTasks.path;
  const taskCursor = storedTasks !== null ? storedTasks.cursor : taskListPath === null ? null
    : await resolveTaskListCursorFromFile({
      cwd: options.cwd, taskListPath, readFile: (path) => options.io.readFile(path),
      realpath: (path) => options.io.realpath(path), lstat: (path) => options.io.lstat(path),
    });
  const inferredSessionType = options.metaRoot.kind === "completed" || options.workUnit?.record.placement?.kind === "completed"
    ? "integration"
    : inferSessionType(record.state, taskListPath, record.branch);
  const executingReopenedTask = singletonBoundary?.locus === "review-pending" && record.state === "Active"
    && record.currentWorkflow === "process-task-loop"
    && singletonBoundary.nextAction.command === `arc review pre-publication ${options.subjectKey}`;
  const { boundary: integrationBoundary, warning: integrationBoundaryWarning } = singletonBoundary !== null || storedBoundary?.warning !== undefined
    ? { boundary: executingReopenedTask ? null : singletonBoundary, warning: storedBoundary?.warning } : await projectSubjectBoundary(options, {
    state: record.state, branch: record.branch, candidateId, candidateSubjectDigest,
    requireExactDurableBoundary, pendingCandidateFix, storedBoundary,
  });
  let deliveryCorrection: DeliveryCorrectionProjection = { status: "none" };
  if (integrationBoundaryWarning === undefined && inferredSessionType === "integration"
    && taskListPath !== null
    && taskCursor?.status === "no-open-task"
    && (integrationBoundary !== null || requireExactDurableBoundary)) {
    try {
      deliveryCorrection = await options.io.projectDeliveryCorrection({
        cwd: options.cwd,
        ...(options.workUnit === undefined ? {} : { workItem: options.workUnit.record.reference.owner }),
        workUnitId: options.subjectKey,
        taskListPath,
      });
    } catch (error) {
      return {
        kind: "unresolved",
        code: "subject-unresolved",
        message: subjectFailureMessage(error),
        metaPath: expectedPath,
      };
    }
    if (deliveryCorrection.status === "refused") {
      return {
        kind: "unresolved",
        code: "subject-unresolved",
        message: deliveryCorrection.message,
        metaPath: expectedPath,
      };
    }
  }
  const candidateVerificationWithoutBoundary = record.state === "Integrating"
    && integrationBoundary === null
    && requireExactDurableBoundary
    && deliveryCorrection.status === "verification-required";
  const sessionType: SessionType | null = integrationBoundaryWarning !== undefined
    || (record.state === "Integrating" && integrationBoundary === null && !candidateVerificationWithoutBoundary)
    ? null
    : record.state === "Active" && integrationBoundary !== null
      ? "prepublication"
      : inferredSessionType;
  const planningStage = resolvePlanningStage(record.currentWorkflow, sessionType);
  const workUnitStage = projectWorkUnitStage({
    sessionType,
    taskCursor,
    candidateRenewalRequired: requireExactDurableBoundary,
    deliveryCorrection,
  });
  const storedCohort = options.workUnit !== undefined && options.store !== undefined
    ? await readStoreCohortDoc(options.store, record.cohort)
    : null;
  if (storedCohort?.kind === "conflicted") {
    return { kind: "unresolved", code: "subject-unresolved", message: storedCohort.message, metaPath: expectedPath };
  }
  const cohortDocPath = storedCohort === null ? await resolveActiveCohortDocPath({
    cwd: options.cwd,
    activeMetaPath: expectedPath,
    fs: options.io,
  }) : storedCohort.path;
  return {
    kind: "resolved",
    metaPath: expectedPath,
    owner: normalizePointer(record.owner),
    ...(options.workUnit === undefined ? {} : { pause: ParsedMetaPauseSchema.nullable().parse(record.pause) }),
    branch: normalizePointer(record.branch),
    sessionType,
    workflow: workflowFor(sessionType, workUnitStage),
    stage: planningStage,
    taskListPath,
    taskCursor,
    ...(workUnitStage === null ? {} : { workUnitStage }),
    cohortDocPath,
    loadSet: resolveLoadSetManifest({
      identity: options.identity,
      ...(workUnitPlacement === null ? {} : {
        workUnit: { slug: options.subjectKey, placement: workUnitPlacement },
        stateOffBranch: options.store?.capabilities.stateOffBranch === true,
      }),
      workingMemoryPath: options.identityGlobalUserDir === undefined || options.identityGlobalUserDir === null
        ? options.identityGlobalUserDir
        : join(options.identityGlobalUserDir, "WORKING-MEMORY.md"),
      activeWorkUnit: options.subjectKey,
      metaPath: expectedPath,
      sessionType,
      planningStage,
      workUnitStage,
      taskListPath,
      cohortDocPath,
    }),
    integrationBoundary,
    ...(integrationBoundaryWarning === undefined ? {} : { integrationBoundaryWarning }),
  };
}

function candidateReRootRequired(
  subjectKey: string,
  metaPath: string,
  effective: CandidateEffectiveChangedProjection,
): SubjectMetaProjection {
  const continuation = projectCandidateReRootContinuation({
    name: subjectKey,
    candidateId: effective.candidateId,
    subjectDigest: effective.currentTarget.subject.subjectDigest,
  });
  return {
    kind: "unresolved",
    code: "candidate-re-root-required",
    message: "Candidate target requires deliberate replacement-root attestation. Resume the design unit outside "
      + "recovery, complete full verification for the current target, then run "
      + `\`${continuation.argv.join(" ")}\`; rerun recovery afterward.`,
    metaPath,
  };
}

function normalizedRelative(cwd: string, path: string): string {
  return relative(cwd, path).split(sep).join("/");
}

function normalizePointer(value: string | null): string | null {
  return value === null || value === "" || value === "[none]" ? null : value;
}

function workflowFor(
  sessionType: SessionType | null,
  workUnitStage: LoadSetWorkUnitStage | null,
): string | null {
  if (sessionType === "planning") return "planning";
  if (sessionType === "execution" || sessionType === "integration") {
    if (workUnitStage === "verification-closeout") return "verify-work-unit";
    if (workUnitStage === "task-work" || sessionType === "execution") return "process-task-loop";
  }
  if (sessionType === "prepublication") return "prepare-work-unit";
  if (sessionType === "integration") return "integrate-work-unit";
  return null;
}

function projectWorkUnitStage(input: {
  sessionType: SessionType | null;
  taskCursor: TaskListCursorFileResult | null;
  candidateRenewalRequired: boolean;
  deliveryCorrection: DeliveryCorrectionProjection;
}): LoadSetWorkUnitStage | null {
  if (input.sessionType === "execution") {
    return input.taskCursor?.status === "no-open-task" ? "verification-closeout" : "task-work";
  }
  if (input.sessionType !== "integration") return null;
  if (input.taskCursor?.status === "found") return "task-work";
  if (input.taskCursor?.status === "no-open-task"
    && (input.deliveryCorrection.status === "authoring-required"
      || input.deliveryCorrection.status === "scoped-verification-required")) {
    return "delivery-correction";
  }
  if (input.taskCursor?.status === "no-open-task"
    && (input.candidateRenewalRequired
      || input.deliveryCorrection.status === "verification-required")) {
    return "verification-closeout";
  }
  return null;
}

type StoreCohortDocument = { kind: "read"; path: string | null } | { kind: "conflicted"; message: string };

async function readStoreCohortDoc(store: Store, cohort: string | null): Promise<StoreCohortDocument> {
  if (cohort === null) return { kind: "read", path: null };
  const name = cohort.split("/").at(-1);
  const reference = recordReferences["cohort/document"](OwnerIdentitySchema.parse({ type: "cohort", name }));
  const read = await store.read({ reference });
  if (read.status === "refused") {
    if (read.refusal.code === "not-found") return { kind: "read", path: null };
    throw new Error(`${read.refusal.condition} ${read.refusal.remedy.text}`);
  }
  if (read.result.conflicts.length > 0) return { kind: "conflicted", message:
    `The cohort document has unresolved conflicts: ${read.result.conflicts.map(reference => JSON.stringify(reference)).join(", ")}. Resolve the named conflict records, then retry session entry.` };
  return { kind: "read", path: cohortDocumentPath(read.result) };
}

type StoreTaskCursor = { kind: "read"; path: string | null; cursor: TaskListCursorFileResult | null }
  | { kind: "unresolved"; message: string };

async function readStoreTaskCursor(checkoutRoot: string, store: Store, primary: import("../store/read.js").StoreRecord,
  slug: string, cohort: string | null, declaration: string | null): Promise<StoreTaskCursor> {
  const read = await store.read({ reference: recordReferences["work-item/task-list"](primary.reference.owner) });
  if (read.status === "refused") {
    if (read.refusal.code === "not-found") return declaration === null ? { kind: "read", path: null, cursor: null }
      : { kind: "unresolved", message: `The declared task list ${JSON.stringify(declaration)} is unavailable: ${read.refusal.condition} Restore the task-list record or repair its meta declaration, then retry session entry.` };
    throw new Error(`${read.refusal.condition} ${read.refusal.remedy.text}`);
  }
  if (read.result.conflicts.length > 0) return { kind: "unresolved", message:
    `The task list has unresolved conflicts: ${read.result.conflicts.map(reference => JSON.stringify(reference)).join(", ")}. Resolve the named conflict records, then retry session entry.` };
  const path = await workItemArtifactPath(checkoutRoot, slug, "tasks", WorkUnitReadPlacementSchema.parse(primary.placement), cohort);
  const cursor = resolveTaskListCursor(read.result.content);
  if (store.capabilities.stateOffBranch && cursor.status === "found") {
    cursor.cursor = await projectTaskCursorLines(checkoutRoot, path, read.result.content, cursor.cursor);
  }
  return { kind: "read", path, cursor };
}

async function projectTaskCursorLines(checkoutRoot: string, path: string, content: string, cursor: TaskListCursor): Promise<TaskListCursor> {
  // Checkout bytes supply only line coordinates. A missing or divergent projection leaves the record's hints in place.
  let text: string;
  try {
    const boundary = await readProjectionLinkBoundary(checkoutRoot, [path]);
    const absolute = join(checkoutRoot, path);
    if (boundary(path) !== null || (await readStat(absolute))?.type !== "file") return cursor;
    text = await readFile(absolute, "utf8");
  } catch {
    return cursor;
  }
  const stamped = parseStampedFile(text);
  if (stamped.stamp === null || stamped.content !== content.replaceAll("\r\n", "\n")) return cursor;
  const projected = resolveTaskListCursor(text);
  if (projected.status !== "found") return cursor;
  return {
    section: { ...cursor.section, lineHint: projected.cursor.section.lineHint },
    leaf: { ...cursor.leaf, lineHint: projected.cursor.leaf.lineHint },
  };
}

async function readHeldSubmissionBoundary(options: Pick<Parameters<typeof projectCheckoutSubjectMeta>[0],
  "cwd" | "subjectKey" | "io" | "store" | "workUnit">): Promise<StoredReviewIntegrationBoundary | null> {
  const { cwd, subjectKey: workUnit, io, store } = options;
  if (store?.capabilities.stateOffBranch === true) {
    const owner = options.workUnit?.record.reference.owner;
    if (owner === undefined) throw new Error("Restore the selected design-unit authority before reading its boundary.");
    return readStoredSubmissionBoundary(cwd, workUnit, { store, owner });
  }
  return readStoredSubmissionBoundary(cwd, workUnit, { readFile: path => io.readFile(path) });
}

async function observeSubjectBoundary(options: Parameters<typeof projectCheckoutSubjectMeta>[0]):
Promise<{ boundary: StoredReviewIntegrationBoundary | null; warning?: string }> {
  try {
    const boundary = await readHeldSubmissionBoundary(options);
    if (options.store?.capabilities.stateOffBranch === true && boundary !== null && boundary.schemaVersion !== 3
      && options.workUnit !== undefined
      && await options.io.hasSingletonReviewAuthority?.(options.cwd, options.workUnit.record.reference.owner) === true) {
      return { boundary, warning: nativeRefusalText(olderSingletonBoundary(options.subjectKey)) ?? undefined };
    }
    return { boundary };
  } catch (error) {
    if (options.allowUnavailableBoundary !== true || !isOffBranchStoreRefusal(error)
      || error.refusal.class !== "recoverable") throw error;
    return { boundary: null, warning: `Integration boundary for ${options.subjectKey} is unavailable: ${error.message}` };
  }
}

async function projectSubjectBoundary(options: Parameters<typeof projectCheckoutSubjectMeta>[0], input: {
  state: string | null;
  branch: string | null;
  candidateId: string | null;
  candidateSubjectDigest: string | null;
  requireExactDurableBoundary: boolean;
  pendingCandidateFix: boolean;
  storedBoundary?: Awaited<ReturnType<typeof observeSubjectBoundary>>;
}): Promise<{ boundary: ReviewIntegrationBoundary | null; warning?: string }> {
  const { state, branch, candidateId, candidateSubjectDigest, requireExactDurableBoundary, pendingCandidateFix } = input;
  if (candidateId === null || candidateSubjectDigest === null || (state !== "Integrating" && state !== "Active")) {
    return { boundary: null };
  }
  const coordinates = { workUnit: options.subjectKey, candidateId, candidateSubjectDigest };
  const schemaVersion = options.store?.capabilities.stateOffBranch === true ? 2 : 1;
  if (state === "Active" && pendingCandidateFix) {
    return { boundary: projectCandidateFixResumeBoundary(coordinates, schemaVersion) };
  }
  const { boundary: stored, warning } = input.storedBoundary ?? await observeSubjectBoundary(options);
  if (stored?.schemaVersion === 3 || warning !== undefined) return { boundary: null, warning };
  if (state === "Integrating") {
    const exactDurableBoundary = !requireExactDurableBoundary || stored?.candidateSubjectDigest === candidateSubjectDigest;
    return { boundary: branch === null || !exactDurableBoundary ? null
      : recoverIntegratingBoundary({ ...coordinates, branch, stored }) };
  }
  return { boundary: recoverPrePublicationBoundary({ ...coordinates, stored })
    ?? projectCandidateReviewBoundary(coordinates, schemaVersion) };
}
